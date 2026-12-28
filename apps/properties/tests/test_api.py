import uuid
from types import SimpleNamespace

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User
from apps.locations.models import City, Region
from apps.organizations.models import Workspace
from apps.ranges.models import Range, RangeMembership
from apps.properties.models import PropertyFile, PropertyFileImage
from apps.properties.services import create_property_file
from apps.properties.api_services import save_file

pytestmark = pytest.mark.django_db
BASE = "/api/v1/property-files/"
ELIGIBLE = BASE + "eligible-consultants/"


def client_for(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION="Bearer " + str(AccessToken.for_user(user)))
    return client


def url(item):
    return BASE + str(item.pk) + "/"


@pytest.fixture
def world():
    workspace = Workspace.objects.create(name="اول", slug="files-first", customer_type="agency_manager")
    foreign_workspace = Workspace.objects.create(name="دوم", slug="files-other", customer_type="consultant")
    def user(name, role="consultant", ws=workspace):
        return User.objects.create_user(username=name, workspace=ws, role=role)
    agency = user("agency", "agency_manager")
    manager = user("manager", "range_manager")
    consultant = user("consultant")
    second = user("second")
    unrelated = user("unrelated")
    foreign_user = user("foreign", ws=foreign_workspace)
    team = Range.objects.create(workspace=workspace, name="اول", manager=manager)
    other_team = Range.objects.create(workspace=workspace, name="دوم", manager=manager)
    RangeMembership.objects.create(workspace=workspace, range=team, user=consultant)
    RangeMembership.objects.create(workspace=workspace, range=other_team, user=second)
    city = City.objects.create(workspace=workspace, name="تهران")
    region = Region.objects.create(workspace=workspace, city=city, name="ونک")
    foreign_city = City.objects.create(workspace=foreign_workspace, name="تهران")
    foreign_region = Region.objects.create(workspace=foreign_workspace, city=foreign_city, name="ونک")
    def file(assignee, ws=workspace, location=city):
        return create_property_file(workspace=ws, assigned_to=assignee, city=location,
            region=region if ws == workspace else foreign_region, area=100, bedrooms=0, total_price=1000,
            transaction_type="sale", owner_name="نام محرمانه", owner_phone="09121111111",
            visit_contact_phone="09122222222", description="یادداشت محرمانه", address="نشانی محرمانه",
            valuable_reasons=["قیمت مناسب"], image_references=["private/image"])
    own = file(consultant)
    managed = file(second)
    outside = file(unrelated)
    foreign_file = file(foreign_user, foreign_workspace, foreign_city)
    return SimpleNamespace(**locals())


def body(world, **changes):
    return {"transaction_type": "sale", "city": str(world.city.pk), "region": str(world.region.pk), "area": "100", "bedrooms": 0, "total_price": 1000, **changes}


@pytest.mark.parametrize("actor", ["agency", "manager"])
def test_eligible_consultants_include_new_members_without_files(world, actor):
    new = world.user("new-consultant")
    RangeMembership.objects.create(workspace=world.workspace, range=world.team, user=new)
    assert not PropertyFile.objects.filter(assigned_to=new).exists()
    client = client_for(getattr(world, actor))
    response = client.get(ELIGIBLE, {"workspace": str(world.foreign_workspace.pk)})
    assert response.status_code == 200
    expected = [world.consultant, new, world.second]
    if actor == "agency":
        expected.append(world.unrelated)
    assert response.data["count"] == len(expected)
    assert response.data["results"] == [
        {"id": str(user.pk), "name": user.username} for user in expected
    ]
    assert client.post(BASE, body(world, assigned_to=str(new.pk)), format="json").status_code == 201


def test_eligible_consultants_range_revocation_and_agency_scope(world):
    other_manager = world.user("other-manager", "range_manager")
    world.other_team.manager = other_manager
    world.other_team.save()
    manager = client_for(world.manager)
    agency = client_for(world.agency)
    assert manager.get(ELIGIBLE).data["results"] == [{"id": str(world.consultant.pk), "name": "consultant"}]
    world.team.is_active = False
    world.team.save()
    assert manager.get(ELIGIBLE).data["results"] == []
    assert manager.post(BASE, body(world, assigned_to=str(world.consultant.pk)), format="json").status_code == 400
    assert {row["id"] for row in agency.get(ELIGIBLE).data["results"]} == {
        str(world.consultant.pk), str(world.second.pk), str(world.unrelated.pk),
    }


