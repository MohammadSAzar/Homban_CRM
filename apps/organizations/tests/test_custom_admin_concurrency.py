"""R02 proof on independent MySQL connections; owner execution required."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from django.db import connection, connections, transaction
from rest_framework.exceptions import PermissionDenied, NotFound, ValidationError
from apps.locations.services import set_region_mode
from apps.ranges.services import save_range
from apps.organizations.models import CustomAdminGrant, Workspace
from apps.organizations.authority import resolve_workspace_authority
from apps.organizations.custom_admin_services import create_grant, revoke_grant
from .test_custom_admin_consumers import world
from .test_authority import setup

pytestmark = pytest.mark.django_db(transaction=True)


class IntentionalRollback(Exception):
    pass


def overlap(first, second, expected=(None, None)):
    """Adapt topology overlap: only the specifically expected loser is caught.

    First pauses immediately after its real Workspace lock; second finishes any
    preflight before signalling its conflicting lock attempt. No mocked policies.
    """
    assert connection.vendor == "mysql", "R02 proof requires MySQL"
    acquired, attempted = Event(), Event()

    def worker(index, operation):
        db = connections["default"]
        seen = False
        def schedule(execute, sql, params, many, context):
            nonlocal seen
            if not seen and "FOR UPDATE" in sql.upper() and "organizations_workspace" in sql:
                seen = True
                if index == 0:
                    result = execute(sql, params, many, context)
                    acquired.set()
                    assert attempted.wait(10), "second writer did not attempt Workspace lock"
                    return result
                assert acquired.wait(10), "first writer did not acquire Workspace lock"
                attempted.set()
            return execute(sql, params, many, context)
        try:
            db.ensure_connection()
            with db.cursor() as cursor:
                cursor.execute("SELECT CONNECTION_ID(), @@SESSION.transaction_isolation")
                identity, isolation = cursor.fetchone()
                assert isolation.upper().replace("-", " ") == "READ COMMITTED", (
                    f"R02 requires READ COMMITTED; got {isolation}")
                cursor.execute("SET SESSION innodb_lock_wait_timeout = 10")
            with db.execute_wrapper(schedule):
                error_type = expected[index]
                if error_type is None:
                    result = operation()
                else:
                    with pytest.raises(error_type) as caught:
                        operation()
                    assert type(caught.value) is error_type
                    result = caught.value
            assert seen, "operation never reached authoritative Workspace lock"
            return identity, result
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(worker, i, fn) for i, fn in enumerate((first, second))]
        results = [future.result(timeout=30) for future in futures]
    assert results[0][0] != results[1][0]
    assert acquired.is_set() and attempted.is_set()
    return [result for _, result in results]


def create(w, permission):
    assert resolve_workspace_authority(w.ws).authority_user.pk != w.manager.pk
    return create_grant(actor=w.authority, user_id=w.manager.pk, permission=permission)


def mutation(w, permission):
    if permission == "manage_ranges":
        return lambda: save_range(actor=w.manager, range_id=w.own.pk, data={"name": "Changed"})
    return lambda: set_region_mode(actor=w.manager, data={"region_mode": "custom"})


def value(w, permission):
    if permission == "manage_ranges":
        w.own.refresh_from_db()
        return w.own.name
    w.ws.refresh_from_db()
    return w.ws.region_mode


PERMISSIONS = ["manage_ranges", "manage_workspace_settings"]


@pytest.mark.parametrize("permission", PERMISSIONS)
@pytest.mark.parametrize("revoke_first", [True, False])
def test_revoke_mutation_both_orders(world, permission, revoke_first):
    w = world
    grant = create(w, permission)
    before = value(w, permission)
    change = mutation(w, permission)
    revoke = lambda: revoke_grant(actor=w.authority, grant_id=grant.pk)
    if revoke_first:
        overlap(revoke, change, (None, PermissionDenied))
        assert value(w, permission) == before
    else:
        overlap(change, revoke)
        assert value(w, permission) == ("Changed" if permission == "manage_ranges" else "custom")
    assert not CustomAdminGrant.objects.filter(pk=grant.pk).exists()
    # Same preloaded actor must not authorize another request after revocation.
    with pytest.raises(PermissionDenied):
        change()


def test_concurrent_duplicate_create(world):
    operation = lambda: create(world, "manage_ranges")
    overlap(operation, operation, (None, ValidationError))
    assert CustomAdminGrant.objects.filter(workspace=world.ws, user=world.manager,
                                          permission="manage_ranges").count() == 1
    assert CustomAdminGrant.objects.count() == 1


def test_concurrent_duplicate_revoke(world):
    grant = create(world, "manage_ranges")
    operation = lambda: revoke_grant(actor=world.authority, grant_id=grant.pk)
    overlap(operation, operation, (None, NotFound))
    assert not CustomAdminGrant.objects.exists()


@pytest.mark.parametrize("permission", PERMISSIONS)
@pytest.mark.parametrize("rollback_side", ["revoke", "mutation"])
def test_rollback_restores_correct_serialized_state(world, permission, rollback_side):
    w = world
    grant = create(w, permission)
    before = value(w, permission)
    change = mutation(w, permission)
    revoke = lambda: revoke_grant(actor=w.authority, grant_id=grant.pk)
    def rolled_back():
        with transaction.atomic():
            (revoke if rollback_side == "revoke" else change)()
            raise IntentionalRollback()
    overlap(rolled_back, change if rollback_side == "revoke" else revoke,
            (IntentionalRollback, None))
    assert CustomAdminGrant.objects.filter(pk=grant.pk).exists() == (rollback_side == "revoke")
    assert value(w, permission) == (("Changed" if permission == "manage_ranges" else "custom")
                                  if rollback_side == "revoke" else before)


def test_manager_replacement_revokes_local_scope(world):
    w = world
    grant = create(w, "manage_ranges")
    incoming = w.user()
    before = w.own.name
    replace = lambda: save_range(actor=w.authority, range_id=w.own.pk, data={"manager": str(incoming.pk)})
    overlap(replace, mutation(w, "manage_ranges"), (None, PermissionDenied))
    w.own.refresh_from_db()
    assert w.own.manager_id == incoming.pk and w.own.name == before
    assert CustomAdminGrant.objects.filter(pk=grant.pk).exists()


def test_foreign_target_under_overlap(world):
    w = world
    grant = create(w, "manage_ranges")
    foreign = Workspace.objects.create(name="Foreign", slug="r02-foreign", workspace_mode="team")
    from apps.ranges.models import Range
    target = Range.objects.create(workspace=foreign, name="Untouched", is_active=False)
    foreign_write = lambda: save_range(actor=w.manager, range_id=target.pk, data={"name": "Forbidden"})
    revoke = lambda: revoke_grant(actor=w.authority, grant_id=grant.pk)
    overlap(foreign_write, revoke, (NotFound, None))
    target.refresh_from_db()
    assert target.name == "Untouched" and target.workspace_id == foreign.pk
    assert not CustomAdminGrant.objects.exists()


def test_absent_grant_preflight_denial_then_creation(world):
    # Settings rejects before the authoritative lock when no grant exists. It is
    # deliberately not forced through overlap(), which requires two lock attempts.
    operation = mutation(world, "manage_workspace_settings")
    before = value(world, "manage_workspace_settings")
    with pytest.raises(PermissionDenied):
        operation()
    assert value(world, "manage_workspace_settings") == before
    grant = create(world, "manage_workspace_settings")
    operation()
    assert value(world, "manage_workspace_settings") == "custom"
    assert CustomAdminGrant.objects.filter(pk=grant.pk).count() == 1
