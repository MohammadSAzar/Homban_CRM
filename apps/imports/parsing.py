"""Bounded CSV / passive OOXML subset. No formulas, external resources or file retention."""
import csv
import io
import posixpath
import re
import zipfile
import zlib
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError
from apps.staging.normalization.text import normalize_text
from . import limits as L


def fail(code="invalid_file"):
    raise ValidationError({"file": _("فایل معتبر نیست یا از محدودیت‌های ورود اطلاعات فراتر رفته است."), "code": code})


ISSUE_MESSAGES = {
    "invalid_number": _("عدد را بدون واحد وارد کنید؛ گروه‌های هزارگان باید سه‌رقمی باشند و اعشار با نقطه یا ٫ نوشته شود."),
    "ambiguous_monetary_unit": _("مبلغ را به واحد تومانِ فیلد، فقط با رقم و بدون نام واحد یا ضریب وارد کنید؛ تبدیل واحد خودکار نیست."),
    "numeric_out_of_range": _("مقدار یا تعداد ارقام با محدوده فیلد سازگار نیست؛ راهنمای فیلد را بررسی کنید. گرد کردن خودکار انجام نمی‌شود."),
    "invalid_boolean": _("یکی از بله، خیر، yes، no، true، false، ۱ یا ۰ را وارد کنید."),
    "invalid_phone": _("شماره را به صورت متن با ارقام و در صورت نیاز + ابتدایی وارد کنید؛ صفر ابتدایی را حفظ کنید."),
    "required": _("این فیلد را پیش از تبدیل به رکورد اصلی تکمیل کنید."),
    "invalid_value": _("قالب مقدار را بررسی کنید؛ ارجاع مکانی باید شناسه UUID باشد، نه نام منطقه."),
    "invalid_local_reference": _("شناسه شهر یا منطقه فعال همین مجموعه را انتخاب کنید."),
    "city_mismatch": _("منطقه باید متعلق به شهر انتخاب‌شده باشد."),
    "canonical_geography_required": _("همه مناطق یا فهرست شناسه مناطق را انتخاب کنید؛ هر دو هم‌زمان مجاز نیست."),
    "unknown_source_column": _("ستون مبدأ را از ستون‌های همین فایل انتخاب کنید."),
    "unknown_or_protected_destination": _("مقصد را فقط از فهرست فیلدهای مجاز انتخاب کنید."),
    "duplicate_destination": _("برای هر فیلد مقصد فقط یک ستون انتخاب کنید."),
    "formula": _("این ردیف کنار گذاشته می‌شود؛ فرمول را با مقدار متنی صریح جایگزین و فایل را دوباره بارگذاری کنید."),
    "ambiguous_date": _("این ردیف کنار گذاشته می‌شود؛ تاریخ خودکار قابل تفسیر نیست. فایل را با ستون‌های پشتیبانی‌شده دوباره بارگذاری کنید."),
    "column_count": _("این ردیف کنار گذاشته می‌شود؛ تعداد ستون‌ها را با سرستون‌ها یکسان کنید و دوباره بارگذاری کنید."),
    "empty_row": _("ردیف خالی کنار گذاشته می‌شود؛ در صورت نیاز داده را تکمیل و دوباره بارگذاری کنید."),
    "unsupported_cell": _("نوع سلول پشتیبانی نمی‌شود؛ آن را به مقدار متنی صریح تبدیل و دوباره بارگذاری کنید."),
    "canonical_input_invalid": _("مقدار با قواعد فیلد سازگار نیست؛ گزینه‌ها و محدودیت‌های راهنمای فیلد را بررسی کنید."),
}


def issue(field, code):
    return {"field": field, "code": code, "message": str(ISSUE_MESSAGES.get(code, _("این مقدار نیازمند اصلاح یا بررسی است.")))}


@dataclass(frozen=True)
class ParsedUpload:
    filename: str
    format: str
    sheet: str
    headers: list
    rows: list


def safe_text(value):
    if not isinstance(value, str) or len(value) > L.MAX_CELL_CHARS:
        fail("cell_limit")
    if any(ord(c) < 32 and c not in "\t\r\n" for c in value):
        fail("invalid_text")
    return value


def display_filename(name):
    name = str(name).replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[^\w. ()-]", "_", name, flags=re.UNICODE)
    return name[:180]


def _formula(value):
    stripped = value.lstrip()
    return bool(stripped and stripped[0] in "=+@-" and not re.fullmatch(r"[+-]?[0-9۰-۹٠-٩]+(?:[ ,٬\u00a0\u202f][0-9۰-۹٠-٩]+)*(?:[.٫][0-9۰-۹٠-٩]+)?", stripped))