def test_eligible_consultants_self_only_and_read_only(world):
    assert APIClient().get(ELIGIBLE).status_code == 401
    client = client_for(world.consultant)
    assert client.get(ELIGIBLE).data["results"] == [{"id": str(world.consultant.pk), "name": "consultant"}]
    assert client.post(ELIGIBLE, {}, format="json").status_code == 405
    result = client.post(BASE, body(world), format="json")
    assert result.status_code == 201
    assert result.data["assigned_to"]["id"] == str(world.consultant.pk)


@pytest.mark.parametrize("actor", ["agency", "manager", "consultant"])
def test_create_and_contact_detail(world, actor):
    user = getattr(world, actor)
    client = client_for(user)
    data = body(world, region=str(world.region.pk), owner_name="مالک", owner_phone="09120000000",
        visit_contact_phone="09123333333", description="توضیح", address="نشانی", area="90.25",
        parking=False, storage=None, elevator=True, balcony=False, valuable_reasons=["موقعیت", "قیمت"])
    if actor != "consultant":
        data["assigned_to"] = str(world.consultant.pk)
    response = client.post(BASE, data, format="json")
    assert response.status_code == 201, response.data
    assert response.data["owner_name"] == "مالک"
    assert response.data["owner_phone"] == "09120000000"
    assert response.data["visit_contact_phone"] == "09123333333"
    assert set(response.data["valuable_reasons"]) == {"موقعیت", "قیمت"}
    assert response.data["parking"] is False and response.data["storage"] is None
    assert set(response.data["assigned_to"]) == {"id", "username", "first_name", "last_name"}
    assert response.data["assigned_to"]["id"] == str(world.consultant.pk)
    assert PropertyFile.objects.get(pk=response.data["id"]).workspace == world.workspace
    assert client.get(BASE + response.data["id"] + "/").data["description"] == "توضیح"


@pytest.mark.parametrize("actor", ["agency", "manager", "consultant"])
@pytest.mark.parametrize("target", ["foreign_user", "agency", "manager"])
def test_ineligible_assignment(world, actor, target):
    client = client_for(getattr(world, actor))
    assert client.post(BASE, body(world, assigned_to=str(getattr(world, target).pk)), format="json").status_code == 400


def test_consultant_cannot_assign_another(world):
    client = client_for(world.consultant)
    assert client.post(BASE, body(world, assigned_to=str(world.second.pk)), format="json").status_code == 400
    assert client.patch(url(world.own), {"assigned_to": str(world.second.pk)}, format="json").status_code == 400
    assert client.patch(url(world.own), {"assigned_to": str(world.consultant.pk)}, format="json").status_code == 200


@pytest.mark.parametrize("actor", ["agency", "manager"])
def test_manager_requires_explicit_active_target(world, actor):
    client = client_for(getattr(world, actor))
    assert client.post(BASE, body(world), format="json").status_code == 400
    assert str(world.consultant.pk) in {row["id"] for row in client.get(ELIGIBLE).data["results"]}
    world.consultant.is_active = False
    world.consultant.save()
    assert str(world.consultant.pk) not in {row["id"] for row in client.get(ELIGIBLE).data["results"]}
    assert client.post(BASE, body(world, assigned_to=str(world.consultant.pk)), format="json").status_code == 400
    # Historical records stay manageable; user activation is never implicit.
    assert client.patch(url(world.own), {"description": "تاریخی"}, format="json").status_code == 200


