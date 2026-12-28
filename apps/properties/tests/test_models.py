from decimal import Decimal
import uuid

import pytest
from django.core.exceptions import ValidationError
from django.db import DataError, IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from apps.accounts.models import User
from apps.locations.models import City, Region
from apps.organizations.models import Workspace
from apps.properties.models import PropertyFile, PropertyFileImage, PropertyFileValuableReason
from apps.properties.services import create_property_file


pytestmark = pytest.mark.django_db


def make_file(*, aggregate=False, **fields):
    defaults = dict(area=Decimal("100"), bedrooms=0)
    if fields.get("transaction_type") == "rent":
        defaults.update(total_price=None, deposit_amount=0, monthly_rent=0)
    else:
        defaults["total_price"] = Decimal("10000000000")
    data = {**defaults, **fields}
    return create_property_file(**data) if aggregate else PropertyFile.objects.create(**data)


@pytest.fixture
def context():
    workspace = Workspace.objects.create(name="تهران", slug="property-test", customer_type="consultant")
    user = User.objects.create_user(username="ali", workspace=workspace, role="consultant")
    city = City.objects.create(workspace=workspace, name="تهران")
    region = Region.objects.create(workspace=workspace, city=city, name="ونک")
    return dict(workspace=workspace, assigned_to=user, city=city, region=region, transaction_type="sale")


@pytest.fixture
def foreign():
    workspace = Workspace.objects.create(name="دیگر", slug="property-other", customer_type="consultant")
    user = User.objects.create_user(username="ali", workspace=workspace, role="consultant")
    city = City.objects.create(workspace=workspace, name="تهران")
    region = Region.objects.create(workspace=workspace, city=city, name="ونک")
    return dict(workspace=workspace, assigned_to=user, city=city, region=region)


@pytest.mark.parametrize("kind,amounts", [
    ("sale", {"total_price": Decimal("12500000025.00")}),
    ("rent", {"deposit_amount": Decimal("500000000.00"), "monthly_rent": Decimal("15000000.50")}),
])
def test_valid_file_round_trip(context, kind, amounts):
    context["transaction_type"] = kind
    item = make_file(aggregate=True, **context, **amounts, area=Decimal("100.00"),
        bedrooms=2, total_floors=5, units_per_floor=2, unit_floor=0, building_age=0,
        owner_name="مالک", owner_phone="09121111111", visit_contact_phone="09122222222",
        address="نشانی ملک", description="توضیحات مستقل فایل")
    item.refresh_from_db()
    assert item.assigned_to_id == context["assigned_to"].pk
    assert item.city_id == context["city"].pk
    assert item.region_id == context["region"].pk
    assert item.owner_phone != item.visit_contact_phone
    assert item.owner_phone == "09121111111"
    assert item.visit_contact_phone == "09122222222"
    assert item.description == "توضیحات مستقل فایل"
    assert item.address == "نشانی ملک"
    assert item.source == "manual"
    assert item.area == Decimal("100.00")
    for field, value in amounts.items():
        assert getattr(item, field) == value
        assert isinstance(getattr(item, field), Decimal)
    assert timezone.is_aware(item.created_at)
    assert timezone.is_aware(item.updated_at)


@pytest.mark.parametrize("mode", [None, "custom", "divar"])
def test_region_required_in_every_mode(context, mode):
    workspace = context["workspace"]
    workspace.region_mode = mode
    workspace.save()
    context["region"] = None
    with pytest.raises(ValidationError):
        make_file(**context)


@pytest.mark.parametrize("field", ["assigned_to", "city", "region"])
def test_foreign_relationship_rejected(context, foreign, field):
    context[field] = foreign[field]
    with pytest.raises(ValidationError) as error:
        make_file(**context)
    assert field in error.value.message_dict
    assert not PropertyFile.objects.exists()


def test_city_region_mismatch(context):
    context["city"] = City.objects.create(workspace=context["workspace"], name="ری")
    with pytest.raises(ValidationError, match="منطقه"):
        make_file(**context)


@pytest.mark.parametrize("role", ["agency_manager", "range_manager", "secretary", "admin"])
def test_consultant_required(context, role):
    user = context["assigned_to"]
    user.role = role
    user.save()
    with pytest.raises(ValidationError, match="مشاور"):
        make_file(**context)


def test_workspace_less_assignee_rejected(context):
    user = context["assigned_to"]
    user.workspace = None
    user.save()
    with pytest.raises(ValidationError):
        make_file(**context)


@pytest.mark.parametrize("field", ["assigned_to", "city", "region"])
def test_missing_relationship_raises_validation_not_does_not_exist(context, field):
    context.pop(field)
    context[f"{field}_id"] = uuid.uuid4()
    with pytest.raises(ValidationError):
        make_file(**context)


