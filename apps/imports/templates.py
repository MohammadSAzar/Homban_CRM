"""Header-only UTF-8 BOM templates and a tenant-independent canonical field guide."""
import csv
import io
from rest_framework import serializers
from django.utils.translation import gettext_lazy as _
from .mapping import FIELDS, SERIALIZERS
from .suggestions import ALIASES, ALIAS_VERSION
from .values import FINANCIAL, PHONES

TEMPLATE_FIELDS = {
    "property_file": ("transaction_type", "city", "region", "area", "bedrooms", "address", "building_age",
        "total_price", "deposit_amount", "monthly_rent", "parking", "storage", "elevator", "balcony", "owner_name", "owner_phone"),
    "customer": ("customer_type", "name", "mobile", "min_area", "max_area", "bedrooms", "budget",
        "deposit_budget", "monthly_rent_budget", "all_regions", "preferred_regions"),
}
CONDITIONAL = {"total_price": "transaction_type=sale", "deposit_amount": "transaction_type=rent",
    "monthly_rent": "transaction_type=rent", "budget": "customer_type=buyer", "deposit_budget": "customer_type=tenant",
    "monthly_rent_budget": "customer_type=tenant", "preferred_regions": "all_regions=false"}


def template_header(entity, field):
    return ALIASES[entity][field][0]


def template_bytes(entity):
    stream = io.StringIO(newline="")
    headers = [template_header(entity, field) for field in TEMPLATE_FIELDS[entity]]
    if any(field not in FIELDS[entity] for field in TEMPLATE_FIELDS[entity]) or any(header.lstrip().startswith(("=", "+", "-", "@")) for header in headers):
        raise ValueError("Unsafe template definition")
    csv.writer(stream).writerow(headers)
    data = stream.getvalue().encode("utf-8-sig")
    if len(data) > 16384:
        raise ValueError("Template size exceeds bound")
    return data


def field_guide(entity):
    fields = SERIALIZERS[entity]().fields
    result = []
    for name in sorted(FIELDS[entity]):
        field = fields[name]
        kind = "boolean" if isinstance(field, serializers.BooleanField) else "decimal" if isinstance(field, serializers.DecimalField) else "integer" if isinstance(field, serializers.IntegerField) else "text"
        note = str(_("مقدار صریح وارد کنید؛ نگاشت و تأیید خودکار نیست."))
        if name in ("city", "region", "preferred_regions"):
            kind = "workspace_uuid_list" if name == "preferred_regions" else "workspace_uuid"
            note = str(_("شناسه UUID فعال همین مجموعه لازم است؛ نام مکانی قابل حدس نیست. فهرست را با ; جدا کنید."))
        elif name in ("area", "min_area", "max_area"):
            note = str(_("مساحت را فقط به صورت عدد بر حسب متر مربع وارد کنید؛ نام واحد یا ضریب قابل تفسیر نیست."))
        elif name == "all_regions":
            note = str(_("برای همه مناطق فعال بله را انتخاب و فهرست مناطق را خالی بگذارید؛ در غیر این صورت شناسه مناطق لازم است."))
        elif name in PHONES:
            kind = "phone_text"
            note = str(_("شماره را به صورت متن نگه دارید؛ صفر ابتدایی حذف نشود. کد کشور افزوده یا تبدیل نمی‌شود."))
        elif name in FINANCIAL:
            note = str(_("واحد فیلد تومان است؛ فقط رقم وارد کنید. تبدیل ریال، میلیون یا میلیارد انجام نمی‌شود."))
        result.append({"id": name, "label": str(field.label), "type": kind, "required": field.required,
            "required_when": CONDITIONAL.get(name), "choices": [{"value": key, "label": str(label)} for key, label in getattr(field, "choices", {}).items()],
            "max_digits": getattr(field, "max_digits", None), "decimal_places": getattr(field, "decimal_places", None),
            "min_value": str(field.min_value) if getattr(field, "min_value", None) is not None else None,
            "max_value": str(field.max_value) if getattr(field, "max_value", None) is not None else None,
            "max_length": getattr(field, "max_length", None), "note": note})
    return {"entity_type": entity, "alias_version": ALIAS_VERSION, "template_format": "csv_utf8_bom",
        "template_columns": [{"header": template_header(entity, name), "field": name} for name in TEMPLATE_FIELDS[entity]],
        "fields": result, "canonical_validation": "deferred_to_staging_review"}