def test_range_manager_union_and_revocation(world):
    client = client_for(world.manager)
    assert {row["id"] for row in client.get(BASE).data["results"]} == {str(world.own.pk), str(world.managed.pk)}
    for user in (world.consultant, world.second):
        assert client.post(BASE, body(world, assigned_to=str(user.pk)), format="json").status_code == 201
    assert client.post(BASE, body(world, assigned_to=str(world.unrelated.pk)), format="json").status_code == 400
    world.team.is_active = False
    world.team.save()
    assert client.get(url(world.own)).status_code == 404
    assert client.get(url(world.managed)).status_code == 200
    world.other_team.is_active = False
    world.other_team.save()
    assert client.get(BASE).data["count"] == 0
    assert client.post(BASE, body(world, assigned_to=str(world.second.pk)), format="json").status_code == 400


@pytest.mark.parametrize("actor,expected", [("agency", 3), ("manager", 2), ("consultant", 1)])
def test_list_scope_and_no_sensitive_list_fields(world, actor, expected):
    client = client_for(getattr(world, actor))
    response = client.get(BASE, {"workspace": str(world.foreign_workspace.pk)})
    assert response.status_code == 200
    assert response.data["count"] == expected
    for row in response.data["results"]:
        assert not {"owner_name", "owner_phone", "visit_contact_phone", "description", "address", "images", "password", "groups", "user_permissions"} & set(row)
    assert client.get(url(world.own)).data["owner_phone"] == world.own.owner_phone


@pytest.mark.parametrize("actor", ["manager", "consultant"])
@pytest.mark.parametrize("operation", ["get", "patch", "image_add", "image_delete", "image_order"])
def test_other_owner_or_workspace_is_not_found(world, actor, operation):
    client = client_for(getattr(world, actor))
    for item in (world.outside, world.foreign_file):
        if operation == "get":
            response = client.get(url(item))
        elif operation == "patch":
            response = client.patch(url(item), {"description": "تغییر", "valuable_reasons": []}, format="json")
        elif operation == "image_add":
            response = client.post(url(item) + "images/", {"reference": "x"}, format="json")
        elif operation == "image_delete":
            response = client.delete(url(item) + "images/" + str(item.images.first().pk) + "/")
        else:
            response = client.patch(url(item) + "images/", {"order": []}, format="json")
        assert response.status_code == 404, response.data
        assert not any(value in str(response.data) for value in (item.owner_phone, item.visit_contact_phone, item.owner_name, item.description, item.address))
    assert client.get(url(world.foreign_file)).data == client.get(BASE + str(uuid.uuid4()) + "/").data


@pytest.mark.parametrize("role", ["secretary", "admin"])
@pytest.mark.parametrize("owner", [False, True])
def test_denied_roles_even_owner_or_staff(world, role, owner):
    actor = User.objects.create_user(username=role, workspace=world.workspace, role=role, is_workspace_owner=owner, is_staff=True, is_superuser=True)
    client = client_for(actor)
    assert client.get(BASE).status_code == 403
    assert client.get(ELIGIBLE).status_code == 403
    assert client.get(url(world.own)).status_code == 403
    assert client.post(BASE, body(world), format="json").status_code == 403
    assert client.patch(url(world.own), {"status": "inactive"}, format="json").status_code == 403


@pytest.mark.parametrize("actor", ["manager", "consultant"])
def test_owner_does_not_expand_scope(world, actor):
    user = getattr(world, actor)
    user.is_workspace_owner = True
    user.save()
    assert client_for(user).get(url(world.outside)).status_code == 404


@pytest.mark.parametrize("field,value", [
    ("workspace", "fake"), ("workspace_id", "fake"), ("code", "fake"), ("id", "fake"),
    ("created_at", "2020-01-01"), ("updated_at", "2020-01-01"), ("source", "divar"), ("price_per_square_meter", 0),
    ("is_superuser", True), ("images", []), ("assigned_to_id", "fake"),
])
def test_immutable_and_extra_payload_rejected(world, field, value):
    client = client_for(world.consultant)
    assert client.post(BASE, body(world, **{field: value}), format="json").status_code == 400
    assert client.patch(url(world.own), {field: value}, format="json").status_code == 400