@pytest.mark.parametrize("kind,field", [("sale", "deposit_amount"), ("sale", "monthly_rent"), ("rent", "total_price")])
@pytest.mark.parametrize("amount", [Decimal("0"), Decimal("1.50")])
def test_incompatible_financial_fields(context, kind, field, amount):
    context["transaction_type"] = kind
    with pytest.raises(ValidationError) as error:
        make_file(**context, **{field: amount})
    assert field in error.value.message_dict


NUMERIC_FIELDS = ["area", "bedrooms", "total_floors", "units_per_floor", "unit_floor", "building_age", "price_per_square_meter", "total_price", "deposit_amount", "monthly_rent"]


@pytest.mark.parametrize("field", [field for field in NUMERIC_FIELDS if field != "price_per_square_meter"])
def test_negative_values_rejected(context, field):
    if field in ("deposit_amount", "monthly_rent"):
        context["transaction_type"] = "rent"
    with pytest.raises(ValidationError) as error:
        make_file(**context, **{field: {"unit_floor": -3, "building_age": -2}.get(field, -1)})
    assert field in error.value.message_dict


@pytest.mark.parametrize("field", NUMERIC_FIELDS)
def test_database_rejects_negative_even_when_validation_bypassed(context, field):
    if field in ("deposit_amount", "monthly_rent"):
        context["transaction_type"] = "rent"
    item = make_file(**context)
    # MySQL unsigned integer columns reject negatives before CHECK evaluation.
    with pytest.raises((IntegrityError, DataError)), transaction.atomic():
        PropertyFile.objects.filter(pk=item.pk).update(**{field: {"unit_floor": -3, "building_age": -2}.get(field, -1)})


@pytest.mark.parametrize("changes", [
    {"deposit_amount": 0}, {"monthly_rent": 0}, {"transaction_type": "invalid"},
    {"transaction_type": "rent", "total_price": 1},
    {"transaction_type": "rent", "price_per_square_meter": 1},
    {"status": "invalid"}, {"code": ""},
])
def test_database_choices_and_financial_constraints(context, changes):
    item = make_file(**context)
    with pytest.raises(IntegrityError), transaction.atomic():
        PropertyFile.objects.filter(pk=item.pk).update(**changes)


@pytest.mark.parametrize("value", [True, False, None])
def test_facilities_preserve_unknown_and_false(context, value):
    fields = dict.fromkeys(["parking", "storage", "elevator", "balcony"], value)
    item = make_file(**context, **fields)
    item.refresh_from_db()
    assert all(getattr(item, field) is value for field in fields)


@pytest.mark.parametrize("status", PropertyFile.Status.values)
def test_status_persists_without_deletion(context, status):
    item = make_file(aggregate=True, **context, image_references=["media/reference"], valuable_reasons=["قیمت مناسب"])
    item.status = status
    item.save()
    item.refresh_from_db()
    assert item.status == status
    assert item.images.count() == 1
    assert item.valuable_reasons.count() == 1
    assert context["assigned_to"].is_active


def test_multiple_reasons_and_ordered_images(context):
    item = make_file(aggregate=True, **context, is_valuable=True,
        valuable_reasons=["قیمت مناسب", "موقعیت مناسب"],
        image_references=["https://example.com/front.jpg", "media/interior.jpg"])
    assert set(item.valuable_reasons.values_list("reason", flat=True)) == {"قیمت مناسب", "موقعیت مناسب"}
    assert list(item.images.values_list("reference", flat=True)) == ["https://example.com/front.jpg", "media/interior.jpg"]
    assert list(item.images.values_list("sort_order", flat=True)) == [0, 1]
    image = item.images.first()
    image.sort_order = 3
    image.save()
    assert item.images.last().pk == image.pk
    assert timezone.is_aware(image.created_at)
    with pytest.raises(ValidationError):
        PropertyFileValuableReason.objects.create(property_file=item, reason="قیمت مناسب")
    with pytest.raises(IntegrityError), transaction.atomic():
        PropertyFileValuableReason.objects.bulk_create([PropertyFileValuableReason(property_file=item, reason="قیمت مناسب")])


def test_valuable_without_reasons_is_supported(context):
    item = make_file(**context, is_valuable=True)
    assert item.valuable_reasons.count() == 0


@pytest.mark.parametrize("kwargs", [
    {"valuable_reasons": ["قیمت مناسب", "قیمت مناسب"]},
    {"image_references": ["valid-reference", ""]},
])
def test_aggregate_creation_rollback(context, kwargs):
    with pytest.raises(ValidationError):
        make_file(aggregate=True, **context, **kwargs)
    assert not PropertyFile.objects.exists()
    assert not PropertyFileImage.objects.exists()
    assert not PropertyFileValuableReason.objects.exists()


def test_image_order_validation_and_database(context):
    item = make_file(**context)
    with pytest.raises(ValidationError):
        PropertyFileImage.objects.create(property_file=item, reference="media/image", sort_order=-1)
    image = PropertyFileImage.objects.create(property_file=item, reference="media/image")
    with pytest.raises((IntegrityError, DataError)), transaction.atomic():
        PropertyFileImage.objects.filter(pk=image.pk).update(sort_order=-1)


