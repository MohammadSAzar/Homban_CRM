from unittest.mock import patch
import pytest
from django.core.exceptions import ValidationError as ModelValidationError
from django.db import connection, IntegrityError, transaction
from django.test.utils import CaptureQueriesContext
from rest_framework.exceptions import ValidationError, PermissionDenied, NotFound
from apps.accounts.models import User
from apps.organizations.models import Workspace
from apps.locations.models import City, Region
from apps.properties.models import PropertyFile
from apps.customers.models import Customer
from apps.staging.models import StagedRecord
from apps.staging.services import create_staged_records
from apps.staging.conversion import convert_staged_record
from apps.imports.models import ImportBatch, ImportRow
from apps.imports.services import initialize_batch, confirm_mapping, commit_batch
from apps.imports.mapping import parse_value, SERIALIZERS
from apps.staging.tests.test_conversion import world
from .helpers import csv_upload

pytestmark = pytest.mark.django_db


def batch(w, rows=None, entity="customer"):
    return initialize_batch(actor=w.actor, entity_type=entity, upload=csv_upload(rows or [["نام"], ["علی"]]))


def preview(w, obj, mapping=None):
    return confirm_mapping(actor=w.actor, batch_id=obj.pk, mapping=mapping or {"c1": "name"}, confirm=True)


def commit(w, obj):
    return commit_batch(actor=w.actor, batch_id=obj.pk, confirm=True, revision=obj.revision)


def test_preview_commit_separate_and_missing_fields_staged_with_issues(world):
    obj = batch(world)
    assert obj.status == "uploaded" and not StagedRecord.objects.exists()
    with pytest.raises(ValidationError):
        commit(world, obj)
    obj = preview(world, obj)
    row = obj.rows.get()
    assert row.disposition == "eligible" and row.canonical_issues
    assert not StagedRecord.objects.exists()
    obj = commit(world, obj)
    row.refresh_from_db()
    staged = row.staged_record
    assert staged.status == "draft" and staged.duplicate_resolution == "unresolved"
    assert staged.source_type == "import" and staged.created_by == world.actor and staged.workspace == world.ws
    assert staged.validation_issues and staged.raw_payload["batch_id"] == str(obj.pk)
    assert staged.raw_payload["row_number"] == row.number
    assert not PropertyFile.objects.exists() and not Customer.objects.exists()
    assert commit(world, obj).pk == obj.pk and StagedRecord.objects.count() == 1
    with pytest.raises(ValidationError):
        convert_staged_record(record_id=staged.pk, actor=world.actor)


@pytest.mark.parametrize("mapping", [{"c1": "assigned_to"}, {"c1": "workspace_id"}, {"c1": "status"},
    {"c1": "source_type"}, {"c1": "duplicate_resolution"}, {"c1": "id"}, {"bad": "name"},
    {"c1": "name", "c2": "name"}, {}])
def test_mapping_allowlist_and_duplicates(world, mapping):
    obj = batch(world, [["a", "b"], ["x", "y"]])
    with pytest.raises(ValidationError):
        confirm_mapping(actor=world.actor, batch_id=obj.pk, mapping=mapping, confirm=True)
    assert not StagedRecord.objects.exists()


def test_explicit_revision_prevents_stale_confirmation(world):
    obj = preview(world, batch(world))
    revision = obj.revision
    obj = preview(world, obj, {"c1": "description"})
    with pytest.raises(ValidationError):
        commit_batch(actor=world.actor, batch_id=obj.pk, confirm=True, revision=revision)
    with pytest.raises(ValidationError):
        commit_batch(actor=world.actor, batch_id=obj.pk, confirm=False, revision=obj.revision)
    commit(world, obj)
    with pytest.raises(ValidationError):
        preview(world, obj)


def test_partial_and_all_skipped(world):
    obj = preview(world, batch(world, [["name"], ["=unsafe"], ["Good"]]))
    assert obj.skipped_count == 1
    obj = commit(world, obj)
    assert obj.staged_count == 1 and obj.skipped_count == 1
    assert obj.rows.filter(disposition="skipped", staged_record__isnull=True).count() == 1
    all_skipped = preview(world, batch(world, [["name"], ["=unsafe"]]))
    with pytest.raises(ValidationError):
        commit(world, all_skipped)


