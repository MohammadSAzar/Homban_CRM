from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.accounts.models import User
from apps.accounts.user_serializers import StrictInputSerializer
from .api_services import WRITE_FIELDS
from .models import AMENITIES, OVER_THREE, validate_area, validate_total_floors, PropertyFile, PropertyFileImage


class AmenityQuantity(serializers.Field):
    def to_internal_value(self, data):
        if data == "over_3":
            return OVER_THREE
        if type(data) is int and data in (1, 2, 3):
            return data
        raise serializers.ValidationError(_("یک تعداد معتبر انتخاب کنید."))

    def to_representation(self, value):
        # Older exact counts above three remain exact on reads.
        return "over_3" if value == OVER_THREE else value


class QuantityFields(serializers.Serializer):
    parking_count = AmenityQuantity(required=False, allow_null=True)
    storage_count = AmenityQuantity(required=False, allow_null=True)
    elevator_count = AmenityQuantity(required=False, allow_null=True)
    balcony_count = AmenityQuantity(required=False, allow_null=True)


class PropertyFileWriteSerializer(StrictInputSerializer, QuantityFields, serializers.ModelSerializer):
    assigned_to = serializers.UUIDField(required=False, label=_("مشاور مسئول"))
    city = serializers.UUIDField(label=_("شهر"))
    region = serializers.UUIDField( label=_("منطقه"))
    valuable_reasons = serializers.ListField(child=serializers.CharField(max_length=150), required=False, max_length=100, label=_("دلایل ارزشمندی"))

    def validate_area(self, value):
        validate_area(value)
        return value

    def validate_total_floors(self, value):
        validate_total_floors(value)
        return value

    class Meta:
        model = PropertyFile
        fields = WRITE_FIELDS
        validators = []


class EligibleConsultantSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    name = serializers.SerializerMethodField()

    def get_name(self, user):
        full_name = user.get_full_name()
        return f"{full_name} ({user.username})" if full_name else user.username


class ConsultantSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "first_name", "last_name")


class PropertyFileListSerializer(serializers.ModelSerializer):
    assigned_to = ConsultantSummarySerializer(read_only=True)
    city_name = serializers.CharField(source="city.name", read_only=True)
    region_name = serializers.CharField(source="region.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    transaction_type_display = serializers.CharField(source="get_transaction_type_display", read_only=True)

    class Meta:
        model = PropertyFile
        fields = (
            "id", "code", "assigned_to", "transaction_type", "transaction_type_display",
            "status", "status_display", "city", "city_name", "region", "region_name",
            "area", "bedrooms", "building_age", "total_price", "price_per_square_meter",
            "deposit_amount", "monthly_rent", "source", "is_valuable", "created_at", "updated_at",
        )


class PropertyFileImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = PropertyFileImage
        fields = ("id", "reference", "sort_order", "created_at")


class PropertyFileDetailSerializer(PropertyFileListSerializer, QuantityFields):
    images = PropertyFileImageSerializer(many=True, read_only=True)
    valuable_reasons = serializers.SlugRelatedField(many=True, read_only=True, slug_field="reason")

    class Meta(PropertyFileListSerializer.Meta):
        fields = PropertyFileListSerializer.Meta.fields + (
            "address", "owner_name", "owner_phone", "visit_contact_phone", "description",
            "total_floors", "units_per_floor", "unit_floor", "parking", "storage", "elevator",
            "balcony", *(f"{name}_count" for name in AMENITIES), "images", "valuable_reasons",
        )


class ImageWriteSerializer(StrictInputSerializer):
    reference = serializers.CharField(max_length=2048, label=_("مرجع تصویر"))


class ImageOrderSerializer(StrictInputSerializer):
    order = serializers.ListField(child=serializers.UUIDField(), label=_("ترتیب تصاویر"))
