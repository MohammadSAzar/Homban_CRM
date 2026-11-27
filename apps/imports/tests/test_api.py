import pytest
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.organizations.models import Workspace
from apps.ranges.models import Range
from apps.staging.models import StagedRecord
from apps.staging.tests.test_conversion import world
from .helpers import csv_upload
from .test_services import batch, preview

pytestmark = pytest.mark.django_db


def client(actor=None):
    api = APIClient()
    if actor:
        api.force_authenticate(actor)
    return api


def test_authenticated_multipart_explicit_flow_and_safe_lists(world):
    assert client().get('/api/v1/imports/').status_code in (401, 403)
    api = client(world.actor)
    response = api.post('/api/v1/imports/', {'file': csv_upload([['name'], ['private-contact']]),
        'entity_type': 'customer'}, format='multipart')
    assert response.status_code == 201
    url = '/api/v1/imports/' + response.data['id'] + '/'
    assert 'private-contact' not in str(api.get('/api/v1/imports/').data)
    assert 'private-contact' not in str(api.get(url).data)
    assert not StagedRecord.objects.exists()
    assert api.post(url+'mapping/', {'mapping': {'c1': 'name'}, 'confirm': True}, format='json').status_code == 200
    rows = api.get(url+'rows/').data['results']
    assert len(rows) == 1 and 'source_data' not in rows[0]
    assert rows[0]['candidate_data']['name'] == 'private-contact'
    assert not StagedRecord.objects.exists()
    for _ in range(2):
        assert api.post(url+'commit/', {'confirm': True, 'revision': 1}, format='json').status_code == 200
    assert StagedRecord.objects.count() == 1


@pytest.mark.parametrize('field', ['workspace_id', 'created_by', 'assigned_to', 'status'])
def test_protected_upload_fields_rejected(world, field):
    response = client(world.actor).post('/api/v1/imports/', {'file': csv_upload([['name'], ['x']]),
        'entity_type': 'customer', field: str(world.actor.pk)}, format='multipart')
    assert response.status_code == 400


@pytest.mark.parametrize('mode', [None, 'personal'])
def test_current_state_mode_and_activity(world, mode):
    obj = preview(world, batch(world))
    world.ws.workspace_mode = mode
    world.ws.save(update_fields=['workspace_mode'])
    api = client(world.actor)
    url = f'/api/v1/imports/{obj.pk}/'
    assert api.get(url).status_code == (403 if mode is None else 200)
    world.ws.is_active = False
    world.ws.save(update_fields=['is_active'])
    assert api.post(url+'commit/', {'confirm': True, 'revision': obj.revision}, format='json').status_code == 403
    assert not StagedRecord.objects.exists()


def test_team_creator_authority_and_no_privilege_bypass(world):
    world.ws.workspace_mode = 'team'; world.ws.save(update_fields=['workspace_mode'])
    manager = User.objects.create_user(username='im-manager', workspace=world.ws, role='range_manager')
    Range.objects.create(workspace=world.ws, manager=manager, name='Team')
    obj = batch(world)
    other = User.objects.create_user(username='im-other', workspace=world.ws, role='consultant',
        is_staff=True, is_superuser=True, is_workspace_owner=True)
    url = f'/api/v1/imports/{obj.pk}/'
    assert client(world.actor).get(url).status_code == 200
    assert client(manager).get(url).status_code == 200
    assert client(other).get(url).status_code == 404
    assert client(other).get(url+'rows/').status_code == 404
    assert client(other).post(url+'commit/', {'confirm': True, 'revision': 1}, format='json').status_code == 404
    assert client(other).get('/api/v1/imports/').data['count'] == 0


def test_foreign_ids_and_inactive_actor(world):
    obj = batch(world)
    foreign = Workspace.objects.create(name='Other', slug='im-other', workspace_mode='personal')
    actor = User.objects.create_user(username='im-foreign', workspace=foreign, role='consultant')
    url = f'/api/v1/imports/{obj.pk}/'
    assert client(actor).get(url).status_code == 404
    assert client(actor).get(url+'rows/').status_code == 404
    User.objects.filter(pk=world.actor.pk).update(is_active=False)
    assert client(world.actor).get(url).status_code == 403


@pytest.mark.parametrize('role', ['secretary', 'admin'])
def test_noncanonical_write_roles_no_flag_bypass(world, role):
    User.objects.filter(pk=world.actor.pk).update(role=role, is_staff=True, is_superuser=True,
        is_workspace_owner=True)
    assert client(world.actor).get('/api/v1/imports/').status_code == 403


def test_rows_paginated_and_read_only(world):
    obj = batch(world, [['name']] + [['x'] for _ in range(51)])
    response = client(world.actor).get(f'/api/v1/imports/{obj.pk}/rows/')
    assert response.status_code == 200 and response.data['count'] == 51
    assert len(response.data['results']) == 50 and response.data['next']
    obj.refresh_from_db()
    assert obj.status == 'uploaded' and not StagedRecord.objects.exists()
