from unittest.mock import patch
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.exceptions import ValidationError
from apps.imports.parsing import parse_upload
from .helpers import csv_upload, xlsx_upload


def test_utf8_bom_and_persian_headers_digits():
    parsed = parse_upload(csv_upload([["  نام  مشتری ", "مساحت"], ["علی", "۱۲۳.۴۵"]], bom=True))
    assert parsed.headers == [{"id": "c1", "label": "نام مشتری"}, {"id": "c2", "label": "مساحت"}]
    assert parsed.rows[0]["source"]["c2"] == "۱۲۳.۴۵"
    assert parsed.rows[0]["number"] == 2


@pytest.mark.parametrize("rows", [[], [["نام"]], [["", "نام"], ["x", "y"]], [["علي", "علی"], ["a", "b"]]])
def test_empty_or_duplicate_headers_rejected(rows):
    with pytest.raises(ValidationError):
        parse_upload(csv_upload(rows))


def test_formula_and_ragged_rows_are_flagged_without_values():
    parsed = parse_upload(csv_upload([["نام", "مقدار"], ["=secret()", "1"], ["x"], ["", ""]]))
    assert parsed.rows[0]["issues"][0]["code"] == "formula"
    assert parsed.rows[0]["source"]["c1"] == ""
    assert parsed.rows[1]["issues"][0]["code"] == "column_count"
    assert parsed.rows[2]["issues"][0]["code"] == "empty_row"


def test_xlsx_and_explicit_multisheet_selection():
    parsed = parse_upload(xlsx_upload())
    assert parsed.sheet == "Sheet1" and parsed.rows[0]["source"]["c1"] == "علی"
    with pytest.raises(ValidationError) as error:
        parse_upload(xlsx_upload(sheets=2))
    assert error.value.detail["code"] == "sheet_required"
    assert parse_upload(xlsx_upload(sheets=2), sheet="Sheet2").sheet == "Sheet2"
    with pytest.raises(ValidationError):
        parse_upload(xlsx_upload(), sheet="missing")


@pytest.mark.parametrize("kwargs,code", [({"formula": True}, "formula"), ({"date": True}, "ambiguous_date")])
def test_xlsx_never_uses_cached_formula_or_ambiguous_date(kwargs, code):
    row = parse_upload(xlsx_upload(**kwargs)).rows[0]
    assert row["source"]["c1"] == "" and row["issues"][0]["code"] == code


@pytest.mark.parametrize("extras", [
    {"xl/vbaProject.bin": "macro"}, {"../escape.xml": "bad"},
    {"xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" TargetMode="External" Target="https://secret.example/file"/></Relationships>'},
    {"xl/styles.xml": '<!DOCTYPE a [<!ENTITY x "secret">]><a>&x;</a>'},
    {"xl/styles.xml": '<broken>'},
])
def test_unsafe_xlsx_rejected_with_safe_errors(extras):
    with pytest.raises(ValidationError) as error:
        parse_upload(xlsx_upload(extras=extras))
    assert "secret.example" not in str(error.value) and "macro" not in str(error.value)


@pytest.mark.parametrize("name,data,mime", [("a.xls", b"data", "application/octet-stream"),
    ("a.xlsx", b"name,value", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    ("a.csv", b"PK\x03\x04x", "text/csv"), ("a.csv", b"<html>private</html>", "text/csv"),
    ("a.csv", b"\xff\xfe\x00", "text/csv"), ("a.csv", b"x\ny", "application/x-executable")])
def test_malformed_or_mislabeled(name, data, mime):
    with pytest.raises(ValidationError):
        parse_upload(SimpleUploadedFile(name, data, content_type=mime))


@pytest.mark.parametrize("limit,value,rows", [
    ("MAX_UPLOAD_BYTES", 3, [["name"], ["data"]]),
    ("MAX_ROWS", 1, [["name"], ["a"], ["b"]]),
    ("MAX_COLUMNS", 1, [["a", "b"], ["1", "2"]]),
    ("MAX_CELL_CHARS", 2, [["a"], ["long"]]),
    ("MAX_EXTRACTED_CHARS", 3, [["a"], ["long"]]),
    ("MAX_ERRORS", 0, [["a"], ["=bad"]]),
])
def test_csv_limits(limit, value, rows):
    with patch("apps.imports.limits." + limit, value), pytest.raises(ValidationError):
        parse_upload(csv_upload(rows))


@pytest.mark.parametrize("limit,value", [("MAX_ZIP_ENTRIES", 1), ("MAX_UNCOMPRESSED_BYTES", 50),
    ("MAX_XML_NODES", 1), ("MAX_XML_DEPTH", 1), ("MAX_COMPRESSION_RATIO", 1), ("MAX_SHEETS", 0)])
def test_package_limits(limit, value):
    with patch("apps.imports.limits." + limit, value), pytest.raises(ValidationError):
        parse_upload(xlsx_upload())