def test_decimal_boolean_and_geography(world):
    obj = batch(world, [["area", "park", "city", "region"], ["۱۲۳.۴۵", "false", str(world.city.pk), str(world.region.pk)]], entity="property_file")
    obj = preview(world, obj, {"c1": "area", "c2": "parking", "c3": "city", "c4": "region"})
    row = obj.rows.get()
    assert row.candidate_data["area"] == "123.45" and row.candidate_data["parking"] is False
    assert row.candidate_data["region"] == str(world.region.pk)
    assert not row.import_issues
    foreign = Workspace.objects.create(name="Foreign", slug="import-foreign", workspace_mode="team")
    city = City.objects.create(workspace=foreign, name="City")
    region = Region.objects.create(workspace=foreign, city=city, name="Region")
    obj = batch(world, [["city", "region"], [str(city.pk), str(region.pk)]], entity="property_file")
    obj = preview(world, obj, {"c1": "city", "c2": "region"})
    row = obj.rows.get()
    assert "region" not in row.candidate_data and "city" not in row.candidate_data
    assert all(item["code"] == "invalid_local_reference" for item in row.import_issues)
    fields = SERIALIZERS["property_file"]().fields
    assert parse_value("0", fields["area"], "area") == ("0", True)
    assert parse_value("", fields["parking"], "parking") == (None, False)
    with pytest.raises(ValueError):
        parse_value("unknown", fields["parking"], "parking")


def test_failed_commit_rolls_back_all_rows_and_counters(world):
    obj = preview(world, batch(world, [["name"], ["A"], ["B"]]))
    original = ImportBatch.save
    def fail(instance, *args, **kwargs):
        if instance.status == "committed":
            raise RuntimeError("failure")
        return original(instance, *args, **kwargs)
    with patch.object(ImportBatch, "save", new=fail), pytest.raises(RuntimeError):
        commit(world, obj)
    obj.refresh_from_db()
    assert obj.status == "previewed" and obj.staged_count == 0 and not StagedRecord.objects.exists()
    assert not obj.rows.filter(staged_record__isnull=False).exists()


def test_row_identity_and_provenance_constraints(world):
    obj = batch(world)
    first = obj.rows.get()
    with pytest.raises(IntegrityError), transaction.atomic():
        ImportRow.objects.bulk_create([ImportRow(batch=obj, number=first.number)])
    foreign = Workspace.objects.create(name="Foreign", slug="batch-fk", workspace_mode="team")
    obj.workspace = foreign
    with pytest.raises(ModelValidationError):
        obj.full_clean()
    with pytest.raises(IntegrityError), transaction.atomic():
        ImportRow.objects.filter(pk=first.pk).update(disposition="staged")
    obj.refresh_from_db()
    from apps.staging.services import create_staged_record
    wrong = create_staged_record(actor=world.actor, entity_type="customer", source_type="import", raw_payload={})
    first.staged_record = wrong; first.disposition = "staged"
    with pytest.raises(ModelValidationError):
        first.full_clean()


def test_commit_query_count_not_per_row_workspace_validation(world):
    small = preview(world, batch(world))
    large = preview(world, batch(world, [["name"]] + [["Value"] for _ in range(20)]))
    with CaptureQueriesContext(connection) as one:
        commit(world, small)
    with CaptureQueriesContext(connection) as many:
        commit(world, large)
    assert len(many) <= len(one) + 2


def test_batch_staging_cannot_override_status_or_creator(world):
    with pytest.raises(ModelValidationError):
        create_staged_records(actor=world.actor, records=[{"entity_type": "customer", "source_type": "import",
            "raw_payload": {}, "normalized_data": {}, "validation_issues": [], "status": "ready"}])



def test_mapping_failure_rolls_back_preview_and_confirmation_required(world):
    obj = batch(world)
    with pytest.raises(ValidationError):
        confirm_mapping(actor=world.actor, batch_id=obj.pk, mapping={"c1": "name"}, confirm=False)
    with patch("apps.imports.limits.MAX_ERRORS", 0), pytest.raises(ValidationError):
        preview(world, obj)
    obj.refresh_from_db()
    assert obj.status == "uploaded" and obj.revision == 0
    assert obj.rows.get().disposition == "pending" and not StagedRecord.objects.exists()


def test_customer_regions_are_explicit_and_local(world):
    obj = batch(world, [["regions", "all"], [str(world.region.pk), "false"]])
    obj = preview(world, obj, {"c1": "preferred_regions", "c2": "all_regions"})
    row = obj.rows.get()
    assert row.candidate_data == {"preferred_regions": [str(world.region.pk)], "all_regions": False}
    assert not row.import_issues
    obj = batch(world, [["regions"], ["unresolved area name"]])
    obj = preview(world, obj, {"c1": "preferred_regions"})
    assert obj.rows.get().import_issues[0]["code"] == "invalid_value"


def test_closed_committed_batch_and_source_identity(world):
    obj = commit(world, preview(world, batch(world)))
    obj.filename = "replacement.csv"
    with pytest.raises(ModelValidationError):
        obj.save()
    row = obj.rows.get()
    row.candidate_data = {}
    with pytest.raises(ModelValidationError):
        row.save()
