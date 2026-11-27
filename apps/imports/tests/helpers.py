import io
import csv
import zipfile
from xml.sax.saxutils import escape
from django.core.files.uploadedfile import SimpleUploadedFile


def csv_upload(rows, name="input.csv", bom=False):
    output = io.StringIO(newline="")
    csv.writer(output).writerows(rows)
    return SimpleUploadedFile(name, output.getvalue().encode("utf-8-sig" if bom else "utf-8"), content_type="text/csv")


def xlsx_upload(*, formula=False, sheets=1, extras=None, date=False):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    content = {
        "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
        "xl/workbook.xml": f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets>' + ''.join(f'<sheet name="Sheet{i}" sheetId="{i}" r:id="rId{i}"/>' for i in range(1, sheets+1)) + '</sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="rId{i}" Type="{rel}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in range(1, sheets+1)) + '</Relationships>',
    }
    for i in range(1, sheets+1):
        cell = '<c r="A2"><f>1+1</f><v>2</v></c>' if formula else '<c r="A2" t="inlineStr"><is><t>علی</t></is></c>'
        if date:
            cell = '<c r="A2" t="d"><v>2026-01-01</v></c>'
        content[f"xl/worksheets/sheet{i}.xml"] = f'<worksheet xmlns="{ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>نام</t></is></c></row><row r="2">{cell}</row></sheetData></worksheet>'
    content.update(extras or {})
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, text in content.items():
            archive.writestr(name, text)
    return SimpleUploadedFile("input.xlsx", data.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
