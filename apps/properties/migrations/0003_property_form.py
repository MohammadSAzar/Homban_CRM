from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import migrations, models
from django.utils.translation import gettext_lazy as _


class Migration(migrations.Migration):
    dependencies = [("properties", "0002_canonical_completeness")]
    operations = [
        migrations.RemoveConstraint("propertyfile", "pf_unit_floor_nonnegative"),
        migrations.AlterField("propertyfile", "unit_floor", models.IntegerField(null=True, blank=True, validators=[MinValueValidator(-2), MaxValueValidator(65535)], verbose_name=_("طبقه واحد"))),
        migrations.AddField("propertyfile", "never_occupied", models.BooleanField(null=True, blank=True, verbose_name=_("کلید نخورده"))),
        migrations.AddField("propertyfile", "parking_count", models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1)], verbose_name=_("تعداد پارکینگ"))),
        migrations.AddField("propertyfile", "storage_count", models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1)], verbose_name=_("تعداد انباری"))),
        migrations.AddField("propertyfile", "elevator_count", models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1)], verbose_name=_("تعداد آسانسور"))),
        migrations.AddField("propertyfile", "balcony_count", models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1)], verbose_name=_("تعداد بالکن"))),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(condition=models.Q(unit_floor__range=(-2, 65535)), name="pf_unit_floor_range")),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
                condition=models.Q(parking_count__isnull=True) |
                models.Q(parking__isnull=False, parking=True, parking_count__gte=1),
                name="pf_parking_count_valid",
            )),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
                condition=models.Q(storage_count__isnull=True) |
                models.Q(storage__isnull=False, storage=True, storage_count__gte=1),
                name="pf_storage_count_valid",
            )),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
                condition=models.Q(elevator_count__isnull=True) |
                models.Q(elevator__isnull=False, elevator=True, elevator_count__gte=1),
                name="pf_elevator_count_valid",
            )),
        migrations.AddConstraint("propertyfile", models.CheckConstraint(
                condition=models.Q(balcony_count__isnull=True) |
                models.Q(balcony__isnull=False, balcony=True, balcony_count__gte=1),
                name="pf_balcony_count_valid",
            )),
    ]
