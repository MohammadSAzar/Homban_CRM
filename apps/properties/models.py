import uuid
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models, transaction
from django.utils.translation import gettext_lazy as _
from apps.matching.generation_events import track_save, FILE_FIELDS


AMENITIES = ("parking", "storage", "elevator", "balcony")


# Categories, never literal negative years or quantities.
NEVER_OCCUPIED = -1
OVER_THREE = -1


def validate_quantity(value):
    if value != OVER_THREE and not 1 <= value <= 65535:
        raise ValidationError(_("تعداد را بررسی کنید."))


def validate_total_floors(value):
    if value is not None and not 1 <= value <= 50:
        raise ValidationError(_("تعداد طبقات باید بین ۱ تا ۵۰ باشد."))


def validate_area(value):
    if not 20 <= value <= 20000:
        raise ValidationError(_("مساحت باید بین ۲۰ و ۲۰٬۰۰۰ متر مربع باشد."))


NONNEGATIVE = MinValueValidator(0, message=_("مقدار نمی‌تواند منفی باشد."))


def derive_price(total_price, area):
    """Floor the exact rational quotient to whole millions of toman."""
    numerator, denominator = total_price.as_integer_ratio()
    area_numerator, area_denominator = area.as_integer_ratio()
    millions = (numerator * area_denominator) // (denominator * area_numerator * 1_000_000)
    return Decimal(millions * 1_000_000)


