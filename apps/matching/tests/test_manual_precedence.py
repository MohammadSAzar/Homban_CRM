"""Serialized business ordering, independently of worker delivery order."""
from unittest.mock import patch

import pytest
from django.db import transaction

from apps.matching.models import MatchRecommendation as Recommendation, RecommendationWork as Work
from apps.matching.generation import reconcile_workspace, process_work
from apps.matching.recommendation_services import (
    change_manual_status, open_recommendation, refresh_recommendation, ChangeContext,
)
from apps.matching.generation_events import suppress_events
from .test_generation import world, drain, event

pytestmark = pytest.mark.django_db


def own_pair(world):
    with suppress_events():
        world[5].assigned_to = world[1]
        world[5].save()
    drain(event(world))
    return Recommendation.objects.get(viewer=world[1])


def material(world):
    world[4].parking = not world[4].parking
    world[4].save()
    return Work.objects.latest("pk")


def decide(world, row, status):
    return change_manual_status(actor=world[1], recommendation_id=row.pk, status=status)


def pending_before_decision(world, status):
    row = own_pair(world)
    applied = row.last_generation_event
    old = material(world)
    row = decide(world, row, status)
    assert row.manual_decision_event == old.pk
    assert row.last_generation_event == applied
    with patch("apps.notifications.producers.recommendation_notification") as notify:
        drain(old)
    assert not any(call.args[1] == "reactivated" for call in notify.call_args_list)
    row.refresh_from_db()
    assert row.user_status == status
    assert row.last_generation_event == old.pk
    assert row.is_currently_recommended
    return row


def test_pending_material_event_after_manual_rejection(world):
    pending_before_decision(world, "rejected")


def test_pending_material_event_after_manual_done(world):
    pending_before_decision(world, "done")


def later_material(world, status):
    row = decide(world, own_pair(world), status)
    boundary = row.manual_decision_event
    later = material(world)
    assert later.pk > boundary
    with patch("apps.notifications.producers.recommendation_notification") as notify:
        drain(later)
        drain(later)
    assert sum(call.args[1] == "reactivated" for call in notify.call_args_list) == 1
    row.refresh_from_db()
    assert row.user_status == "new"
    assert row.manual_decision_event == boundary


def test_material_event_after_manual_rejection_can_reactivate(world):
    later_material(world, "rejected")


def test_material_event_after_manual_done_can_reactivate(world):
    later_material(world, "done")


@pytest.mark.parametrize("status", ["rejected", "done"])
def test_ordinary_reconcile_after_manual_decision_preserves_status(world, status):
    row = decide(world, own_pair(world), status)
    drain(reconcile_workspace(world[0].pk))
    row.refresh_from_db()
    assert row.user_status == status


@pytest.mark.parametrize("status", ["rejected", "done"])
def test_recovery_overtaking_old_material_event_respects_manual_decision(world, status):
    row = own_pair(world)
    old = material(world)
    decide(world, row, status)
    recovery = reconcile_workspace(world[0].pk)
    drain(recovery)
    drain(old)
    row.refresh_from_db()
    assert row.user_status == status and row.last_generation_event == recovery.pk


@pytest.mark.parametrize("newer_first", [False, True])
def test_mixed_pre_and_post_decision_material_events(world, newer_first):
    row = own_pair(world)
    old = material(world)
    decide(world, row, "rejected")
    new = material(world)
    if newer_first:
        drain(new)
        drain(old)
    else:
        drain(old)
        row.refresh_from_db()
        assert row.user_status == "rejected"
        drain(new)
    row.refresh_from_db()
    assert row.user_status == "new" and row.last_generation_event == new.pk


def test_open_then_reject_with_pending_material_event(world):
    row = own_pair(world)
    old = material(world)
    opened, *_ = open_recommendation(actor=world[1], recommendation_id=row.pk)
    assert opened.manual_decision_event is None
    assert opened.last_generation_event == row.last_generation_event
    baseline = opened.score_at_last_view
    decide(world, row, "rejected")
    drain(old)
    opened, *_ = open_recommendation(actor=world[1], recommendation_id=row.pk)
    assert opened.user_status == "rejected"
    assert opened.manual_decision_event == old.pk
    assert opened.score_at_last_view == baseline
    seen = decide(world, opened, "seen")
    assert seen.manual_decision_event == old.pk


def test_duplicate_and_out_of_order_delivery_preserves_precedence(world):
    row = own_pair(world)
    old = material(world)
    decide(world, row, "rejected")
    newer = material(world)
    recovery = reconcile_workspace(world[0].pk)
    drain(recovery)
    row = decide(world, row, "done")
    before = Recommendation.objects.values().get(pk=row.pk)
    drain(newer)
    drain(old)
    assert not process_work(recovery.pk, 0)
    assert Recommendation.objects.values().get(pk=row.pk) == before


def test_manual_decision_rollback_does_not_advance_precedence(world):
    row = own_pair(world)
    old = material(world)
    with pytest.raises(RuntimeError):
        with transaction.atomic():
            decide(world, row, "rejected")
            raise RuntimeError("rollback")
    row.refresh_from_db()
    assert row.manual_decision_event is None and row.user_status == "new"
    drain(old)
    row.refresh_from_db()
    assert row.last_generation_event == old.pk


@pytest.mark.parametrize("later_restore", [False, True])
def test_source_restoration_respects_manual_boundary(world, later_restore):
    row = own_pair(world)
    world[4].status = "inactive"
    world[4].save()
    drain(Work.objects.latest("pk"))
    if not later_restore:
        world[4].status = "active"
        world[4].save()
    decide(world, row, "rejected")
    if later_restore:
        world[4].status = "active"
        world[4].save()
    drain(reconcile_workspace(world[0].pk))
    row.refresh_from_db()
    assert row.user_status == ("new" if later_restore else "rejected")


def test_single_pair_context_cannot_override_recorded_decision(world):
    row = own_pair(world)
    material(world)
    decide(world, row, "rejected")
    refreshed = refresh_recommendation(viewer=world[1], property_file=world[4], customer=world[5],
                                       change=ChangeContext(material_inputs_changed=True))
    assert refreshed.user_status == "rejected"


def test_known_zero_boundary_is_not_legacy_unknown(world):
    with suppress_events():
        world[5].assigned_to = world[1]
        world[5].save()
        row = refresh_recommendation(viewer=world[1], property_file=world[4], customer=world[5])
    assert not Work.objects.filter(workspace=world[0]).exists()
    row = decide(world, row, "rejected")
    assert row.manual_decision_event == 0
    refreshed = refresh_recommendation(viewer=world[1], property_file=world[4], customer=world[5],
                                       change=ChangeContext(material_inputs_changed=True))
    assert refreshed.user_status == "rejected"
    drain(material(world))
    row.refresh_from_db()
    assert row.user_status == "new"


def test_historical_unknown_order_retains_legacy_behavior(world):
    from apps.matching.recommendation_models import _LIFECYCLE_WRITE
    row = own_pair(world)
    # Simulate a pre-migration manual decision: no historical boundary can be inferred.
    row.user_status = "rejected"
    row.save(_token=_LIFECYCLE_WRITE)
    assert row.manual_decision_event is None
    drain(material(world))
    row.refresh_from_db()
    assert row.user_status == "new" and row.manual_decision_event is None
