import pytest
from apps.imports.suggestions import ALIASES, normalize_header, suggest_headers
from apps.imports.mapping import FIELDS


def suggest(entity, *labels):
    return suggest_headers(entity, [{"id": f"c{i+1}", "label": label} for i, label in enumerate(labels)])


@pytest.mark.parametrize("entity", ["property_file", "customer"])
def test_every_alias_is_allowlisted_and_deterministic(entity):
    for field, aliases in ALIASES[entity].items():
        assert field in FIELDS[entity]
        for alias in aliases:
            result = suggest(entity, alias)
            assert result == suggest(entity, alias) and result["version"] == 1
            item = result["suggestions"][0]
            assert item["proposed_field"] == field and item["confidence"] == "exact_alias"


@pytest.mark.parametrize("label,field", [("  زیر\u200cبنا  ", "area"), ("پاركينگ", "parking"),
    ("قیمت-کل", "total_price"), ("قیمت\u00a0کل", "total_price"), ("owner_phone", "owner_phone")])
def test_normalized_aliases(label, field):
    result = suggest("property_file", label)["suggestions"][0]
    assert result["proposed_field"] == field
    assert result["confidence"] in ("exact_alias", "normalized_alias")


def test_conflicting_columns_do_not_choose_a_winner():
    rows = suggest("property_file", "متراژ", "مساحت", "AREA")["suggestions"]
    assert all(row["proposed_field"] is None and row["confidence"] == "ambiguous" for row in rows)
    assert all(row["reason"] == "destination_conflict" and row["conflicting_columns"] == ["c1", "c2", "c3"] for row in rows)


@pytest.mark.parametrize("header", ["قیمت", "شماره تماس", "منطقه"])
def test_property_ambiguity(header):
    result = suggest("property_file", header)["suggestions"][0]
    assert result["confidence"] == "ambiguous" and result["proposed_field"] is None


@pytest.mark.parametrize("header", ["assigned_to", "workspace_id", "created_by", "status", "duplicate_resolution", "canonical_id", "09121234567", "=IMPORT()"])
def test_unknown_protected_and_sensitive_headers_not_echoed(header):
    result = suggest("customer", header)
    assert result["suggestions"][0]["confidence"] == "none"
    assert header not in str(result)


def test_entity_specific_contact_and_geography_semantics():
    rows = suggest("customer", "شماره تماس", "مناطق مورد نظر")["suggestions"]
    assert rows[0]["proposed_field"] == "mobile"
    assert rows[1]["proposed_field"] == "preferred_regions"
    assert rows[1]["reason"] == "explicit_geography_uuid_required"
    assert normalize_header("  عربي_كی ") == "عربی کی"