def test_referenced_region_cannot_move_to_another_city(context):
    item = make_file(**context)
    region = context["region"]
    region.city = City.objects.create(workspace=context["workspace"], name="ری")
    with pytest.raises(ValidationError):
        region.save()
    region.refresh_from_db()
    assert region.city_id == item.city_id


def test_codes_are_unique_stable_server_derived(context):
    first = make_file(**context)
    second = make_file(**context)
    assert first.code != second.code
    assert first.code == f"PF-{first.pk.hex.upper()}"
    code = first.code
    first.description = "ویرایش"
    first.save()
    first.refresh_from_db()
    assert first.code == code == str(first)
    assert PropertyFile.objects.get(code=code).pk == first.pk
    first.code = second.code
    with pytest.raises(ValidationError):
        first.save()
    with pytest.raises(IntegrityError), transaction.atomic():
        PropertyFile.objects.filter(pk=first.pk).update(code=second.code)
    with pytest.raises(ValidationError):
        make_file(**context, code="client-code")


def test_workspace_cannot_be_changed(context, foreign):
    item = make_file(**context)
    for name, value in foreign.items():
        setattr(item, name, value)
    with pytest.raises(ValidationError) as error:
        item.save()
    assert "workspace" in error.value.message_dict
    item.refresh_from_db()
    assert item.workspace == context["workspace"]


@pytest.mark.parametrize("field", ["workspace", "assigned_to", "city", "region"])
def test_related_business_records_are_protected(context, field):
    item = make_file(aggregate=True, **context, image_references=["image"], valuable_reasons=["موقعیت"])
    with pytest.raises(ProtectedError):
        context[field].delete()
    assert PropertyFile.objects.filter(pk=item.pk).exists()
    assert item.images.exists()
    assert item.valuable_reasons.exists()


def test_transaction_change_requires_clearing_previous_amounts(context):
    item = make_file(**context, total_price=100)
    item.transaction_type = "rent"
    with pytest.raises(ValidationError):
        item.save()
    item.total_price = None
    item.deposit_amount = 80
    item.monthly_rent = 0
    item.save()
    item.refresh_from_db()
    assert item.deposit_amount == 80
    assert item.monthly_rent == 0
    assert item.total_price is None


@pytest.mark.parametrize("field", ["region", "region_id", "city", "city_id"])
def test_partial_location_save_validates_the_stored_city(context, field):
    item = make_file(**context)
    city = City.objects.create(workspace=context["workspace"], name="ری")
    region = Region.objects.create(workspace=context["workspace"], city=city, name="مرکز")
    item.city, item.region = city, region
    # The in-memory pair is valid, but only one relationship would be written.
    with pytest.raises(ValidationError):
        item.save(update_fields=[field])
    item.refresh_from_db()
    assert item.city_id == context["city"].pk
    assert item.region_id == context["region"].pk
    item.city, item.region = city, region
    item.save(update_fields=["city", "region"])
    item.refresh_from_db()
    assert item.city_id == city.pk
    assert item.region_id == region.pk


def test_new_counts_require_a_category_but_historical_counts_survive(context):
    with pytest.raises(ValidationError):
        make_file(**context, parking=True, parking_count=4)
    item = make_file(**context, parking=True)
    PropertyFile.objects.filter(pk=item.pk).update(parking_count=8)
    item.refresh_from_db()
    item.description = "test"
    item.save()
    item.refresh_from_db()
    assert item.parking_count == 8


def test_partial_status_save_clears_count_and_preserves_legacy_area(context):
    item = make_file(**context, parking=True, parking_count=2)
    PropertyFile.objects.filter(pk=item.pk).update(area=10)
    item.refresh_from_db()
    item.parking = None
    item.save(update_fields=["parking"])
    item.refresh_from_db()
    assert item.parking_count is None and item.area == 10
    with pytest.raises(ValidationError):
        item.save(update_fields=["area"])
    with pytest.raises(IntegrityError), transaction.atomic():
        PropertyFile.objects.filter(pk=item.pk).update(parking_count=1)


@pytest.mark.parametrize("floors", [0, 51])
def test_floor_range_and_explicit_partial_save(context, floors):
    with pytest.raises(ValidationError) as error:
        make_file(**context, total_floors=floors)
    assert "total_floors" in error.value.message_dict
    item = make_file(**context, total_floors=1)
    item.total_floors = floors
    with pytest.raises(ValidationError):
        item.save()
    PropertyFile.objects.filter(pk=item.pk).update(total_floors=floors)
    item.refresh_from_db()
    item.description = "test"
    item.save(update_fields=["description"])
    with pytest.raises(ValidationError):
        item.save(update_fields=["total_floors"])