class PropertyFile(models.Model):
    class TransactionType(models.TextChoices):
        SALE = "sale", _("فروش")
        RENT = "rent", _("اجاره")

    class Status(models.TextChoices):
        ACTIVE = "active", _("فعال")
        INACTIVE = "inactive", _("غیرفعال")
        SOLD = "sold", _("فروخته‌شده")
        RENTED = "rented", _("اجاره‌داده‌شده")
        ARCHIVED = "archived", _("بایگانی‌شده")

    class Source(models.TextChoices):
        MANUAL = "manual", _("دستی")

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, verbose_name=_("شناسه"))
    workspace = models.ForeignKey("organizations.Workspace", on_delete=models.PROTECT, related_name="property_files", verbose_name=_("مجموعه"))
    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="property_files", verbose_name=_("مشاور مسئول"))
    code = models.CharField(max_length=35, unique=True, editable=False, blank=True, verbose_name=_("کد فایل"))
    transaction_type = models.CharField(max_length=10, choices=TransactionType.choices, verbose_name=_("نوع معامله"))
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, verbose_name=_("وضعیت"))
    city = models.ForeignKey("locations.City", on_delete=models.PROTECT, related_name="property_files", verbose_name=_("شهر"))
    region = models.ForeignKey("locations.Region", on_delete=models.PROTECT, related_name="property_files", verbose_name=_("منطقه"))
    address = models.TextField(blank=True, verbose_name=_("نشانی"))
    owner_name = models.CharField(max_length=150, blank=True, verbose_name=_("نام مالک"))
    owner_phone = models.CharField(max_length=20, blank=True, verbose_name=_("تلفن مالک"))
    visit_contact_phone = models.CharField(max_length=20, blank=True, verbose_name=_("تلفن هماهنگی بازدید"))
    area = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal("0.01"))], verbose_name=_("مساحت (متر مربع)"))
    bedrooms = models.PositiveSmallIntegerField( validators=[NONNEGATIVE], verbose_name=_("تعداد اتاق خواب"))
    total_floors = models.PositiveSmallIntegerField(null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("تعداد طبقات"))
    units_per_floor = models.PositiveSmallIntegerField(null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("تعداد واحد در طبقه"))
    unit_floor = models.IntegerField(null=True, blank=True, validators=[MinValueValidator(-2), MaxValueValidator(65535)], verbose_name=_("طبقه واحد"))
    parking_count = models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد پارکینگ"))
    storage_count = models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد انباری"))
    elevator_count = models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد آسانسور"))
    balcony_count = models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد بالکن"))
    building_age = models.IntegerField(null=True, blank=True, validators=[MinValueValidator(NEVER_OCCUPIED), MaxValueValidator(65535)], verbose_name=_("سن بنا (سال)"))
    parking = models.BooleanField(null=True, blank=True, default=None, verbose_name=_("پارکینگ"))
    storage = models.BooleanField(null=True, blank=True, default=None, verbose_name=_("انباری"))
    elevator = models.BooleanField(null=True, blank=True, default=None, verbose_name=_("آسانسور"))
    balcony = models.BooleanField(null=True, blank=True, default=None, verbose_name=_("بالکن"))
    price_per_square_meter = models.DecimalField(editable=False, max_digits=20, decimal_places=2, null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("قیمت هر متر مربع (تومان)"))
    total_price = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("قیمت کل (تومان)"))
    deposit_amount = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("ودیعه (تومان)"))
    monthly_rent = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True, validators=[NONNEGATIVE], verbose_name=_("اجاره ماهانه (تومان)"))
    description = models.TextField(blank=True, verbose_name=_("توضیحات"))
    source = models.CharField(max_length=30, choices=Source.choices, default=Source.MANUAL, verbose_name=_("منبع فایل"))
    is_valuable = models.BooleanField(default=False, verbose_name=_("ارزشمند"))
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("تاریخ ایجاد"))
    updated_at = models.DateTimeField(auto_now=True, verbose_name=_("آخرین بروزرسانی"))

    class Meta:
        verbose_name = _("فایل ملکی")
        verbose_name_plural = _("فایل‌های ملکی")
        constraints = [
            models.CheckConstraint(condition=models.Q(**{f"{field}__gte": 0}) | models.Q(**{f"{field}__isnull": True}), name=f"pf_{field}_nonnegative", violation_error_message=_("مقدار نمی‌تواند منفی باشد."))
            for field in ("area", "bedrooms", "total_floors", "units_per_floor", "price_per_square_meter", "total_price", "deposit_amount", "monthly_rent")
        ] + [
            models.CheckConstraint(condition=models.Q(building_age__range=(NEVER_OCCUPIED, 65535)), name="pf_building_age_range"),
            models.CheckConstraint(condition=models.Q(unit_floor__range=(-2, 65535)), name="pf_unit_floor_range"),
            models.CheckConstraint(
                condition=models.Q(parking_count__isnull=True) | (
                    models.Q(parking__isnull=False, parking=True) &
                    (models.Q(parking_count=OVER_THREE) | models.Q(parking_count__range=(1, 65535)))
                ),
                name="pf_parking_count_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(storage_count__isnull=True) | (
                    models.Q(storage__isnull=False, storage=True) &
                    (models.Q(storage_count=OVER_THREE) | models.Q(storage_count__range=(1, 65535)))
                ),
                name="pf_storage_count_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(elevator_count__isnull=True) | (
                    models.Q(elevator__isnull=False, elevator=True) &
                    (models.Q(elevator_count=OVER_THREE) | models.Q(elevator_count__range=(1, 65535)))
                ),
                name="pf_elevator_count_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(balcony_count__isnull=True) | (
                    models.Q(balcony__isnull=False, balcony=True) &
                    (models.Q(balcony_count=OVER_THREE) | models.Q(balcony_count__range=(1, 65535)))
                ),
                name="pf_balcony_count_valid",
            ),
            models.CheckConstraint(condition=models.Q(area__gt=0), name="pf_area_positive", violation_error_message=_("مساحت باید بیشتر از صفر باشد.")),
            models.CheckConstraint(condition=(models.Q(transaction_type="sale", total_price__isnull=False, price_per_square_meter__isnull=False, deposit_amount__isnull=True, monthly_rent__isnull=True) | models.Q(transaction_type="rent", deposit_amount__isnull=False, monthly_rent__isnull=False, price_per_square_meter__isnull=True, total_price__isnull=True)), name="pf_transaction_financials", violation_error_message=_("مبالغ باید با نوع معامله سازگار باشند.")),
            models.CheckConstraint(condition=models.Q(status__in=["active", "inactive", "sold", "rented", "archived"]), name="pf_valid_status", violation_error_message=_("وضعیت فایل معتبر نیست.")),
            models.CheckConstraint(condition=~models.Q(code=""), name="pf_code_not_empty", violation_error_message=_("کد فایل الزامی است.")),
        ]
        indexes = [
            models.Index(fields=["workspace", "status"], name="pf_workspace_status_idx"),
            models.Index(fields=["workspace", "transaction_type"], name="pf_workspace_type_idx"),
            models.Index(fields=["workspace", "region"], name="pf_workspace_region_idx"),
            models.Index(fields=["workspace", "assigned_to"], name="pf_workspace_assignee_idx"),
        ]

    @property
    def matching_age(self):
        return 0 if self.building_age == NEVER_OCCUPIED else self.building_age

    def clean(self):
        super().clean()
        errors = {}
        original = None
        if not self._state.adding:
            original = type(self).objects.filter(pk=self.pk).values(
                "workspace_id", "region_id", "area", "unit_floor", "total_floors",
                *(f"{name}_count" for name in AMENITIES),
            ).first()
        if isinstance(self.total_floors, int) and (not original or self.total_floors != original["total_floors"]):
            try:
                validate_total_floors(self.total_floors)
            except ValidationError as error:
                errors["total_floors"] = error.messages
        # Grandfather an unchanged pair on edits to unrelated fields.
        if (isinstance(self.unit_floor, int) and isinstance(self.total_floors, int)
                and self.unit_floor > 0 and self.unit_floor > self.total_floors
                and (not original or (self.unit_floor, self.total_floors) !=
                     (original["unit_floor"], original["total_floors"]))):
            errors["unit_floor"] = _("طبقه واحد از تعداد طبقات بیشتر است.")
        if isinstance(self.area, Decimal) and self.area.is_finite() and (not original or self.area != original["area"]):
            try:
                validate_area(self.area)
            except ValidationError as error:
                errors["area"] = error.messages
        for name in AMENITIES:
            count = f"{name}_count"
            quantity = getattr(self, count)
            if quantity is not None and getattr(self, name) is not True:
                errors[count] = _("برای ثبت تعداد، گزینه دارد را انتخاب کنید.")
            elif isinstance(quantity, int) and quantity > 3 and (not original or original[count] != quantity):
                errors[count] = _("گزینه بیش از ۳ را انتخاب کنید.")
        if self.transaction_type == "rent":
            self.price_per_square_meter = None
        elif (self.transaction_type == "sale" and isinstance(self.area, Decimal)
              and isinstance(self.total_price, Decimal) and self.area.is_finite()
              and self.total_price.is_finite() and self.area > 0 and self.total_price >= 0):
            self.price_per_square_meter = derive_price(self.total_price, self.area)
            try:
                self._meta.get_field("price_per_square_meter").clean(self.price_per_square_meter, self)
            except ValidationError as error:
                errors["price_per_square_meter"] = error.messages
        for field in {"sale": ("total_price",), "rent": ("deposit_amount", "monthly_rent")}.get(self.transaction_type, ()):
            if getattr(self, field) is None:
                errors[field] = _("این مبلغ برای نوع معامله انتخاب‌شده الزامی است.")
        expected_code = f"PF-{self.id.hex.upper()}" if isinstance(self.id, uuid.UUID) else None
        if expected_code:
            if self.code and self.code != expected_code:
                errors["code"] = _("کد فایل توسط سامانه تعیین می‌شود و قابل تغییر نیست.")
            else:
                self.code = expected_code
        for field in ("assigned_to", "city", "region"):
            related_id = getattr(self, f"{field}_id")
            if related_id:
                model = self._meta.get_field(field).remote_field.model
                related = model.objects.filter(pk=related_id).first()
                if related is None or related.workspace_id != self.workspace_id:
                    errors[field] = _("رکورد انتخاب‌شده متعلق به این مجموعه نیست.")
                elif field == "assigned_to" and related.role != "consultant":
                    errors[field] = _("فایل باید به یک مشاور اختصاص یابد.")
                elif field == "region":
                    if related.city_id != self.city_id or related.city.workspace_id != self.workspace_id:
                        errors[field] = _("منطقه باید متعلق به شهر و مجموعه فایل باشد.")
                    elif not related.is_active and (original is None or original["region_id"] != related.pk):
                        errors[field] = _("انتخاب منطقه غیرفعال مجاز نیست.")
        if not self._state.adding:
            if original and original["workspace_id"] != self.workspace_id:
                errors["workspace"] = _("مجموعه فایل قابل تغییر نیست.")
        incompatible = {"sale": ("deposit_amount", "monthly_rent"), "rent": ("price_per_square_meter", "total_price")}
        for field in incompatible.get(self.transaction_type, ()):
            if getattr(self, field) is not None:
                errors[field] = _("این مبلغ برای نوع معامله انتخاب‌شده باید خالی باشد.")
        if errors:
            raise ValidationError(errors)

    @track_save("file", FILE_FIELDS)
    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            update_fields = frozenset(update_fields)
            if not update_fields:
                return
        using = kwargs.get("using") or self._state.db or "default"
        with transaction.atomic(using=using):
            stored = None
            if not self._state.adding:
                stored = type(self).objects.using(using).select_for_update().get(pk=self.pk)
            effective = self
            if stored is not None and update_fields is not None:
                effective = stored
                for field in self._meta.concrete_fields:
                    if {field.name, field.attname} & update_fields:
                        setattr(effective, field.attname, getattr(self, field.attname))
            if stored is not None and update_fields is not None and "total_floors" in update_fields:
                self.validate_explicit_floors(self.total_floors)
            if stored is not None and update_fields is not None and "area" in update_fields:
                try:
                    validate_area(self._meta.get_field("area").clean(self.area, self))
                except ValidationError as error:
                    raise ValidationError({"area": error.messages}) from error
            if stored is not None:
                for name in AMENITIES:
                    count = f"{name}_count"
                    if update_fields is not None and name in update_fields and count not in update_fields and getattr(self, name) is not True:
                        setattr(effective, count, None)
                        setattr(self, count, None)
                        update_fields = update_fields | {count}
                    elif (update_fields is None and getattr(stored, name) is True and getattr(self, name) is not True
                          and getattr(self, count) == getattr(stored, count)):
                        setattr(self, count, None)
            effective.full_clean()
            self.price_per_square_meter = effective.price_per_square_meter
            if update_fields is not None:
                kwargs["update_fields"] = update_fields | {"price_per_square_meter"}
            return super().save(*args, **kwargs)

    def validate_explicit_floors(self, value):
        # Check even unchanged legacy values when the write explicitly includes this field.
        try:
            floors = self._meta.get_field("total_floors").to_python(value)
            validate_total_floors(floors)
        except ValidationError as error:
            raise ValidationError({"total_floors": error.messages}) from error

    def __str__(self):
        return self.code