@pytest.mark.parametrize("changes", [
    {"area": -1}, {"bedrooms": -1}, {"total_price": -1}, {"building_age": -2},
    {"unit_floor": -3}, {"total_floors": -1}, {"units_per_floor": -1},
    {"deposit_amount": 0}, {"monthly_rent": 0}, {"transaction_type": "bad"},
    {"status": "bad"}, {"parking": "bad"},
])
def test_domain_validation(world, changes):
    response = client_for(world.consultant).post(BASE, body(world, **changes), format="json")
    assert response.status_code == 400, response.data


def test_rent_and_transaction_change(world):
    client = client_for(world.consultant)
    response = client.post(BASE, body(world, transaction_type="rent", total_price=None, deposit_amount="100.50", monthly_rent="25.25"), format="json")
    assert response.status_code == 201, response.data
    endpoint = BASE + response.data["id"] + "/"
    assert client.patch(endpoint, {"total_price": 5}, format="json").status_code == 400
    assert client.patch(endpoint, {"transaction_type": "sale", "deposit_amount": None, "monthly_rent": None, "total_price": 10}, format="json").status_code == 200


def test_locations_and_cross_workspace_assignment(world):
    client = client_for(world.agency)
    for fields in ({"city": str(world.foreign_city.pk)}, {"region": str(world.foreign_region.pk)}, {"assigned_to": str(world.foreign_user.pk)}):
        response = client.patch(url(world.own), fields, format="json")
        assert response.status_code == 400
    city = City.objects.create(workspace=world.workspace, name="ری")
    assert client.patch(url(world.own), {"city": str(city.pk), "region": str(world.region.pk)}, format="json").status_code == 400
    assert client.get(url(world.foreign_file)).status_code == 404
    assert client.patch(url(world.foreign_file), {"status": "inactive"}, format="json").status_code == 404


@pytest.mark.parametrize("status", PropertyFile.Status.values)
def test_status_and_no_hard_delete(world, status):
    client = client_for(world.consultant)
    assert client.patch(url(world.own), {"status": status}, format="json").status_code == 200
    assert client.get(url(world.own)).status_code == 200
    assert client.delete(url(world.own)).status_code == 405
    assert client.put(url(world.own), {}, format="json").status_code == 405
    assert world.own.images.count() == 1


def test_reassignment_scope(world):
    agency, manager = client_for(world.agency), client_for(world.manager)
    assert manager.patch(url(world.own), {"assigned_to": str(world.second.pk)}, format="json").status_code == 200
    assert client_for(world.consultant).get(url(world.own)).status_code == 404
    assert manager.patch(url(world.own), {"assigned_to": str(world.unrelated.pk)}, format="json").status_code == 400
    assert agency.patch(url(world.own), {"assigned_to": str(world.unrelated.pk)}, format="json").status_code == 200
    assert manager.get(url(world.own)).status_code == 404


def test_reasons_replace_and_rollback(world):
    client = client_for(world.consultant)
    assert client.patch(url(world.own), {"valuable_reasons": ["یک", "دو"], "is_valuable": True}, format="json").status_code == 200
    response = client.patch(url(world.own), {"description": "rollback", "valuable_reasons": ["تکراری", "تکراری"]}, format="json")
    assert response.status_code == 400
    world.own.refresh_from_db()
    assert world.own.description != "rollback"
    assert set(world.own.valuable_reasons.values_list("reason", flat=True)) == {"یک", "دو"}
    assert client.patch(url(world.own), {"valuable_reasons": []}, format="json").status_code == 200
    assert world.own.valuable_reasons.count() == 0
    assert world.own.is_valuable


def test_images_add_reorder_remove(world):
    client = client_for(world.consultant)
    images_url = url(world.own) + "images/"
    first = world.own.images.first()
    response = client.post(images_url, {"reference": "https://example.com/image.jpg"}, format="json")
    assert response.status_code == 201, response.data
    second = response.data["id"]
    assert response.data["sort_order"] == 1
    assert client.patch(images_url, {"order": [second, str(first.pk)]}, format="json").status_code == 204
    detail = client.get(url(world.own)).data
    assert [image["id"] for image in detail["images"]] == [second, str(first.pk)]
    for order in ([second], [second, second], [second, str(world.foreign_file.images.first().pk)]):
        assert client.patch(images_url, {"order": order}, format="json").status_code == 400
    assert client.delete(images_url + str(first.pk) + "/").status_code == 204
    assert client.delete(images_url + str(world.managed.images.first().pk) + "/").status_code == 404
    assert client.post(images_url, {"reference": "x", "sort_order": 20}, format="json").status_code == 400
    assert client.post(images_url, {"reference": ""}, format="json").status_code == 400


