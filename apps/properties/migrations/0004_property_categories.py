from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import migrations, models
from django.utils.translation import gettext_lazy as _

from apps.properties.models import validate_quantity

NEVER_OCCUPIED = -1
OVER_THREE = -1
AMENITIES = ("parking", "storage", "elevator", "balcony")


def convert_age(apps, schema_editor):
    files = apps.get_model("properties", "PropertyFile").objects.using(schema_editor.connection.alias)
    files.filter(never_occupied=True).update(building_age=NEVER_OCCUPIED)


def restore_category(apps, schema_editor):
    # The former numeric age and false/unknown distinction cannot be recovered.
    files = apps.get_model("properties", "PropertyFile").objects.using(schema_editor.connection.alias)
    files.filter(building_age=NEVER_OCCUPIED).update(building_age=None, never_occupied=True)


def check_reverse(apps, schema_editor):
    files = apps.get_model("properties", "PropertyFile").objects.using(schema_editor.connection.alias)
    if any(files.filter(**{f"{name}_count": OVER_THREE}).exists() for name in AMENITIES):
        raise RuntimeError("Cannot represent lower-bound quantities in 0003.")


class Migration(migrations.Migration):
    dependencies = [("properties", "0003_property_form")]
    operations = [
        migrations.RemoveConstraint("propertyfile", "pf_building_age_nonnegative"),
        migrations.AlterField("propertyfile", "building_age", models.IntegerField(null=True, blank=True, validators=[MinValueValidator(NEVER_OCCUPIED), MaxValueValidator(65535)], verbose_name=_("سن بنا (سال)"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(condition=models.Q(building_age__range=(NEVER_OCCUPIED, 65535)), name="pf_building_age_range")),
        migrations.RunPython(convert_age, restore_category),
        migrations.RemoveField("propertyfile", "never_occupied"),
        migrations.AddField("propertyfilevaluablereason", "sort_order",
                            models.PositiveIntegerField(default=0, verbose_name=_("ترتیب نمایش"))),
        migrations.AlterModelOptions("propertyfilevaluablereason", options={
            "ordering": ["sort_order", "id"], "verbose_name": "دلیل ارزشمندی فایل",
            "verbose_name_plural": "دلایل ارزشمندی فایل",
        }),
        migrations.RemoveConstraint("propertyfile", "pf_parking_count_valid"),
        migrations.AlterField("propertyfile", "parking_count", models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد پارکینگ"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
            condition=models.Q(parking_count__isnull=True) | (
                    models.Q(parking__isnull=False, parking=True) &
                    (models.Q(parking_count=OVER_THREE) | models.Q(parking_count__range=(1, 65535)))
                ),
            name="pf_parking_count_valid",
        )),
        migrations.RemoveConstraint("propertyfile", "pf_storage_count_valid"),
        migrations.AlterField("propertyfile", "storage_count", models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد انباری"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
            condition=models.Q(storage_count__isnull=True) | (
                    models.Q(storage__isnull=False, storage=True) &
                    (models.Q(storage_count=OVER_THREE) | models.Q(storage_count__range=(1, 65535)))
                ),
            name="pf_storage_count_valid",
        )),
        migrations.RemoveConstraint("propertyfile", "pf_elevator_count_valid"),
        migrations.AlterField("propertyfile", "elevator_count", models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد آسانسور"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
            condition=models.Q(elevator_count__isnull=True) | (
                    models.Q(elevator__isnull=False, elevator=True) &
                    (models.Q(elevator_count=OVER_THREE) | models.Q(elevator_count__range=(1, 65535)))
                ),
            name="pf_elevator_count_valid",
        )),
        migrations.RemoveConstraint("propertyfile", "pf_balcony_count_valid"),
        migrations.AlterField("propertyfile", "balcony_count", models.IntegerField(null=True, blank=True, validators=[validate_quantity], verbose_name=_("تعداد بالکن"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
            condition=models.Q(balcony_count__isnull=True) | (
                    models.Q(balcony__isnull=False, balcony=True) &
                    (models.Q(balcony_count=OVER_THREE) | models.Q(balcony_count__range=(1, 65535)))
                ),
            name="pf_balcony_count_valid",
        )),
        migrations.RunPython(migrations.RunPython.noop, check_reverse),
    ]
