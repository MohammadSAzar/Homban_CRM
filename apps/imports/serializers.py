from rest_framework import serializers
from django.utils.translation import gettext_lazy as _
from apps.accounts.user_serializers import StrictInputSerializer
from .models import ImportBatch, ImportRow
from .mapping import FIELDS
from .suggestions import suggest_headers


class UploadInput(StrictInputSerializer):
    file = serializers.FileField(label=_("فایل"))
    entity_type = serializers.ChoiceField(choices=["property_file", "customer"], label=_("نوع رکورد"))
    sheet = serializers.CharField(required=False, max_length=255, label=_("برگه"))


class MappingInput(StrictInputSerializer):
    mapping = serializers.DictField(child=serializers.CharField(max_length=40), allow_empty=False, label=_("نگاشت"))
    confirm = serializers.BooleanField(label=_("تأیید"))


class CommitInput(StrictInputSerializer):
    confirm = serializers.BooleanField(label=_("تأیید ثبت"))
    revision = serializers.IntegerField(min_value=1, label=_("نسخه پیش‌نمایش"))


class BatchSummary(serializers.ModelSerializer):
    class Meta:
        model = ImportBatch
        fields = ("id", "entity_type", "filename", "format", "status", "row_count", "issue_count",
                  "staged_count", "skipped_count", "revision", "created_at", "updated_at", "previewed_at", "committed_at")


class TemplateInput(StrictInputSerializer):
    entity_type = serializers.ChoiceField(choices=["property_file", "customer"], label=_("نوع رکورد"),
        error_messages={"invalid_choice": _("نوع رکورد باید فایل یا مشتری باشد.")})


class BatchDetail(BatchSummary):
    header_suggestions = serializers.SerializerMethodField()

    def get_header_suggestions(self, batch):
        return suggest_headers(batch.entity_type, batch.headers)

    allowed_fields = serializers.SerializerMethodField()
    canonical_validation = serializers.SerializerMethodField()

    def get_allowed_fields(self, batch):
        return sorted(FIELDS[batch.entity_type])

    def get_canonical_validation(self, batch):
        return "deferred_to_staging_review"

    class Meta(BatchSummary.Meta):
        fields = BatchSummary.Meta.fields + ("sheet", "headers", "mapping", "allowed_fields", "canonical_validation", "header_suggestions")


class RowPreview(serializers.ModelSerializer):
    eligible_for_staging = serializers.SerializerMethodField()

    def get_eligible_for_staging(self, row):
        return row.disposition in ("eligible", "staged")

    class Meta:
        model = ImportRow
        fields = ("id", "number", "candidate_data", "parsing_issues", "import_issues", "canonical_issues",
                  "disposition", "eligible_for_staging", "staged_record")