@pytest.mark.parametrize("filters", [
    {"transaction_type": "sale"}, {"status": "archived"}, {"min_area": 99}, {"max_area": 101},
    {"bedrooms": 3}, {"min_total_price": 999}, {"max_total_price": 1001}, {"is_valuable": "true"},
    {"source": "manual"},
])
def test_filters(world, filters):
    world.own.status = "archived"
    world.own.area = 100
    world.own.bedrooms = 3
    world.own.total_price = 1000
    world.own.is_valuable = True
    world.own.save()
    world.managed.transaction_type = "rent"
    world.managed.total_price = None
    world.managed.deposit_amount = 0
    world.managed.monthly_rent = 0
    world.managed.area = 200 if "max_area" in filters else 50
    world.managed.save()
    response = client_for(world.manager).get(BASE, filters)
    assert response.status_code == 200, response.data
    ids = {row["id"] for row in response.data["results"]}
    assert str(world.own.pk) in ids
    if "source" not in filters:
        assert str(world.managed.pk) not in ids


def test_uuid_filters_and_invalid_filters(world):
    world.own.region = Region.objects.create(workspace=world.workspace, city=world.city, name="ویژه")
    world.own.save()
    client = client_for(world.agency)
    for field, target in (("assigned_to", world.consultant), ("region", world.own.region)):
        assert client.get(BASE, {field: str(target.pk)}).data["count"] == 1
    assert client.get(BASE, {"city": str(world.city.pk)}).data["count"] == 3
    assert client.get(BASE, {"assigned_to": str(world.foreign_user.pk)}).data["count"] == 0
    for params in ({"city": "bad"}, {"min_area": "bad"}, {"status": "bad"}):
        assert client.get(BASE, params).status_code == 400


@pytest.mark.parametrize("actor", ["agency", "manager", "consultant"])
def test_list_detail_queries_do_not_grow(world, actor):
    client = client_for(getattr(world, actor))
    for _ in range(2):
        with CaptureQueriesContext(connection) as queries:
            response = client.get(BASE)
        assert response.status_code == 200
        assert len(queries) == 3
        with CaptureQueriesContext(connection) as queries:
            response = client.get(url(world.own))
        assert response.status_code == 200
        assert len(queries) == 4
        create_property_file(workspace=world.workspace, assigned_to=world.consultant, city=world.city,
            transaction_type="sale", region=world.region, area=100, bedrooms=0, total_price=1000, image_references=["a", "b"], valuable_reasons=["الف", "ب"])
        PropertyFileImage.objects.create(property_file=world.own, reference="extra")


def test_anonymous_inactive_and_current_role(world):
    assert APIClient().get(BASE).status_code == 401
    client = client_for(world.consultant)
    world.consultant.is_active = False
    world.consultant.save()
    assert client.get(BASE).status_code == 401
    world.consultant.is_active = True
    world.consultant.role = "admin"
    world.consultant.save()
    assert client.get(BASE).status_code == 403


def test_services_recheck_actor_and_reject_privileges(world):
    User.objects.filter(pk=world.agency.pk).update(role="secretary")
    with pytest.raises(PermissionDenied):
        save_file(actor=world.agency, data={"description": "x"}, file_id=world.own.pk)
    with pytest.raises(ValidationError):
        save_file(actor=world.consultant, data={"workspace": world.foreign_workspace.pk}, file_id=world.own.pk)


@pytest.mark.parametrize("state", ["inactive_workspace", "workspace_less"])
def test_customer_auth_state(world, state):
    client = client_for(world.consultant)
    if state == "inactive_workspace":
        world.workspace.is_active = False
        world.workspace.save()
    else:
        world.consultant.workspace = None
        world.consultant.save()
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, body(world), format="json").status_code == 401


