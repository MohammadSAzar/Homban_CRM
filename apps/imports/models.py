import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.translation import gettext_lazy as _
from apps.staging.models import StagedRecord


class ImportBatch(models.Model):
    class Status(models.TextChoices):
        UPLOADED = "uploaded", _("بارگذاری‌شده")
        PREVIEWED = "previewed", _("پیش‌نمایش آماده")
        COMMITTED = "committed", _("ثبت در پیش‌نویس")

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey("organizations.Workspace", on_delete=models.PROTECT, verbose_name=_("مجموعه"))
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="import_batches", verbose_name=_("ایجادکننده"))
    entity_type = models.CharField(max_length=20, choices=StagedRecord.EntityType.choices, verbose_name=_("نوع رکورد"))
    filename = models.CharField(max_length=180, verbose_name=_("نام نمایشی فایل"))
    format = models.CharField(max_length=4, choices=[("csv", "CSV"), ("xlsx", "XLSX")], verbose_name=_("قالب"))
    sheet = models.CharField(max_length=255, blank=True, verbose_name=_("برگه"))
    headers = models.JSONField(default=list, verbose_name=_("ستون‌ها"))
    mapping = models.JSONField(default=dict, blank=True, verbose_name=_("نگاشت"))
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.UPLOADED, verbose_name=_("وضعیت"))
    row_count = models.PositiveIntegerField(default=0, verbose_name=_("تعداد ردیف"))
    issue_count = models.PositiveIntegerField(default=0, verbose_name=_("تعداد موارد بررسی"))
    staged_count = models.PositiveIntegerField(default=0, verbose_name=_("تعداد پیش‌نویس"))
    skipped_count = models.PositiveIntegerField(default=0, verbose_name=_("تعداد ردیف کنارگذاشته‌شده"))
    revision = models.PositiveIntegerField(default=0, verbose_name=_("نسخه پیش‌نمایش"))
    previewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="previewed_imports", verbose_name=_("تأییدکننده نگاشت"))
    previewed_at = models.DateTimeField(null=True, blank=True, verbose_name=_("زمان پیش‌نمایش"))
    committed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="committed_imports", verbose_name=_("تأییدکننده ثبت"))
    committed_at = models.DateTimeField(null=True, blank=True, verbose_name=_("زمان ثبت"))
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("زمان ایجاد"))
    updated_at = models.DateTimeField(auto_now=True, verbose_name=_("زمان ویرایش"))

    class Meta:
        verbose_name = _("بسته ورود اطلاعات")
        verbose_name_plural = _("بسته‌های ورود اطلاعات")
        indexes = [models.Index(fields=["workspace", "created_by", "created_at"], name="imports_ws_creator_time")]
        constraints = [
            models.CheckConstraint(condition=models.Q(row_count__gte=1, row_count__lte=1000, staged_count__lte=models.F("row_count"), skipped_count__lte=models.F("row_count")), name="import_batch_counts"),
            models.CheckConstraint(condition=(~models.Q(status="committed") | models.Q(row_count=models.F("staged_count") + models.F("skipped_count"))), name="import_committed_counts"),
            models.CheckConstraint(condition=models.Q(entity_type__in=["property_file", "customer"]), name="import_entity_valid"),
            models.CheckConstraint(condition=models.Q(format__in=["csv", "xlsx"]), name="import_format_valid"),
            models.CheckConstraint(condition=models.Q(status__in=["uploaded", "previewed", "committed"]), name="import_status_valid"),
            models.CheckConstraint(condition=(models.Q(status="committed", committed_by__isnull=False, committed_at__isnull=False)
                | (~models.Q(status="committed") & models.Q(committed_by__isnull=True, committed_at__isnull=True))), name="import_commit_audit"),
            models.CheckConstraint(condition=(models.Q(status="uploaded", previewed_by__isnull=True, previewed_at__isnull=True)
                | (models.Q(status__in=["previewed", "committed"], previewed_by__isnull=False, previewed_at__isnull=False))), name="import_preview_audit"),
        ]

    def clean(self):
        super().clean()
        for field in ("created_by", "previewed_by", "committed_by"):
            identifier = getattr(self, field + "_id")
            if identifier and not self._meta.get_field(field).remote_field.model.objects.filter(pk=identifier, workspace_id=self.workspace_id).exists():
                raise ValidationError({field: _("کاربر باید عضو همین مجموعه باشد.")})
        if not self._state.adding:
            original = type(self).objects.filter(pk=self.pk).first()
            if original and original.status == "committed":
                raise ValidationError(_("بسته ثبت‌شده قابل تغییر نیست."))
            if original and any(getattr(original, field) != getattr(self, field) for field in ("workspace_id", "created_by_id", "entity_type", "filename", "format", "sheet", "headers", "row_count")):
                raise ValidationError(_("مشخصات منبع قابل تغییر نیست."))

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class ImportRow(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    batch = models.ForeignKey(ImportBatch, on_delete=models.CASCADE, related_name="rows", verbose_name=_("بسته"))
    number = models.PositiveIntegerField(verbose_name=_("شماره ردیف منبع"))
    source_data = models.JSONField(default=dict, verbose_name=_("داده منبع"))
    parsing_issues = models.JSONField(default=list, blank=True, verbose_name=_("خطاهای خواندن"))
    candidate_data = models.JSONField(default=dict, blank=True, verbose_name=_("داده نگاشت‌شده"))
    import_issues = models.JSONField(default=list, blank=True, verbose_name=_("خطاهای نگاشت"))
    canonical_issues = models.JSONField(default=list, blank=True, verbose_name=_("موارد ساخت رکورد"))
    disposition = models.CharField(max_length=10, default="pending", choices=[("pending", _("در انتظار نگاشت")), ("eligible", _("قابل پیش‌نویس")), ("skipped", _("کنارگذاشته‌شده")), ("staged", _("ثبت‌شده"))], verbose_name=_("نتیجه ردیف"))
    staged_record = models.OneToOneField(StagedRecord, null=True, blank=True, on_delete=models.PROTECT, related_name="import_row", verbose_name=_("پیش‌نویس"))

    class Meta:
        verbose_name = _("ردیف ورودی")
        verbose_name_plural = _("ردیف‌های ورودی")
        constraints = [
            models.UniqueConstraint(fields=["batch", "number"], name="import_unique_row"),
            models.CheckConstraint(condition=models.Q(number__gte=2), name="import_row_number"),
            models.CheckConstraint(condition=models.Q(disposition__in=["pending", "eligible", "skipped", "staged"]), name="import_row_disposition"),
            models.CheckConstraint(condition=(models.Q(disposition="staged", staged_record__isnull=False)
                | (~models.Q(disposition="staged") & models.Q(staged_record__isnull=True))), name="import_row_stage_link"),
        ]

    def clean(self):
        super().clean()
        if self.staged_record_id:
            staged = StagedRecord.objects.filter(pk=self.staged_record_id, workspace_id=self.batch.workspace_id,
                                                entity_type=self.batch.entity_type, source_type="import").first()
            if (staged is None or not isinstance(staged.raw_payload, dict)
                    or staged.raw_payload.get("batch_id") != str(self.batch_id)
                    or staged.raw_payload.get("row_number") != self.number):
                raise ValidationError({"staged_record": _("پیش‌نویس متعلق به این بسته نیست.")})
        if self.batch.status == "committed":
            raise ValidationError(_("ردیف ثبت‌شده قابل تغییر نیست."))
        if not self._state.adding:
            old = type(self).objects.filter(pk=self.pk).first()
            if old and (old.staged_record_id or any(getattr(old, f) != getattr(self, f) for f in ("batch_id", "number", "source_data", "parsing_issues"))):
                raise ValidationError(_("داده منبع قابل تغییر نیست."))

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)
