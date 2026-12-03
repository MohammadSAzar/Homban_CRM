"""Repair-mode outbox integration; no customer mode-transition API."""
from unittest.mock import patch
import pytest
from apps.accounts.models import User
from apps.ranges.models import Range
from apps.organizations.models import Workspace
from apps.organizations import topology_repair as repair
from apps.organizations.topology_services import TopologyMutationError
from apps.organizations.topology_repair_plan import RepairPlanError
from apps.matching.models import RecommendationWork as Work, MatchRecommendation as Recommendation
from apps.matching.generation import process_work, recover_pending
from apps.matching.generation_events import suppress_events
from apps.matching.recommendation_services import change_manual_status
from apps.matching.daily_services import _source_scopes
from apps.notifications.models import Notification
from apps.notifications.services import visible_notifications
from apps.matching.tests.test_generation import world, drain, event
from .test_topology_repair_apply import classify, bootstrap, op
from .test_topology_repair_plan import document

pytestmark = pytest.mark.django_db(transaction=True)


def mode_work(ws):
    return Work.objects.filter(workspace=ws, kind="workspace", target_id=None, material=False)


def transition(world, mode, operations=()):
    before = set(mode_work(world[0]).values_list("pk", flat=True))
    repair.apply_repair_plan(document(world[0], [classify(mode), *operations]))
    return mode_work(world[0]).exclude(pk__in=before).get()


def manager(world):
    with suppress_events():
        return User.objects.create_user(username="mode-manager", workspace=world[0], role="range_manager")


@pytest.mark.parametrize("start", [None, "personal"])
def test_classification_discovers_cross_owner_pairs(world, start):
    Workspace.objects.filter(pk=world[0].pk).update(workspace_mode=start)
    work = transition(world, "team", [bootstrap(manager(world))])
    assert mode_work(world[0]).count() == 1 and not work.material
    assert not Recommendation.objects.exists()
    drain(work)
    assert Recommendation.objects.count() == 2
    before = Notification.objects.count()
    assert not process_work(work.pk, 0)
    drain(work)
    assert Notification.objects.count() == before


def test_null_personal_preserves_own_pair(world):
    with suppress_events():
        world[5].assigned_to = world[1]
        world[5].save()
    Workspace.objects.filter(pk=world[0].pk).update(workspace_mode=None)
    work = transition(world, "personal")
    assert mode_work(world[0]).count() == 1
    drain(work)
    assert list(Recommendation.objects.values_list("viewer_id", flat=True)) == [world[1].pk]


def test_downgrade_filters_immediately_then_invalidates(world):
    team = Range.objects.create(workspace=world[0], name="team", manager=manager(world))
    drain(event(world))
    work = transition(world, "personal", [op("deactivate_range", range_id=team.pk)])
    assert Recommendation.objects.filter(is_currently_recommended=True).count() == 2
    assert not Recommendation.objects.for_viewer(world[1]).exists()
    assert not _source_scopes(world[1])[0].exists()
    assert not visible_notifications(world[1]).exists()
    drain(work)
    assert Recommendation.objects.count() == 2
    assert not Recommendation.objects.filter(is_viewer_valid=True).exists()
    assert not Recommendation.objects.filter(is_currently_recommended=True).exists()


def test_same_mode_and_non_mode_repair_do_not_record_mode_work(world):
    mgr = manager(world)
    repair.apply_repair_plan(document(world[0], [classify("team"), bootstrap(mgr)]))
    assert not mode_work(world[0]).exists()
    team = Range.objects.get(workspace=world[0])
    replacement = User.objects.create_user(username="replacement", workspace=world[0], role="range_manager")
    repair.apply_repair_plan(document(world[0], [op("replace_active_range_manager", range_id=team.pk, manager_id=replacement.pk)]))
    assert not mode_work(world[0]).exists()


@pytest.mark.parametrize("failure", ["final", "after_insert"])
def test_mode_work_rolls_back_with_repair(world, failure):
    Workspace.objects.filter(pk=world[0].pk).update(workspace_mode=None)
    original = repair.reconcile_workspace
    def fail_after(pk):
        original(pk)
        raise RuntimeError("after work insertion")
    target = "require_valid_locked_topology" if failure == "final" else "reconcile_workspace"
    effect = TopologyMutationError("invalid_final") if failure == "final" else fail_after
    with patch.object(repair, target, side_effect=effect), patch("apps.matching.generation_events.publish_work") as publish:
        with pytest.raises((TopologyMutationError, RuntimeError)):
            transition(world, "personal")
        assert not publish.called
    world[0].refresh_from_db()
    assert world[0].workspace_mode is None and not mode_work(world[0]).exists()


def test_invalid_target_and_invalid_topology_remain_rejected(world):
    with pytest.raises(RepairPlanError):
        transition(world, None)
    Workspace.objects.filter(pk=world[0].pk).update(workspace_mode="personal")
    with pytest.raises(TopologyMutationError):
        transition(world, "team")
    assert not mode_work(world[0]).exists()


def test_replay_does_not_duplicate_work(world):
    plan = document(world[0], [classify("personal")])
    repair.apply_repair_plan(plan)
    with pytest.raises(TopologyMutationError, match="repair_plan_stale"):
        repair.apply_repair_plan(plan)
    assert mode_work(world[0]).count() == 1


def test_broker_failure_retains_recoverable_work(world):
    with patch("apps.matching.tasks.generate_recommendations.delay", side_effect=RuntimeError("broker unavailable")):
        work = transition(world, "personal")
    assert not work.completed
    world[0].refresh_from_db()
    assert world[0].workspace_mode == "personal"
    with patch("apps.matching.generation.publish_work") as publish:
        recover_pending()
    assert any(call.args == (work.pk, work.step) for call in publish.call_args_list)


def test_delayed_transition_back_converges_and_isolates(world):
    foreign = Workspace.objects.create(name="foreign", slug="mode-foreign", workspace_mode="team", customer_type="consultant")
    old = transition(world, "personal")
    new = transition(world, "team", [bootstrap(manager(world))])
    drain(new)
    drain(old)
    assert Recommendation.objects.count() == 2
    assert not Recommendation.objects.exclude(viewer__workspace=world[0]).exists()
    assert not Notification.objects.filter(workspace=foreign).exists()
    assert Recommendation.objects.filter(is_currently_recommended=True).count() == 2


@pytest.mark.parametrize("status", ["rejected", "done"])
@pytest.mark.parametrize("timing", ["none", "before", "after"])
def test_mode_recovery_respects_manual_order(world, status, timing):
    with suppress_events():
        world[5].assigned_to = world[1]
        world[5].save()
    drain(event(world))
    row = Recommendation.objects.get(viewer=world[1])
    def mutate():
        world[5].budget += 1
        world[5].save()
        return Work.objects.latest("pk")
    pending = mutate() if timing == "before" else None
    row = change_manual_status(actor=world[1], recommendation_id=row.pk, status=status)
    boundary = row.manual_decision_event
    if timing == "after":
        pending = mutate()
    work = transition(world, "personal")
    row.refresh_from_db()
    assert row.user_status == status and row.manual_decision_event == boundary
    drain(work)
    row.refresh_from_db()
    assert row.user_status == ("new" if timing == "after" else status)
    assert row.manual_decision_event == boundary
    count = Notification.objects.count()
    assert count == (2 if timing == "after" else 1)
    if pending:
        drain(pending)
    assert not process_work(work.pk, 0)
    assert Notification.objects.count() == count