def test_membership_move_revokes_management_immediately(world):
    client = client_for(world.manager)
    team = Range.objects.create(workspace=world.workspace, name="بدون مدیر")
    membership = world.consultant.range_membership
    membership.range = team
    membership.save()
    assert client.get(url(world.own)).status_code == 404
    assert client.patch(url(world.own), {"status": "inactive"}, format="json").status_code == 404
    assert client.post(BASE, body(world, assigned_to=str(world.consultant.pk)), format="json").status_code == 400


def test_create_rollback_on_invalid_reasons(world):
    count = PropertyFile.objects.count()
    response = client_for(world.consultant).post(BASE, body(world, valuable_reasons=["تکراری", "تکراری"]), format="json")
    assert response.status_code == 400
    assert PropertyFile.objects.count() == count


def test_list_pagination(world):
    for _ in range(50):
        PropertyFile.objects.create(workspace=world.workspace, assigned_to=world.consultant, city=world.city, region=world.region, area=100, bedrooms=0, total_price=1000, transaction_type="sale")
    client = client_for(world.consultant)
    first = client.get(BASE).data
    second = client.get(BASE, {"page": 2}).data
    assert first["count"] == 51
    assert len(first["results"]) == 50 and len(second["results"]) == 1
    assert not {row["id"] for row in first["results"]} & {row["id"] for row in second["results"]}


@pytest.mark.parametrize("floor", [-2, -1, 0, 30, 43, 65535])
def test_floor_and_exact_age(world, floor):
    client = client_for(world.consultant)
    data = body(world, unit_floor=floor, bedrooms=7, building_age=35, units_per_floor=24)
    result = client.post(BASE, data, format="json")
    assert result.status_code == 201, result.data
    path = BASE + result.data["id"] + "/"
    detail = client.get(path).data
    for field in ("unit_floor", "bedrooms", "building_age", "units_per_floor"):
        assert detail[field] == data[field]
    assert "never_occupied" not in detail
    assert client.patch(path, {"never_occupied": True}, format="json").status_code == 400
    for age in (-1, 0, None, 65535):
        assert client.patch(path, {"building_age": age}, format="json").data["building_age"] == age


@pytest.mark.parametrize("name", ["parking", "storage", "elevator", "balcony"])
def test_optional_quantity_follows_presence(world, name):
    client = client_for(world.consultant)
    count = name + "_count"
    for presence, quantity in [(None, 2), (False, 1), (True, 0), (True, -1), (True, "1.5"), (True, 4), (False, "over_3")]:
        result = client.post(BASE, body(world, **{name: presence, count: quantity}), format="json")
        assert result.status_code == 400 and count in result.data
    result = client.post(BASE, body(world, **{name: True, count: 3}), format="json")
    assert result.status_code == 201, result.data
    path = BASE + result.data["id"] + "/"
    assert client.get(path).data[count] == 3
    assert client.patch(path, {count: "over_3"}, format="json").data[count] == "over_3"
    assert client.get(path).data[count] == "over_3"
    PropertyFile.objects.filter(pk=result.data["id"]).update(**{count: 7})
    assert client.patch(path, {"description": "test"}, format="json").data[count] == 7
    assert client.patch(path, {name: False, count: 3}, format="json").status_code == 400
    for state in (False, None):
        assert client.patch(path, {name: state}, format="json").data[count] is None
        assert client.patch(path, {count: 1}, format="json").status_code == 400
        assert client.patch(path, {name: True}, format="json").data[count] is None
        assert client.patch(path, {count: 1}, format="json").data[count] == 1


@pytest.mark.parametrize("area", ["19.99", "20000.01", "20.001"])
def test_area_protected_on_create_and_patch(world, area):
    client = client_for(world.consultant)
    assert client.post(BASE, body(world, area=area), format="json").status_code == 400
    assert client.patch(url(world.own), {"area": area}, format="json").status_code == 400


