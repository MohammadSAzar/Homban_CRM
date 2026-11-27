"""ND2 decisions, linkage integrity, visibility, and conversion without canonical writes."""
import json
import uuid
from unittest.mock import patch
import pytest
from django.core.exceptions import ValidationError as ModelValidationError
from django.db import IntegrityError, transaction, connection
from django.db.models.deletion import ProtectedError
from django.test.utils import CaptureQueriesContext
from rest_framework.exceptions import ValidationError, NotFound, PermissionDenied
from apps.accounts.models import User
from apps.organizations.models import Workspace
from apps.properties.models import PropertyFile
from apps.customers.models import Customer
from apps.matching.models import RecommendationWork
from apps.staging.models import StagedRecord
from apps.staging.services import reject_staged_record, mark_staged_record_ready
from apps.staging.conversion import convert_staged_record, validate_for_conversion
from apps.staging.resolution import (resolve_duplicate_as_create_new, resolve_duplicate_as_existing,
                                    clear_duplicate_resolution, resolution_data)
from .test_conversion import world, staged
from .test_duplicates import canonical
from .test_review_api import client, url

pytestmark = pytest.mark.django_db


def unresolved(w, **kwargs):
    return staged(w, decide=False, **kwargs)


def test_unresolved_blocks_conversion_but_not_readiness(world):
    row = unresolved(world, ready=False)
    assert row.duplicate_resolution == "unresolved"
    assert row.duplicate_resolved_by is None and row.duplicate_resolved_at is None
    row = mark_staged_record_ready(record_id=row.pk, actor=world.actor)
    with pytest.raises(ValidationError):
        convert_staged_record(record_id=row.pk, actor=world.actor)
    with CaptureQueriesContext(connection) as queries:
        result = validate_for_conversion(record_id=row.pk, actor=world.actor)
    assert result["valid"] and result["duplicate_resolution"] == {"state": "unresolved", "ready_for_conversion": False}
    assert not any(q["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for q in queries)
    assert not PropertyFile.objects.exists()


@pytest.mark.parametrize("ready", [False, True])
def test_decisions_switch_clear_idempotently(world, ready):
    row = unresolved(world, ready=ready)
    kwargs = dict(record_id=row.pk, actor=world.actor)
    target = canonical(world)
    second = canonical(world)
    initial_status = row.status
    row = resolve_duplicate_as_create_new(**kwargs)
    at = row.duplicate_resolved_at
    updated = row.updated_at
    assert row.status == initial_status and row.duplicate_resolved_by == world.actor
    again = resolve_duplicate_as_create_new(**kwargs)
    assert again.duplicate_resolved_at == at and again.updated_at == updated
    row = resolve_duplicate_as_existing(**kwargs, target_id=target.pk)
    assert row.resolved_property_file == target and row.resolved_customer is None
    at = row.duplicate_resolved_at
    assert resolve_duplicate_as_existing(**kwargs, target_id=target.pk).duplicate_resolved_at == at
    row = resolve_duplicate_as_existing(**kwargs, target_id=second.pk)
    assert row.resolved_property_file == second
    row = resolve_duplicate_as_create_new(**kwargs)
    assert row.resolved_property_file is None and row.resolved_customer is None
    row = clear_duplicate_resolution(**kwargs)
    assert resolution_data(row, world.actor) == {"state": "unresolved", "target": None, "resolved_at": None, "resolved_by": None}
    assert clear_duplicate_resolution(**kwargs).updated_at == row.updated_at


@pytest.mark.parametrize("entity", ["property_file", "customer"])
def test_use_existing_no_creation_validation_no_writes_or_events(world, entity, django_capture_on_commit_callbacks):
    target = canonical(world, entity)
    before = type(target).objects.values().get(pk=target.pk)
    count = type(target).objects.count()
    work = RecommendationWork.objects.count()
    row = unresolved(world, entity=entity, data={})  # Not valid for new-record creation.
    row = resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    assert validate_for_conversion(record_id=row.pk, actor=world.actor)["duplicate_resolution"]["ready_for_conversion"]
    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        with patch("apps.staging.conversion.ADAPTERS") as adapters:
            converted = convert_staged_record(record_id=row.pk, actor=world.actor)
            assert not adapters.mock_calls
    assert callbacks == []
    assert RecommendationWork.objects.count() == work
    assert type(target).objects.count() == count
    assert type(target).objects.values().get(pk=target.pk) == before
    assert converted.status == "converted" and converted.converted_by == world.actor and converted.converted_at
    assert (converted.converted_property_file_id or converted.converted_customer_id) == target.pk
    assert converted.normalized_data == {} and converted.raw_payload == {"contact": "private"}
    with pytest.raises(ValidationError):
        convert_staged_record(record_id=row.pk, actor=world.actor)
    with pytest.raises(ProtectedError):
        target.delete()


def test_create_new_still_validates_and_creates(world):
    row = unresolved(world, data={})
    resolve_duplicate_as_create_new(record_id=row.pk, actor=world.actor)
    with pytest.raises(ValidationError):
        convert_staged_record(record_id=row.pk, actor=world.actor)
    good = unresolved(world)
    resolve_duplicate_as_create_new(record_id=good.pk, actor=world.actor)
    assert convert_staged_record(record_id=good.pk, actor=world.actor).converted_property_file_id


@pytest.mark.parametrize("terminal", ["rejected", "converted"])
def test_terminal_decisions_immutable(world, terminal):
    row = staged(world)
    if terminal == "rejected":
        reject_staged_record(record_id=row.pk, actor=world.actor)
    else:
        convert_staged_record(record_id=row.pk, actor=world.actor)
    target = canonical(world)
    for function, extra in ((resolve_duplicate_as_create_new, {}), (clear_duplicate_resolution, {}),
                            (resolve_duplicate_as_existing, {"target_id": target.pk})):
        with pytest.raises(ValidationError):
            function(record_id=row.pk, actor=world.actor, **extra)


@pytest.mark.parametrize("changes", [
    {"duplicate_resolution": "invalid"}, {"duplicate_resolution": "create_new"},
    {"duplicate_resolution": "use_existing"}, {"duplicate_resolved_at": "now"},
    {"duplicate_resolved_by": "actor"}, {"resolved_property_file": "file"},
    {"resolved_customer": "customer"},
    {"duplicate_resolution": "create_new", "duplicate_resolved_by": "actor", "duplicate_resolved_at": "now", "resolved_property_file": "file"},
    {"duplicate_resolution": "use_existing", "duplicate_resolved_by": "actor", "duplicate_resolved_at": "now", "resolved_customer": "customer"},
    {"duplicate_resolution": "use_existing", "duplicate_resolved_by": "actor", "duplicate_resolved_at": "now", "resolved_property_file": "file", "resolved_customer": "customer"},
])
def test_model_and_db_resolution_constraints(world, changes):
    from django.utils import timezone
    row = unresolved(world)
    values = {"actor": world.actor, "file": canonical(world), "customer": canonical(world, "customer"), "now": timezone.now()}
    data = {key: values.get(value, value) for key, value in changes.items()}
    for key, value in data.items():
        setattr(row, key, value)
    with pytest.raises(ModelValidationError):
        row.full_clean()
    with pytest.raises(IntegrityError), transaction.atomic():
        StagedRecord.objects.filter(pk=row.pk).update(**data)


@pytest.mark.parametrize("entity", ["property_file", "customer"])
def test_hidden_foreign_and_missing_target_indistinguishable(world, entity):
    row = unresolved(world, entity=entity)
    target = canonical(world, entity)
    other = User.objects.create_user(username="hidden-target", role="consultant", workspace=world.ws)
    type(target).objects.filter(pk=target.pk).update(assigned_to=other)
    for target_id in (target.pk, uuid.uuid4()):
        with pytest.raises(NotFound) as error:
            resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target_id)
        assert error.value.status_code == 404
    foreign = Workspace.objects.create(name="Foreign", slug="resolution-foreign", workspace_mode="team")
    type(target).objects.filter(pk=target.pk).update(workspace=foreign)
    with pytest.raises(NotFound):
        resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    row.duplicate_resolution = "use_existing"
    setattr(row, "resolved_property_file" if entity == "property_file" else "resolved_customer", target)
    row.duplicate_resolved_by = world.actor
    from django.utils import timezone
    row.duplicate_resolved_at = timezone.now()
    with pytest.raises(ModelValidationError):
        row.full_clean()


def test_revalidation_and_rollback(world):
    row = unresolved(world)
    target = canonical(world)
    row = resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    other = User.objects.create_user(username="target-reassigned", role="consultant", workspace=world.ws)
    PropertyFile.objects.filter(pk=target.pk).update(assigned_to=other)
    assert resolution_data(row, world.actor)["target"] is None
    with pytest.raises(NotFound):
        convert_staged_record(record_id=row.pk, actor=world.actor)
    PropertyFile.objects.filter(pk=target.pk).update(assigned_to=world.actor)
    original = StagedRecord.save
    def fail(instance, *args, **kwargs):
        if instance.status == "converted":
            raise RuntimeError("rollback")
        return original(instance, *args, **kwargs)
    with patch.object(StagedRecord, "save", new=fail):
        with pytest.raises(RuntimeError):
            convert_staged_record(record_id=row.pk, actor=world.actor)
    row.refresh_from_db()
    assert row.status == "ready" and row.resolved_property_file == target and row.duplicate_resolution == "use_existing"
    assert row.converted_property_file is None and PropertyFile.objects.count() == 1


@pytest.mark.parametrize("field", ["duplicate_resolution", "resolved_property_file", "resolved_customer", "duplicate_resolved_at", "duplicate_resolved_by"])
def test_no_patch_resolution(world, field):
    row = unresolved(world)
    assert client(world.actor).patch(url(row), {field: "untrusted"}, format="json").status_code == 400


def test_resolution_api_safe_contract_and_target_need_not_be_candidate(world):
    row = unresolved(world, data={})
    target = canonical(world, owner_phone="09121234567", description="private-note")
    api = client(world.actor)
    action = url(row, "duplicate-resolution/use-existing")
    assert client().post(action, {"target_id": str(target.pk)}, format="json").status_code == 401
    assert api.post(action, {"target_id": "bad"}, format="json").status_code == 400
    assert api.post(action, {"target_id": str(target.pk), "resolved_by": str(world.actor.pk)}, format="json").status_code == 400
    response = api.post(action, {"target_id": str(target.pk)}, format="json")
    assert response.status_code == 200
    assert set(response.data) == {"state", "target", "resolved_at", "resolved_by"}
    assert response.data["target"] == {"entity_type": "property_file", "id": str(target.pk), "code": target.code}
    for secret in ("09121234567", "private-note", "raw_payload"):
        assert secret not in json.dumps(response.data)
    duplicate = api.get(url(row, "duplicates"))
    assert duplicate.status_code == 200 and duplicate.data["candidate_count"] == 0
    assert duplicate.data["resolution"]["state"] == "use_existing"
    assert api.delete(url(row, "duplicate-resolution")).data["state"] == "unresolved"
    assert api.post(url(row, "duplicate-resolution/create-new"), {}, format="json").data["state"] == "create_new"


@pytest.mark.parametrize("state", ["null", "workspace_inactive", "user_inactive"])
def test_current_actor_environment_denied(world, state):
    row = unresolved(world)
    if state == "null":
        Workspace.objects.filter(pk=world.ws.pk).update(workspace_mode=None)
    elif state == "workspace_inactive":
        Workspace.objects.filter(pk=world.ws.pk).update(is_active=False)
    else:
        User.objects.filter(pk=world.actor.pk).update(is_active=False)
    with pytest.raises(PermissionDenied):
        resolve_duplicate_as_create_new(record_id=row.pk, actor=world.actor)


def test_team_review_scope_and_foreign_staging(world):
    from apps.ranges.models import Range
    from apps.staging.services import create_staged_record
    w = world
    Workspace.objects.filter(pk=w.ws.pk).update(workspace_mode="team", customer_type="agency_manager")
    authority = User.objects.create_user(username="resolution-authority", workspace=w.ws, role="range_manager")
    Range.objects.create(workspace=w.ws, manager=authority, name="Authority")
    outsider = User.objects.create_user(username="resolution-outsider", workspace=w.ws, role="consultant",
                                      is_staff=True, is_superuser=True, is_workspace_owner=True)
    row = unresolved(w)
    system = create_staged_record(workspace_id=w.ws.pk, entity_type="customer", source_type="api", raw_payload={})
    assert resolve_duplicate_as_create_new(record_id=row.pk, actor=w.actor).duplicate_resolution == "create_new"
    for obj in (row, system):
        with pytest.raises(NotFound):
            resolve_duplicate_as_create_new(record_id=obj.pk, actor=outsider)
        assert resolve_duplicate_as_create_new(record_id=obj.pk, actor=authority).duplicate_resolved_by == authority
    with pytest.raises(NotFound):
        clear_duplicate_resolution(record_id=system.pk, actor=w.actor)
    foreign = Workspace.objects.create(name="Foreign", slug="foreign-stage", workspace_mode="team")
    obj = create_staged_record(workspace_id=foreign.pk, entity_type="customer", source_type="api", raw_payload={})
    for identifier in (obj.pk, uuid.uuid4()):
        with pytest.raises(NotFound):
            resolve_duplicate_as_create_new(record_id=identifier, actor=w.actor)


def test_foreign_resolver_and_opposite_entity_model_constraints(world):
    from django.utils import timezone
    foreign = Workspace.objects.create(name="Foreign", slug="foreign-resolver", workspace_mode="team")
    actor = User.objects.create_user(username="foreign-resolver", workspace=foreign)
    row = unresolved(world)
    row.duplicate_resolution = "create_new"
    row.duplicate_resolved_by = actor
    row.duplicate_resolved_at = timezone.now()
    with pytest.raises(ModelValidationError):
        row.full_clean()
    customer_row = unresolved(world, entity="customer")
    customer_row.duplicate_resolution = "use_existing"
    customer_row.duplicate_resolved_by = world.actor
    customer_row.duplicate_resolved_at = timezone.now()
    customer_row.resolved_property_file = canonical(world)
    with pytest.raises(ModelValidationError):
        customer_row.full_clean()


def test_target_and_resolver_protected_before_conversion(world):
    row = unresolved(world)
    target = canonical(world)
    resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    with pytest.raises(ProtectedError):
        target.delete()
    with pytest.raises(ProtectedError):
        world.actor.delete()