class PropertyFileValuableReason(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, verbose_name=_("شناسه"))
    property_file = models.ForeignKey(PropertyFile, on_delete=models.CASCADE, related_name="valuable_reasons", verbose_name=_("فایل ملکی"))
    sort_order = models.PositiveIntegerField(default=0, verbose_name=_("ترتیب نمایش"))
    reason = models.CharField(max_length=150, verbose_name=_("دلیل ارزشمندی"))

    class Meta:
        ordering = ["sort_order", "id"]
        verbose_name = _("دلیل ارزشمندی فایل")
        verbose_name_plural = _("دلایل ارزشمندی فایل")
        constraints = [models.UniqueConstraint(fields=["property_file", "reason"], name="pf_unique_valuable_reason")]

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class PropertyFileImage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, verbose_name=_("شناسه"))
    property_file = models.ForeignKey(PropertyFile, on_delete=models.CASCADE, related_name="images", verbose_name=_("فایل ملکی"))
    reference = models.CharField(max_length=2048, verbose_name=_("نشانی یا مرجع تصویر"))
    sort_order = models.PositiveIntegerField(default=0, validators=[NONNEGATIVE], verbose_name=_("ترتیب نمایش"))
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("تاریخ ایجاد"))

    class Meta:
        verbose_name = _("تصویر فایل")
        verbose_name_plural = _("تصاویر فایل")
        ordering = ["sort_order", "created_at", "id"]
        constraints = [models.CheckConstraint(condition=models.Q(sort_order__gte=0), name="pf_image_order_nonnegative", violation_error_message=_("ترتیب تصویر نمی‌تواند منفی باشد."))]

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)