def test_historical_area_preserved_on_unrelated_patch(world):
    PropertyFile.objects.filter(pk=world.own.pk).update(area=15)
    client = client_for(world.consultant)
    path = url(world.own)
    result = client.patch(path, {"description": "test"}, format="json")
    assert result.data["area"] == "15.00" and "never_occupied" not in result.data
    assert client.patch(path, {"area": 15}, format="json").status_code == 400
    for value in ("20.00", "20.01", "20000.00"):
        assert client.patch(path, {"area": value}, format="json").data["area"] == value


def test_special_categories_and_ordered_reasons(world):
    client = client_for(world.consultant)
    reasons = ["نور", "آرامش", "دسترسی"]
    result = client.post(BASE, body(world, building_age=-1, parking=True, parking_count="over_3",
                                   valuable_reasons=reasons), format="json")
    assert result.status_code == 201, result.data
    path = BASE + result.data["id"] + "/"
    detail = client.get(path).data
    assert detail["building_age"] == -1 and detail["parking_count"] == "over_3"
    assert detail["valuable_reasons"] == reasons
    assert client.patch(path, {"valuable_reasons": reasons[::-1]}, format="json").data["valuable_reasons"] == reasons[::-1]


def test_floor_pair_create_patch_and_historical_exception(world):
    client = client_for(world.consultant)
    result = client.post(BASE, body(world, total_floors=3, unit_floor=4), format="json")
    assert result.status_code == 400 and "unit_floor" in result.data
    path = url(world.own)
    for floor in (-2, -1, 0, None, 3):
        assert client.patch(path, {"total_floors": 3, "unit_floor": floor}, format="json").status_code == 200
    for update in ({"total_floors": 2}, {"unit_floor": 4}):
        assert client.patch(path, update, format="json").status_code == 400
    assert client.patch(path, {"total_floors": None}, format="json").status_code == 200
    PropertyFile.objects.filter(pk=world.own.pk).update(unit_floor=6, total_floors=3)
    assert client.patch(path, {"description": "test"}, format="json").data["unit_floor"] == 6
    assert client.patch(path, {"total_floors": 4}, format="json").status_code == 400
    assert client.patch(path, {"total_floors": 6}, format="json").status_code == 200


@pytest.mark.parametrize("floors", [None, 1, 50, 0, 51])
def test_total_floors_on_create_and_patch(world, floors):
    client = client_for(world.consultant)
    created = client.post(BASE, body(world, total_floors=floors), format="json")
    patched = client.patch(url(world.own), {"total_floors": floors}, format="json")
    if floors in (0, 51):
        for result in (created, patched):
            assert result.status_code == 400
            assert "total_floors" in result.data
    else:
        assert created.status_code == 201 and patched.status_code == 200
        assert created.data["total_floors"] == patched.data["total_floors"] == floors


@pytest.mark.parametrize("legacy", [0, 51])
def test_legacy_floors_are_readable_but_cannot_be_resubmitted(world, legacy):
    PropertyFile.objects.filter(pk=world.own.pk).update(total_floors=legacy)
    client = client_for(world.consultant)
    path = url(world.own)
    assert client.patch(path, {"description": "test"}, format="json").data["total_floors"] == legacy
    assert client.patch(path, {"total_floors": legacy}, format="json").status_code == 400
    with pytest.raises(ValidationError):
        save_file(actor=world.consultant, file_id=world.own.pk, data={"total_floors": legacy})
    assert client.patch(path, {"total_floors": 50}, format="json").status_code == 200


def test_detail_wire_categories_and_historical_values(world):
    client = client_for(world.consultant)
    path = url(world.own)
    PropertyFile.objects.filter(pk=world.own.pk).update(storage=True, storage_count=7)
    historical = client.get(path).json()
    assert historical["storage_count"] == 7 and historical["parking_count"] is None
    assert historical["building_age"] is None and historical["valuable_reasons"] == ["قیمت مناسب"]
    created = client.post(BASE, body(world, building_age=-1, parking=True, parking_count="over_3"), format="json")
    assert created.status_code == 201
    detail = client.get(BASE + created.data["id"] + "/").json()
    assert detail["building_age"] == -1 and detail["parking_count"] == "over_3"
    assert detail["storage_count"] is None and detail["valuable_reasons"] == []
