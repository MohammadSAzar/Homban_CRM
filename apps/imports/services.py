"""Parsing outside locks; mapping/confirmation serialize Workspace -> actor -> batch -> rows."""
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ValidationError, NotFound
from apps.staging.services import _context, create_staged_records
from .models import ImportBatch, ImportRow
from .policies import import_actor, batch_scope
from .parsing import parse_upload
from .mapping import validate_mapping, geography, preview_row
from . import limits as L


def _locked(actor, batch_id=None):
    current = import_actor(actor)
    workspace, current = _context(workspace_id=None, actor=current)
    current.workspace = workspace
    current = import_actor(current)
    if batch_id is None:
        return current, None
    batch = batch_scope(current, ImportBatch.objects.select_for_update()).filter(pk=batch_id).first()
    if batch is None:
        raise NotFound(_("بسته یافت نشد."))
    import_actor(current, batch.entity_type)
    return current, batch


def initialize_batch(*, actor, upload, entity_type, sheet=None):
    import_actor(actor, entity_type)
    if entity_type not in ("property_file", "customer"):
        raise ValidationError({"entity_type": _("نوع رکورد معتبر نیست.")})
    parsed = parse_upload(upload, sheet=sheet)
    with transaction.atomic():
        current, _ = _locked(actor)
        batch = ImportBatch.objects.create(workspace=current.workspace, created_by=current, entity_type=entity_type,
            filename=parsed.filename, format=parsed.format, sheet=parsed.sheet, headers=parsed.headers,
            row_count=len(parsed.rows), issue_count=sum(len(row["issues"]) for row in parsed.rows))
        ImportRow.objects.bulk_create([ImportRow(batch=batch, number=row["number"], source_data=row["source"],
            parsing_issues=row["issues"]) for row in parsed.rows], batch_size=100)
        return batch


@transaction.atomic
def confirm_mapping(*, actor, batch_id, mapping, confirm):
    current, batch = _locked(actor, batch_id)
    if confirm is not True or batch.status == "committed":
        raise ValidationError({"mapping": _("تأیید نگاشت مجاز نیست.")})
    mapping = validate_mapping(batch, mapping)
    rows = list(batch.rows.select_for_update().order_by("number"))
    geo = geography(batch.workspace_id, rows, mapping)
    issue_count = 0
    for row in rows:
        row.candidate_data, row.import_issues, row.canonical_issues, row.disposition = preview_row(row, batch, mapping, geo)
        issue_count += len(row.import_issues) + len(row.canonical_issues)
        if issue_count > L.MAX_ERRORS:
            raise ValidationError({"mapping": _("تعداد موارد بررسی زیاد است؛ ورودی را کوچک‌تر کنید.")})
    ImportRow.objects.bulk_update(rows, ["candidate_data", "import_issues", "canonical_issues", "disposition"], batch_size=100)
    batch.mapping = mapping
    batch.status = "previewed"
    batch.issue_count = issue_count
    batch.skipped_count = sum(row.disposition == "skipped" for row in rows)
    batch.previewed_by = current
    batch.previewed_at = timezone.now()
    batch.revision += 1
    batch.save()
    return batch


@transaction.atomic
def commit_batch(*, actor, batch_id, confirm, revision):
    current, batch = _locked(actor, batch_id)
    if confirm is not True or type(revision) is not int or revision != batch.revision:
        raise ValidationError({"revision": _("پیش‌نمایش تغییر کرده یا تأیید صریح ارائه نشده است.")})
    if batch.status == "committed":
        return batch
    if batch.status != "previewed":
        raise ValidationError({"status": _("ابتدا نگاشت را تأیید و پیش‌نمایش را بررسی کنید.")})
    rows = list(batch.rows.select_for_update().order_by("number"))
    eligible = [row for row in rows if row.disposition == "eligible"]
    if not eligible:
        raise ValidationError({"rows": _("هیچ ردیف قابل ثبت در پیش‌نویس وجود ندارد.")})
    records = [{"entity_type": batch.entity_type, "source_type": "import",
        "raw_payload": {"batch_id": str(batch.pk), "row_number": row.number, "format": batch.format,
                        "sheet": batch.sheet, "columns": batch.headers, "values": row.source_data},
        "normalized_data": row.candidate_data,
        "validation_issues": row.import_issues + row.canonical_issues} for row in eligible]
    staged = create_staged_records(actor=current, records=records)
    for row, record in zip(eligible, staged):
        row.staged_record = record
        row.disposition = "staged"
    ImportRow.objects.bulk_update(eligible, ["staged_record", "disposition"], batch_size=100)
    batch.status = "committed"
    batch.committed_by = current
    batch.committed_at = timezone.now()
    batch.staged_count = len(staged)
    batch.skipped_count = len(rows) - len(staged)
    batch.save()
    return batch
