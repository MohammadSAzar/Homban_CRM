"""Versioned, non-authoritative aliases; never inspect cell values."""
import re
import unicodedata
from collections import Counter
from apps.staging.normalization.text import LETTERS
from .mapping import FIELDS

ALIAS_VERSION = 1
ALIASES = {
    "property_file": {
        "area": ("متراژ", "مساحت", "زیربنا", "زیر بنا"),
        "address": ("آدرس", "نشانی"), "bedrooms": ("تعداد خواب", "خواب"),
        "building_age": ("سن بنا",), "total_price": ("قیمت کل",),
        "deposit_amount": ("ودیعه", "رهن"), "monthly_rent": ("اجاره ماهانه",),
        "elevator": ("آسانسور",), "parking": ("پارکینگ",), "storage": ("انباری",),
        "balcony": ("بالکن",), "owner_name": ("نام مالک",), "owner_phone": ("شماره مالک",),
        "visit_contact_phone": ("شماره هماهنگی بازدید",), "transaction_type": ("نوع معامله",),
        "city": ("شناسه شهر",), "region": ("شناسه منطقه",),
    },
    "customer": {
        "name": ("نام مشتری", "نام متقاضی"), "mobile": ("موبایل", "شماره تماس"),
        "budget": ("بودجه خرید",), "min_area": ("حداقل متراژ",), "max_area": ("حداکثر متراژ",),
        "preferred_regions": ("مناطق مورد نظر", "شناسه مناطق مورد نظر"),
        "all_regions": ("همه مناطق",), "customer_type": ("نوع مشتری",),
        "bedrooms": ("تعداد خواب",), "deposit_budget": ("بودجه ودیعه",),
        "monthly_rent_budget": ("بودجه اجاره ماهانه",),
    },
}
AMBIGUOUS = {"property_file": ("قیمت", "شماره تماس", "منطقه"),
             "customer": ("قیمت", "منطقه", "بودجه")}


def normalize_header(value):
    value = unicodedata.normalize("NFC", value).translate(LETTERS).casefold()
    return " ".join(re.sub(r"[\u200c_:\-]+", " ", value).split())


def suggest_headers(entity_type, headers):
    aliases = ALIASES[entity_type]
    if set(aliases) - FIELDS[entity_type]:
        raise ValueError("Alias destination outside import allowlist")
    exact = {}
    for field in sorted(FIELDS[entity_type]):
        for alias in (field,) + aliases.get(field, ()):
            exact.setdefault(alias, set()).add(field)
    normalized = {}
    for alias, targets in exact.items():
        normalized.setdefault(normalize_header(alias), set()).update(targets)
    ambiguous = {normalize_header(value) for value in AMBIGUOUS[entity_type]}
    results = []
    for header in headers:
        label = header["label"]
        key = normalize_header(label)
        targets = normalized.get(key, set())
        blocked = key in ambiguous or len(targets) > 1
        field = next(iter(targets)) if len(targets) == 1 and not blocked else None
        confidence = "ambiguous" if blocked else "none" if not field else "exact_alias" if label in exact else "normalized_alias"
        results.append({"column_id": header["id"], "proposed_field": field, "confidence": confidence,
            "reason": "header_ambiguous" if blocked else "no_alias" if not field else
                "explicit_geography_uuid_required" if field in ("city", "region", "preferred_regions") else "known_alias",
            "conflicting_columns": []})
    counts = Counter(item["proposed_field"] for item in results if item["proposed_field"])
    for field, count in counts.items():
        if count > 1:
            conflicts = [item for item in results if item["proposed_field"] == field]
            ids = [item["column_id"] for item in conflicts]
            for item in conflicts:
                item.update(proposed_field=None, confidence="ambiguous", reason="destination_conflict", conflicting_columns=ids)
    return {"version": ALIAS_VERSION, "suggestions": results}
