import pytest
from apps.imports.mapping import parse_value, SERIALIZERS
from apps.imports.values import ValueIssue
from apps.imports.parsing import issue, parse_upload
from .helpers import csv_upload


def parse(value, name="total_price", entity="property_file"):
    return parse_value(value, SERIALIZERS[entity]().fields[name], name)


@pytest.mark.parametrize("value,expected", [("۱۲۳٬۴۵۶٫۷۸", "123456.78"), ("١٢٣,456.70", "123456.70"),
    (" 1\u00a0234\u00a0567.00 ", "1234567.00"), ("1\u202f234", "1234"), ("123456789012345678.12", "123456789012345678.12"),
    ("0", "0"), ("۰۰۰.۰۰", "0.00"), ("+1,000", "1000")])
def test_exact_decimal_without_float(value, expected):
    assert parse(value) == (expected, True)


@pytest.mark.parametrize("value", ["1,23", "12,34,567", "1,234٬567", "1.234,56", "1  234", "0,123", "1٫2.3", "NaN", "Infinity", "1e3", "1/2", "10 متر"])
def test_ambiguous_numbers_rejected(value):
    with pytest.raises(ValueIssue) as error:
        parse(value)
    assert error.value.code == "invalid_number"


@pytest.mark.parametrize("value", ["۵ میلیارد", "۳۰۰ میلیون", "100 تومان", "100 ریال", "1 million"])
def test_no_implicit_unit_scaling(value):
    with pytest.raises(ValueIssue) as error:
        parse(value)
    assert error.value.code == "ambiguous_monetary_unit"
    assert value not in str(error.value)


@pytest.mark.parametrize("value", ["1.001", "1234567890123456789", "9" * 81])
def test_precision_and_size_no_rounding(value):
    with pytest.raises(ValueIssue) as error:
        parse(value)
    assert error.value.code == "numeric_out_of_range"


@pytest.mark.parametrize("value,expected", [("yes", True), ("NO", False), ("بله", True), ("خیر", False), ("١", True), ("۰", False), ("", None)])
def test_boolean_missing_and_false_distinct(value, expected):
    assert parse(value, "parking") == (expected, expected is not None)


def test_unknown_boolean_not_false():
    with pytest.raises(ValueIssue) as error:
        parse("شاید", "parking")
    assert error.value.code == "invalid_boolean"


@pytest.mark.parametrize("value,expected", [("۰۹۱۲ ۱۲۳ ۴۵۶۷", "09121234567"), ("+۹۸ ۹۱۲۱۲۳۴۵۶۷", "+989121234567"),
    ("00989121234567", "00989121234567"), ("0912\u00a01234567", "09121234567")])
def test_phones_are_identifiers(value, expected):
    assert parse(value, "owner_phone") == (expected, True)


@pytest.mark.parametrize("value", ["9.12e9", "unknown", "0912-1234567", "(0912)1234567", "1"*21])
def test_phones_not_arithmetic_or_guessed(value):
    with pytest.raises(ValueIssue) as error:
        parse(value, "owner_phone")
    assert error.value.code == "invalid_phone"


def test_csv_formula_guard_remains_but_numeric_plus_phone_is_literal():
    rows = parse_upload(csv_upload([["phone"], ["+۹۸ ۹۱۲۱۲۳۴۵۶۷"], ["=HYPERLINK(secret)"], ["+1+2"], ["@SUM(1)"]])).rows
    assert not rows[0]["issues"]
    assert all(row["issues"][0]["code"] == "formula" for row in rows[1:])
    assert all(row["source"]["c1"] == "" for row in rows[1:])


def test_actionable_issues_have_stable_shape_and_no_cell_input():
    codes = ["invalid_number", "ambiguous_monetary_unit", "invalid_boolean", "invalid_phone", "required",
        "numeric_out_of_range", "formula", "ambiguous_date", "column_count", "empty_row", "invalid_local_reference"]
    for code in codes:
        result = issue("field", code)
        assert set(result) == {"field", "code", "message"} and result["code"] == code
        assert result["message"] and any("آ" <= char <= "ی" for char in result["message"])



def test_xlsx_textual_numeric_and_phone_values_keep_source_evidence():
    from .helpers import xlsx_upload
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    xml = f'<worksheet xmlns="{ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>قیمت کل</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>۱٬۲۳۴٫۵۰</t></is></c></row></sheetData></worksheet>'
    parsed = parse_upload(xlsx_upload(extras={"xl/worksheets/sheet1.xml": xml}))
    raw = parsed.rows[0]["source"]["c1"]
    assert raw == "۱٬۲۳۴٫۵۰" and parse(raw) == ("1234.50", True)
    assert parsed.rows[0]["source"]["c1"] == raw


def test_decimal_comma_and_fractional_integer_never_guessed():
    with pytest.raises(ValueIssue):
        parse("12,50", "area")
    with pytest.raises(ValueIssue):
        parse("1.5", "bedrooms")
    assert parse("", "area") == (None, False)
    assert parse("0", "area") == ("0", True)  # Canonical min-area validation remains separate.
