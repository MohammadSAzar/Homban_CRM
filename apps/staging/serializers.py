from django.utils.translation import gettext_lazy as _
from rest_framework import serializers
from apps.accounts.user_serializers import StrictInputSerializer
from .models import StagedRecord


class ReviewInput(StrictInputSerializer):
    normalized_data = serializers.JSONField(required=False, label=_("داده آماده‌سازی‌شده"))
    validation_issues = serializers.JSONField(required=False, label=_("موارد نیازمند بررسی"))


class UseExistingResolutionInput(StrictInputSerializer):
    target_id = serializers.UUIDField(label=_("رکورد موجود"))


class EmptyInput(StrictInputSerializer):
    pass


class StagingTargetListSerializer(serializers.ListSerializer):
    def to_representation(self, data):
        from .resolution import visible_converted_targets
        rows = list(data.all() if hasattr(data, "all") else data)
        request = self.context.get("request")
        self.child._visible_converted_targets = visible_converted_targets(
            rows, getattr(request, "user", None),
        )
        try:
            return super().to_representation(rows)
        finally:
            del self.child._visible_converted_targets


class StagingListSerializer(serializers.ModelSerializer):
    created_by = serializers.SerializerMethodField()
    issue_count = serializers.SerializerMethodField()
    target = serializers.SerializerMethodField()

    def get_created_by(self, row):
        user = row.created_by
        if user is None or user.workspace_id != row.workspace_id:
            return None
        return {"id": str(user.pk), "username": user.username, "first_name": user.first_name, "last_name": user.last_name}

    def get_issue_count(self, row):
        return len(row.validation_issues)

    def get_target(self, row):
        from .resolution import visible_converted_targets
        target_id = row.converted_property_file_id or row.converted_customer_id
        if target_id is None:
            return None
        visible = getattr(self, "_visible_converted_targets", None)
        if visible is None:
            request = self.context.get("request")
            visible = visible_converted_targets([row], getattr(request, "user", None))
        if (row.workspace_id, row.entity_type, target_id) not in visible:
            return None
        return {"type": row.entity_type, "id": str(target_id)}

    class Meta:
        model = StagedRecord
        list_serializer_class = StagingTargetListSerializer
        fields = ("id", "entity_type", "source_type", "status", "created_by", "created_at", "updated_at", "issue_count", "converted_at", "target")


class StagingDetailSerializer(StagingListSerializer):
    duplicate_resolution = serializers.SerializerMethodField()

    def get_duplicate_resolution(self, row):
        from .resolution import resolution_data
        request = self.context.get("request")
        return resolution_data(row, request.user if request else None)

    class Meta(StagingListSerializer.Meta):
        fields = StagingListSerializer.Meta.fields + ("raw_payload", "normalized_data", "validation_issues", "duplicate_resolution")
