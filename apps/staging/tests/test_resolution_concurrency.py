"""ND2 overlapping mutations on independent MySQL connections."""
import pytest
from unittest.mock import patch
from apps.organizations.tests.test_topology_concurrency import overlap
from apps.staging.resolution import resolve_duplicate_as_create_new, resolve_duplicate_as_existing, clear_duplicate_resolution
from apps.staging.conversion import convert_staged_record
from apps.properties.models import PropertyFile
from .test_conversion import world, staged
from .test_duplicates import canonical

pytestmark = pytest.mark.django_db(transaction=True)


def test_two_decisions_serialize(world):
    row = staged(world, decide=False)
    target = canonical(world)
    with patch("apps.matching.generation_events.publish_work"):
        outcomes = overlap(
            lambda: resolve_duplicate_as_create_new(record_id=row.pk, actor=world.actor),
            lambda: resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk))
    assert [ok for ok, _ in outcomes] == [True, True]
    row.refresh_from_db()
    assert row.status == "ready" and row.duplicate_resolution == "use_existing" and row.resolved_property_file == target


@pytest.mark.parametrize("first", ["clear", "select", "convert"])
def test_resolution_conversion_race(world, first):
    row = staged(world)
    target = canonical(world)
    convert = lambda: convert_staged_record(record_id=row.pk, actor=world.actor)
    clear = lambda: clear_duplicate_resolution(record_id=row.pk, actor=world.actor)
    select = lambda: resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    operations = {"clear": (clear, convert), "select": (select, convert), "convert": (convert, select)}[first]
    with patch("apps.matching.generation_events.publish_work"):
        outcomes = overlap(*operations)
    row.refresh_from_db()
    if first == "clear":
        assert [ok for ok, _ in outcomes] == [True, False]
        assert row.status == "ready" and row.duplicate_resolution == "unresolved"
        assert PropertyFile.objects.count() == 1
    elif first == "select":
        assert [ok for ok, _ in outcomes] == [True, True]
        assert row.status == "converted" and row.converted_property_file_id == target.pk
        assert PropertyFile.objects.count() == 1
    else:
        assert [ok for ok, _ in outcomes] == [True, False]
        assert row.status == "converted" and row.duplicate_resolution == "create_new"
        assert row.converted_property_file_id != target.pk and PropertyFile.objects.count() == 2


def test_existing_target_two_conversions_create_nothing(world):
    row = staged(world, decide=False)
    target = canonical(world)
    resolve_duplicate_as_existing(record_id=row.pk, actor=world.actor, target_id=target.pk)
    with patch("apps.matching.generation_events.publish_work") as publish:
        outcomes = overlap(
            lambda: convert_staged_record(record_id=row.pk, actor=world.actor),
            lambda: convert_staged_record(record_id=row.pk, actor=world.actor))
        assert not publish.called
    assert [ok for ok, _ in outcomes] == [True, False]
    row.refresh_from_db()
    assert row.converted_property_file_id == target.pk and PropertyFile.objects.count() == 1


def test_two_reviewers_latest_decision_audit(world):
    from apps.accounts.models import User
    second = User.objects.create_user(username="second-reviewer", workspace=world.ws, role="consultant")
    row = staged(world, decide=False)
    outcomes = overlap(
        lambda: resolve_duplicate_as_create_new(record_id=row.pk, actor=world.actor),
        lambda: resolve_duplicate_as_create_new(record_id=row.pk, actor=second))
    assert [ok for ok, _ in outcomes] == [True, True]
    row.refresh_from_db()
    assert row.duplicate_resolution == "create_new" and row.duplicate_resolved_by == second
