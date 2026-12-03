"""Converted history never grants current canonical target visibility."""
from unittest.mock import patch

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import User
from apps.organizations.models import Workspace
from apps.ranges.models import Range, RangeMembership
from apps.staging.models import StagedRecord
from apps.staging.resolution import resolve_duplicate_as_existing
from apps.staging.serializers import StagingListSerializer, StagingDetailSerializer
from apps.staging.views import StagingPagination
from .test_conversion import world, staged
from .test_duplicates import canonical
from .test_review_api import BASE, client, url

pytestmark = pytest.mark.django_db


def converted(w, entity, decision="use_existing"):
    row = staged(w, entity=entity, decide=decision == "create_new")
    if decision == "use_existing":
        target = canonical(w, entity)
        resolve_duplicate_as_existing(record_id=row.pk, actor=w.actor, target_id=target.pk)
    response = client(w.actor).post(url(row, "convert"), {}, format="json")
    assert response.status_code == 200, response.data
    row.refresh_from_db()
    target = row.converted_property_file if entity == "property_file" else row.converted_customer
    assert response.data["target"] == {"type": entity, "id": str(target.pk)}
    return row, target


def assert_projection(actor, row, expected):
    api = client(actor)
    detail = api.get(url(row))
    listing = api.get(BASE)
    assert detail.status_code == listing.status_code == 200
    assert detail.data["target"] == expected
    item = next(item for item in listing.data["results"] if item["id"] == str(row.pk))
    assert item["target"] == expected
    return detail.data


@pytest.mark.parametrize("entity", ["property_file", "customer"])
@pytest.mark.parametrize("decision", ["create_new", "use_existing"])
def test_reassignment_hides_converted_target_without_changing_history(world, entity, decision):
    row, target = converted(world, entity, decision)
    expected = {"type": entity, "id": str(target.pk)}
    assert_projection(world.actor, row, expected)
    before = StagedRecord.objects.values().get(pk=row.pk)
    other = User.objects.create_user(username="new-assignee", workspace=world.ws, role="consultant")
    type(target).objects.filter(pk=target.pk).update(assigned_to=other)
    detail = assert_projection(world.actor, row, None)
    assert detail["duplicate_resolution"]["target"] is None
    assert StagedRecord.objects.values().get(pk=row.pk) == before
    # A fresh response must reflect restored access, not a cached denial.
    type(target).objects.filter(pk=target.pk).update(assigned_to=world.actor)
    assert_projection(world.actor, row, expected)


@pytest.mark.parametrize("entity", ["property_file", "customer"])
@pytest.mark.parametrize("loss", ["role", "range"])
def test_role_or_range_scope_loss_hides_converted_target(world, entity, loss):
    row, target = converted(world, entity)
    Workspace.objects.filter(pk=world.ws.pk).update(workspace_mode="team")
    before = StagedRecord.objects.values().get(pk=row.pk)
    if loss == "role":
        User.objects.filter(pk=world.actor.pk).update(role="secretary")
    else:
        User.objects.filter(pk=world.actor.pk).update(role="range_manager")
        consultant = User.objects.create_user(username="local-consultant", workspace=world.ws, role="consultant")
        local = Range.objects.create(workspace=world.ws, manager_id=world.actor.pk, name="Local")
        membership = RangeMembership.objects.create(workspace=world.ws, range=local, user=consultant)
        type(target).objects.filter(pk=target.pk).update(assigned_to=consultant)
        assert_projection(world.actor, row, {"type": entity, "id": str(target.pk)})
        membership.delete()
    # The stale actor passed by force_authenticate must not retain canonical scope.
    assert_projection(world.actor, row, None)
    assert StagedRecord.objects.values().get(pk=row.pk) == before


@pytest.mark.parametrize("entity", ["property_file", "customer"])
def test_foreign_workspace_and_missing_context_fail_closed(world, entity):
    row, target = converted(world, entity)
    for serializer in (StagingListSerializer, StagingDetailSerializer):
        assert serializer(row).data["target"] is None
        assert serializer([row], many=True).data[0]["target"] is None
    foreign = Workspace.objects.create(name="Foreign", slug="target-foreign", workspace_mode="personal")
    actor = User.objects.create_user(username="foreign-reviewer", workspace=foreign, role="consultant")
    assert client(actor).get(url(row)).status_code == 404
    assert client(actor).get(BASE).data["count"] == 0
    # Defend even against an already-malformed canonical tenant link.
    type(target).objects.filter(pk=target.pk).update(workspace=foreign)
    assert_projection(world.actor, row, None)


def test_paginated_target_visibility_queries_do_not_grow_per_row(world):
    for _ in range(4):
        for entity in ("property_file", "customer"):
            converted(world, entity)
    api = client(world.actor)
    def page(size):
        with patch.object(StagingPagination, "page_size", size):
            with CaptureQueriesContext(connection) as queries:
                response = api.get(BASE)
        assert response.status_code == 200
        assert len(response.data["results"]) == size
        assert all(item["target"] is not None for item in response.data["results"])
        assert not any(q["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for q in queries)
        return response, len(queries)
    small, small_count = page(2)
    large, large_count = page(8)
    assert small.data["next"] is not None and large.data["next"] is None
    assert large_count <= small_count
