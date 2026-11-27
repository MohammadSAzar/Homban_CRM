"""Explicit column-ID mapping; finite canonical-compatible vocabulary, no assignments."""
from uuid import UUID
from decimal import InvalidOperation
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _
from apps.properties.serializers import PropertyFileWriteSerializer
from apps.customers.serializers import CustomerWriteSerializer
from apps.locations.models import City, Region
from .values import ValueIssue, numeric_value, boolean_value, phone_value, PHONES
from .parsing import issue
from . import limits as L

FIELDS = {
    "property_file": frozenset({"transaction_type", "city", "region", "address", "owner_name", "owner_phone",
        "visit_contact_phone", "area", "bedrooms", "total_floors", "units_per_floor", "unit_floor", "building_age",
        "parking", "storage", "elevator", "balcony", "total_price", "deposit_amount", "monthly_rent", "description", "is_valuable"}),
    "customer": frozenset({"customer_type", "name", "mobile", "description", "is_valuable", "min_area", "max_area",
        "min_building_age", "max_building_age", "bedrooms", "budget", "budget_status", "deposit_budget", "monthly_rent_budget", "all_regions", "preferred_regions"}),
}
SERIALIZERS = {"property_file": PropertyFileWriteSerializer, "customer": CustomerWriteSerializer}


def validate_mapping(batch, mapping):
    if not isinstance(mapping, dict) or not mapping or len(mapping) > len(batch.headers):
        raise ValidationError({"mapping": _("نگاشت صریح ستون‌ها لازم است.")})
    columns = {item["id"] for item in batch.headers}
    if any(key not in columns for key in mapping):
        raise ValidationError({"mapping": issue("mapping", "unknown_source_column")})
    if any(not isinstance(value, str) or value not in FIELDS[batch.entity_type] for value in mapping.values()):
        raise ValidationError({"mapping": issue("mapping", "unknown_or_protected_destination")})
    if len(set(mapping.values())) != len(mapping):
        raise ValidationError({"mapping": issue("mapping", "duplicate_destination")})
    return dict(mapping)


def parse_value(value, field, name):
    value = value.strip()
    if not value:
        return None, False  # Missing, not false/zero/null.
    if isinstance(field, serializers.BooleanField):
        return boolean_value(value), True
    if isinstance(field, (serializers.DecimalField, serializers.IntegerField)):
        return numeric_value(value, field, name), True
    if name in PHONES:
        return phone_value(value, field), True
    if name in ("city", "region"):
        return str(UUID(value)), True
    if name == "preferred_regions":
        return [str(UUID(item.strip())) for item in value.split(";") if item.strip()], True
    return value, True


def geography(workspace_id, rows, mapping):
    """Fetch only explicitly referenced identifiers, in two bounded tenant queries."""
    cities = set(); regions = set()
    for row in rows:
        for column, destination in mapping.items():
            if destination not in ("city", "region", "preferred_regions"):
                continue
            for token in row.source_data.get(column, "").split(";"):
                try:
                    value = UUID(token.strip())
                except ValueError:
                    continue
                (cities if destination == "city" else regions).add(value)
                if len(cities) + len(regions) > L.MAX_REFERENCE_IDS:
                    raise ValidationError({"mapping": _("تعداد ارجاعات مکانی بیش از حد مجاز است.")})
    return (set(str(pk) for pk in City.objects.filter(pk__in=cities, workspace_id=workspace_id, is_active=True).values_list("pk", flat=True)),
            {str(pk): str(city) for pk, city in Region.objects.filter(pk__in=regions, workspace_id=workspace_id,
                 city__workspace_id=workspace_id, is_active=True, city__is_active=True).values_list("pk", "city_id")})


def preview_row(row, batch, mapping, geo):
    if row.parsing_issues:
        return {}, list(row.parsing_issues), [], "skipped"
    serializer_class = SERIALIZERS[batch.entity_type]
    fields = serializer_class().fields
    data = {}; errors = []
    for column, destination in mapping.items():
        try:
            value, present = parse_value(row.source_data.get(column, ""), fields[destination], destination)
            if present:
                data[destination] = value
        except ValueIssue as error:
            errors.append(issue(destination, error.code))
        except (ValueError, InvalidOperation, OverflowError):
            errors.append(issue(destination, "invalid_value"))
    cities, regions = geo
    for field in ("city", "region"):
        if field in data and data[field] not in (cities if field == "city" else regions):
            errors.append(issue(field, "invalid_local_reference"))
            del data[field]
    if "region" in data and "city" in data and regions[data["region"]] != data["city"]:
        errors.append(issue("region", "city_mismatch")); del data["region"]
    if "preferred_regions" in data and any(pk not in regions for pk in data["preferred_regions"]):
        errors.append(issue("preferred_regions", "invalid_local_reference")); del data["preferred_regions"]
    # Serializer shape/field validation only: no expensive canonical model queries or side effects.
    serializer = serializer_class(data=data)
    serializer.is_valid()
    canonical = []
    for field in sorted(serializer.errors):
        if field == "assigned_to":
            continue
        details = serializer.errors[field]
        codes = {getattr(detail, "code", "") for detail in details} if isinstance(details, list) else set()
        code = "required" if "required" in codes else "numeric_out_of_range" if codes & {"min_value", "max_value", "max_digits", "max_decimal_places", "max_whole_digits"} else "canonical_input_invalid"
        canonical.append(issue(field, code))
    if batch.entity_type == "property_file":
        required = {"sale": ["total_price"], "rent": ["deposit_amount", "monthly_rent"]}.get(data.get("transaction_type"), [])
    else:
        required = {"buyer": ["budget"], "tenant": ["deposit_budget", "monthly_rent_budget"]}.get(data.get("customer_type"), [])
        if bool(data.get("all_regions")) == bool(data.get("preferred_regions")):
            canonical.append(issue("preferred_regions", "canonical_geography_required"))
    for field in required:
        if field not in data:
            canonical.append(issue(field, "required"))
    # These issues are advisory preparation, never a substitute for DS2 canonical validation.
    return data, errors, canonical, "eligible"
