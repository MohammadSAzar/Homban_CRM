import csv
import io
from unittest.mock import patch
from uuid import uuid4
import pytest
from django.test.utils import CaptureQueriesContext
from django.db import connection
from apps.accounts.models import User
from apps.organizations.models import Workspace
from apps.properties.models import PropertyFile
from apps.customers.models import Customer
from apps.staging.models import StagedRecord
from apps.staging.tests.test_conversion import world
from apps.imports.models import ImportBatch
from apps.imports.mapping import FIELDS
from apps.imports.templates import template_bytes, field_guide
from .test_api import client
from .test_services import batch, preview, commit
from .helpers import csv_upload

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("entity", ["property_file", "customer"])
def test_safe_download_guide_and_round_trip(world, entity):
    api = client(world.actor)
    response = api.get('/api/v1/imports/template/', {'entity_type': entity})
    assert response.status_code == 200 and response.content.startswith(b'\xef\xbb\xbf')
    assert response['Content-Type'] == 'text/csv; charset=utf-8'
    assert response['Content-Disposition'] == f'attachment; filename="homban-{entity}-template.csv"'
    assert response['X-Content-Type-Options'] == 'nosniff'
    assert response['Cache-Control'] == 'private, no-store'
    assert response.content == template_bytes(entity) and len(response.content) < 16384
    rows = list(csv.reader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert len(rows) == 1 and all(not value.startswith(('=', '+', '-', '@')) for value in rows[0])
    guide_response = api.get('/api/v1/imports/field-guide/', {'entity_type': entity})
    assert guide_response.status_code == 200
    guide = guide_response.data
    assert {field['id'] for field in guide['fields']} == FIELDS[entity]
    assert any(field['choices'] for field in guide['fields'])
    assert all('assigned_to' != field['id'] for field in guide['fields'])
    assert str(world.region.pk) not in str(guide) and str(world.actor.pk) not in str(guide)
    canonical = world.file_data if entity == 'property_file' else world.customer_data
    values = [str(canonical.get(column['field'], '')).lower() if isinstance(canonical.get(column['field']), bool)
        else str(canonical.get(column['field'], '')) for column in guide['template_columns']]
    uploaded = api.post('/api/v1/imports/', {'file': csv_upload([rows[0], values], bom=True), 'entity_type': entity}, format='multipart')
    assert uploaded.status_code == 201
    obj = ImportBatch.objects.get(pk=uploaded.data['id'])
    suggestions = uploaded.data['header_suggestions']['suggestions']
    assert all(item['proposed_field'] for item in suggestions)
    assert obj.status == 'uploaded' and obj.mapping == {} and not StagedRecord.objects.exists()
    mapping = {item['column_id']: item['proposed_field'] for item in suggestions}
    obj = preview(world, obj, mapping)
    assert not PropertyFile.objects.exists() and not Customer.objects.exists()
    obj = commit(world, obj)
    stage = obj.rows.get().staged_record
    assert stage.status == 'draft' and stage.duplicate_resolution == 'unresolved'
    assert stage.normalized_data['area' if entity == 'property_file' else 'min_area'] == canonical['area' if entity == 'property_file' else 'min_area']
    assert commit(world, obj).pk == obj.pk and StagedRecord.objects.count() == 1


def test_metadata_only_suggestions_do_not_read_rows_or_write(world):
    obj = batch(world, [['نام مشتری', 'شماره تماس'], ['SECRET-NAME', '09121234567']])
    original = (obj.status, obj.mapping, obj.revision, obj.updated_at)
    api = client(world.actor)
    with CaptureQueriesContext(connection) as queries:
        response = api.get(f'/api/v1/imports/{obj.pk}/')
    assert response.status_code == 200
    assert not any(q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE')) for q in queries)
    assert not any('imports_importrow' in q['sql'] for q in queries)
    assert 'SECRET-NAME' not in str(response.data) and '09121234567' not in str(response.data)
    summary = api.get('/api/v1/imports/').data['results'][0]
    assert 'header_suggestions' not in summary and 'headers' not in summary
    obj.refresh_from_db()
    assert original == (obj.status, obj.mapping, obj.revision, obj.updated_at)


def test_issues_do_not_mutate_source_or_adjacent_rows(world):
    original = [['قیمت کل', 'شماره مالک'], ['۵ میلیارد', 'secret-phone'], ['۱٬۰۰۰٫۵۰', '۰۹۱۲ ۱۲۳۴۵۶۷']]
    obj = batch(world, original, entity='property_file')
    source = list(obj.rows.order_by('number').values_list('source_data', flat=True))
    obj = preview(world, obj, {'c1': 'total_price', 'c2': 'owner_phone'})
    first, second = list(obj.rows.order_by('number'))
    assert {issue['code'] for issue in first.import_issues} == {'ambiguous_monetary_unit', 'invalid_phone'}
    assert 'secret-phone' not in str(first.import_issues) and '۵ میلیارد' not in str(first.import_issues)
    assert first.candidate_data == {} and first.disposition == 'eligible'
    assert second.candidate_data == {'total_price': '1000.50', 'owner_phone': '09121234567'}
    assert source == list(obj.rows.order_by('number').values_list('source_data', flat=True))
    commit(world, obj)
    first.refresh_from_db()
    assert first.staged_record.raw_payload['values'] == source[0]
    assert first.staged_record.validation_issues


@pytest.mark.parametrize('endpoint', ['template', 'field-guide'])
@pytest.mark.parametrize('query,expected_status', [({}, 400), ({'entity_type': 'deal'}, 400),
    ({'entity_type': 'customer', 'workspace_id': 'secret'}, 400),
    ({'entity_type': 'customer', 'format': 'xlsx'}, 404),
    ({'entity_type': 'customer', 'format': 'json'}, 400)])
def test_strict_template_query(world, endpoint, query, expected_status):
    # DRF's default format override rejects unavailable renderers before the
    # handler. Even a supported renderer (json) cannot bypass strict query input.
    response = client(world.actor).get(f'/api/v1/imports/{endpoint}/', query)
    assert response.status_code == expected_status and 'secret' not in str(response.data)
    assert 'Content-Disposition' not in response
    assert 'fields' not in response.data and 'template_columns' not in response.data


@pytest.mark.parametrize('endpoint', ['template', 'field-guide'])
def test_xlsx_format_rejected_before_template_handler(world, endpoint):
    with patch('apps.imports.views.ImportViewSet._template_entity') as handler:
        response = client(world.actor).get(f'/api/v1/imports/{endpoint}/?entity_type=customer&format=xlsx')
    assert response.status_code == 404
    handler.assert_not_called()
    assert 'Content-Disposition' not in response


def test_repeated_query_parameter_rejected(world):
    assert client(world.actor).get('/api/v1/imports/template/?entity_type=customer&entity_type=property_file').status_code == 400


@pytest.mark.parametrize('endpoint', ['template', 'field-guide'])
def test_new_routes_authentication_and_current_workspace(world, endpoint):
    url = f'/api/v1/imports/{endpoint}/?entity_type=customer'
    assert client().get(url).status_code in (401, 403)
    User.objects.filter(pk=world.actor.pk).update(is_staff=True, is_superuser=True, is_workspace_owner=True)
    Workspace.objects.filter(pk=world.ws.pk).update(workspace_mode=None)
    assert client(world.actor).get(url).status_code == 403
    Workspace.objects.filter(pk=world.ws.pk).update(workspace_mode='personal', is_active=False)
    assert client(world.actor).get(url).status_code == 403
    Workspace.objects.filter(pk=world.ws.pk).update(is_active=True)
    User.objects.filter(pk=world.actor.pk).update(is_active=False)
    assert client(world.actor).get(url).status_code == 403


def test_team_no_privilege_bypass_or_foreign_suggestion_access(world):
    obj = batch(world)
    Workspace.objects.filter(pk=world.ws.pk).update(workspace_mode='team')
    other = User.objects.create_user(username='im2-other', workspace=world.ws, role='consultant',
        is_staff=True, is_superuser=True, is_workspace_owner=True)
    assert client(other).get(f'/api/v1/imports/{obj.pk}/').status_code == 404
    assert client(other).get('/api/v1/imports/template/?entity_type=customer').status_code == 200
    foreign = Workspace.objects.create(name='Other', slug='im2-foreign', workspace_mode='personal')
    User.objects.filter(pk=other.pk).update(workspace=foreign)
    # force_authenticate still holds the old Workspace identity. review_actor
    # rejects that stale identity before any ImportBatch lookup.
    with CaptureQueriesContext(connection) as queries:
        denied = client(other).get(f'/api/v1/imports/{obj.pk}/')
    assert denied.status_code == 403
    assert not any('imports_importbatch' in query['sql'].lower() for query in queries)
    assert str(obj.pk) not in str(denied.data) and 'header_suggestions' not in denied.data
    # A current authenticated identity reaches tenant-scoped lookup, where the
    # foreign batch is indistinguishable from a nonexistent UUID.
    other.refresh_from_db()
    api = client(other)
    foreign_response = api.get(f'/api/v1/imports/{obj.pk}/')
    missing_response = api.get(f'/api/v1/imports/{uuid4()}/')
    assert foreign_response.status_code == missing_response.status_code == 404
    assert foreign_response.data == missing_response.data
    assert str(obj.pk) not in str(foreign_response.data)
    assert api.get('/api/v1/imports/').data['count'] == 0
    User.objects.filter(pk=other.pk).update(role='secretary')
    assert client(other).get('/api/v1/imports/template/?entity_type=customer').status_code == 403


def test_field_guide_and_template_do_not_query_tenant_records():
    with CaptureQueriesContext(connection) as queries:
        guide = field_guide('property_file')
        content = template_bytes('property_file')
    assert len(queries) == 0 and guide and content



@pytest.mark.parametrize("entity,data", [
    ("property_file", {"transaction_type": "rent", "deposit_amount": "۳۰۰٬۰۰۰٬۰۰۰", "monthly_rent": "۲۰٬۰۰۰٬۰۰۰"}),
    ("customer", {"customer_type": "tenant", "deposit_budget": "۳۰۰٬۰۰۰٬۰۰۰", "monthly_rent_budget": "۲۰٬۰۰۰٬۰۰۰"}),
])
def test_rent_and_tenant_values_use_canonical_enum_without_scaling(world, entity, data):
    headers = list(data)
    obj = batch(world, [headers, list(data.values())], entity=entity)
    obj = preview(world, obj, {f"c{i+1}": name for i, name in enumerate(headers)})
    row = obj.rows.get()
    assert not row.import_issues
    assert row.candidate_data[headers[0]] == data[headers[0]]
    assert row.candidate_data[headers[1]] == "300000000"
    assert row.candidate_data[headers[2]] == "20000000"
    assert not PropertyFile.objects.exists() and not Customer.objects.exists()


@pytest.mark.parametrize("mapping,code", [({"c1": "assigned_to"}, "unknown_or_protected_destination"),
    ({"secret-column": "name"}, "unknown_source_column"), ({"c1": "name", "c2": "name"}, "duplicate_destination")])
def test_actionable_mapping_error_codes(world, mapping, code):
    obj = batch(world, [["one", "two"], ["private-one", "private-two"]])
    response = client(world.actor).post(f'/api/v1/imports/{obj.pk}/mapping/',
        {"mapping": mapping, "confirm": True}, format='json')
    assert response.status_code == 400 and response.data['mapping']['code'] == code
    assert 'private-one' not in str(response.data) and 'secret-column' not in str(response.data)
    obj.refresh_from_db()
    assert obj.status == 'uploaded' and not StagedRecord.objects.exists()


def test_field_value_limits_are_actionable_canonical_issues(world):
    obj = batch(world, [["area"], ["-1"]], entity='property_file')
    obj = preview(world, obj, {"c1": "area"})
    assert any(issue['code'] == 'numeric_out_of_range' for issue in obj.rows.get().canonical_issues)
    assert obj.rows.get().disposition == 'eligible'


def test_template_guide_post_disallowed_and_unknown_choice_safe(world):
    api = client(world.actor)
    for endpoint in ('template', 'field-guide'):
        url = f'/api/v1/imports/{endpoint}/'
        assert api.post(url, {'entity_type': 'customer'}, format='json').status_code == 405
        response = api.get(url, {'entity_type': 'private-contact'})
        assert response.status_code == 400 and 'private-contact' not in str(response.data)
