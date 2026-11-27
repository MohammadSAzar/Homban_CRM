import pytest
from apps.organizations.tests.test_topology_concurrency import overlap
from apps.staging.tests.test_conversion import world
from apps.staging.models import StagedRecord
from .test_services import batch, preview, commit

pytestmark = pytest.mark.django_db(transaction=True)


def test_mysql_overlapping_confirm_is_exactly_once(world):
    obj = preview(world, batch(world))
    outcomes = overlap(lambda: commit(world, obj), lambda: commit(world, obj))
    assert all(ok for ok, result in outcomes)
    assert StagedRecord.objects.count() == 1
    obj.refresh_from_db()
    assert obj.status == 'committed' and obj.staged_count == 1
    assert obj.rows.get().staged_record_id == StagedRecord.objects.get().pk