def _table(rows, *, pad=False, initial_chars=0):
    headers = None
    output = []
    chars = initial_chars
    errors = 0
    for number, cells, unsafe in rows:
        if len(cells) > L.MAX_COLUMNS or number > L.MAX_ROWS + 1:
            fail("table_limit")
        for cell in cells:
            safe_text(cell)
            chars += len(cell)
        if chars > L.MAX_EXTRACTED_CHARS:
            fail("character_limit")
        if headers is None:
            labels = [normalize_text(cell) for cell in cells]
            if unsafe or not labels or any(not label for label in labels) or len(set(labels)) != len(labels):
                fail("invalid_headers")
            if any(_formula(cell) for cell in cells):
                fail("invalid_headers")
            headers = [{"id": f"c{i+1}", "label": label} for i, label in enumerate(labels)]
            continue
        issues = list(unsafe)
        if len(cells) > len(headers) or (not pad and len(cells) != len(headers)):
            issues.append(issue("row", "column_count"))
        values = {}
        for index, column in enumerate(headers):
            value = cells[index] if index < len(cells) else ""
            if _formula(value):
                issues.append(issue(column["id"], "formula"))
                value = ""
            values[column["id"]] = value
        if not any(value.strip() for value in values.values()) and not issues:
            issues.append(issue("row", "empty_row"))
        errors += len(issues)
        if errors > L.MAX_ERRORS:
            fail("error_limit")
        output.append({"number": number, "source": values, "issues": issues})
        if len(output) > L.MAX_ROWS:
            fail("row_limit")
    if not headers or not output:
        fail("empty_file")
    return headers, output


def _xml(data, budget):
    if len(data) > L.MAX_UNCOMPRESSED_BYTES:
        fail("xml_limit")
    text = data.decode("utf-8-sig")
    if "\x00" in text or "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        fail("unsafe_xml")
    declaration = re.match(r"\s*<\?xml[^?]*encoding=[\"']([^\"']+)", text)
    if declaration and declaration.group(1).lower() not in ("utf-8", "utf8"):
        fail("xml_encoding")
    count = depth = 0
    iterator = ET.iterparse(io.StringIO(text), events=("start", "end"))
    for event, _element in iterator:
        if event == "start":
            count += 1; depth += 1
            budget[0] += 1
            if budget[0] > L.MAX_XML_NODES or depth > L.MAX_XML_DEPTH:
                fail("xml_limit")
        else:
            depth -= 1
    return iterator.root


NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def _xlsx(data, sheet):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        infos = archive.infolist()
        names = [item.filename for item in infos]
        if len(infos) > L.MAX_ZIP_ENTRIES or len(names) != len(set(names)):
            fail("zip_limit")
        total = 0
        trees = {}
        budget = [0]
        allowed = re.compile(r"(?:\[Content_Types\]\.xml|_rels/\.rels|docProps/[A-Za-z]+\.xml|xl/workbook\.xml|xl/_rels/workbook\.xml\.rels|xl/worksheets/sheet[0-9]+\.xml|xl/worksheets/_rels/sheet[0-9]+\.xml\.rels|xl/(?:styles|sharedStrings)\.xml|xl/theme/theme[0-9]+\.xml)$")
        for info in infos:
            total += info.file_size
            if (not allowed.fullmatch(info.filename) or info.flag_bits & 1
                    or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                    or total > L.MAX_UNCOMPRESSED_BYTES
                    or info.file_size > max(1, info.compress_size) * L.MAX_COMPRESSION_RATIO):
                fail("unsafe_package")
            with archive.open(info) as entry:
                content = entry.read(L.MAX_UNCOMPRESSED_BYTES + 1)
            root = _xml(content, budget)
            trees[info.filename] = root
            if info.filename.endswith(".rels"):
                for rel in root:
                    if rel.get("TargetMode", "Internal") != "Internal" or rel.get("Target", "").startswith("//") or ":" in rel.get("Target", "") or "\\" in rel.get("Target", ""):
                        fail("external_relationship")
        types = trees["[Content_Types].xml"]
        if not any(item.get("PartName") == "/xl/workbook.xml" and item.get("ContentType") == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" for item in types):
            fail("invalid_workbook")
        if any(any(term in item.get("ContentType", "").lower() for term in ("macro", "vba", "activex", "oleobject")) for item in types):
            fail("active_content")
        sheets = list(trees["xl/workbook.xml"].find(NS + "sheets") or [])
        if not sheets or len(sheets) > L.MAX_SHEETS:
            fail("sheet_limit")
        labels = [safe_text(item.get("name", "")) for item in sheets]
        if any(not name or len(name) > 255 for name in labels) or len(set(labels)) != len(labels):
            fail("invalid_sheet")
        if sheet is None and len(sheets) != 1:
            raise ValidationError({"sheet": _("انتخاب صریح برگه لازم است."), "code": "sheet_required", "available_sheets": labels})
        selected = labels.index(sheet) if sheet is not None else 0
        relations = {item.get("Id"): item for item in trees["xl/_rels/workbook.xml.rels"]}
        relation = relations[sheets[selected].get(REL + "id")]
        if not relation.get("Type", "").endswith("/worksheet"):
            fail("invalid_sheet")
        path = posixpath.normpath(posixpath.join("xl", relation.get("Target", "").lstrip("/")))
        if relation.get("Target", "").startswith("/xl/"):
            path = relation.get("Target")[1:]
        if not re.fullmatch(r"xl/worksheets/sheet[0-9]+\.xml", path):
            fail("invalid_sheet")
        shared = []
        chars = 0
        shared_tree = trees.get("xl/sharedStrings.xml")
        if shared_tree is not None:
            for item in shared_tree.findall(NS + "si"):
                value = safe_text("".join(node.text or "" for node in item.iter(NS + "t")))
                chars += len(value)
                if chars > L.MAX_EXTRACTED_CHARS:
                    fail("character_limit")
                shared.append(value)
        date_styles = set()
        styles = trees.get("xl/styles.xml")
        if styles is not None:
            formats = {int(item.get("numFmtId")): item.get("formatCode", "") for item in styles.findall(NS + "numFmts/" + NS + "numFmt")}
            for index, style in enumerate(styles.findall(NS + "cellXfs/" + NS + "xf")):
                fmt = int(style.get("numFmtId", "0"))
                code = re.sub(r'"[^"\n]*"|\[[^]]*\]', "", formats.get(fmt, ""))
                if fmt in set(range(14, 23)) | set(range(27, 37)) | set(range(45, 48)) | set(range(50, 59)) or re.search(r"[ymdhs]", code, re.I):
                    date_styles.add(index)
        def rows():
            last = 0
            for row in trees[path].findall(NS + "sheetData/" + NS + "row"):
                number = int(row.get("r", "0"))
                if number <= last or number > L.MAX_ROWS + 1:
                    fail("row_limit")
                last = number
                cells = {}; unsafe = []
                for cell in row.findall(NS + "c"):
                    match = re.fullmatch(r"([A-Z]{1,3})([0-9]+)", cell.get("r", ""))
                    if not match or int(match.group(2)) != number:
                        fail("cell_reference")
                    column = 0
                    for letter in match.group(1):
                        column = column * 26 + ord(letter) - 64
                    if column > L.MAX_COLUMNS or column in cells:
                        fail("column_limit")
                    kind = cell.get("t", "n")
                    value = cell.findtext(NS + "v", "")
                    if cell.find(NS + "f") is not None:
                        unsafe.append(issue(f"c{column}", "formula")); value = ""
                    elif kind == "d" or int(cell.get("s", "0")) in date_styles:
                        unsafe.append(issue(f"c{column}", "ambiguous_date")); value = ""
                    elif kind == "s":
                        index = int(value)
                        if index < 0 or index >= len(shared):
                            fail("shared_string")
                        value = shared[index]
                    elif kind == "inlineStr":
                        value = "".join(node.text or "" for node in cell.iter(NS + "t"))
                    elif kind == "b" and value in ("0", "1"):
                        value = "true" if value == "1" else "false"
                    elif kind not in ("n", "str"):
                        unsafe.append(issue(f"c{column}", "unsupported_cell")); value = ""
                    cells[column] = value
                yield number, [cells.get(index, "") for index in range(1, max(cells, default=0)+1)], unsafe
        return labels[selected], _table(rows(), pad=True, initial_chars=chars)


def parse_upload(upload, *, sheet=None):
    name = display_filename(getattr(upload, "name", ""))
    extension = name.rsplit(".", 1)[-1].lower()
    if extension not in ("csv", "xlsx") or not hasattr(upload, "read"):
        fail("unsupported_format")
    mime = getattr(upload, "content_type", None)
    allowed = {"csv": {"text/csv", "application/csv", "text/plain", "application/octet-stream", None},
               "xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream", None}}
    if mime not in allowed[extension]:
        fail("content_type")
    if getattr(upload, "size", 0) > L.MAX_UPLOAD_BYTES:
        fail("upload_limit")
    data = upload.read(L.MAX_UPLOAD_BYTES + 1)
    if not data or len(data) > L.MAX_UPLOAD_BYTES:
        fail("upload_limit")
    try:
        if extension == "csv":
            if sheet is not None or data.startswith(b"PK"):
                fail("invalid_csv")
            text = data.decode("utf-8-sig")
            if text.lstrip().startswith(("<", "{", "[")):
                fail("invalid_csv")
            # Comma-delimited CSV only, strict quoting. No global parser limit mutation.
            reader = csv.reader(io.StringIO(text, newline=""), strict=True)
            headers, rows = _table((i, row, []) for i, row in enumerate(reader, 1))
            chosen = ""
        else:
            if not data.startswith(b"PK\x03\x04"):
                fail("invalid_xlsx")
            chosen, (headers, rows) = _xlsx(data, sheet)
    except (UnicodeError, ValueError, KeyError, TypeError, AttributeError, IndexError, csv.Error, zipfile.BadZipFile, RuntimeError, ET.ParseError, OSError, zlib.error):
        fail()
    return ParsedUpload(name, extension, chosen, headers, rows)
