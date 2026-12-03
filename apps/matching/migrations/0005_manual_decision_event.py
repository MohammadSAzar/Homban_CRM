from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("matching", "0004_collaboration_request")]

    operations = [
        migrations.AddField(
            model_name="matchrecommendation",
            name="manual_decision_event",
            field=models.PositiveBigIntegerField(
                null=True, blank=True, default=None, editable=False,
                verbose_name="مرز رویداد تصمیم دستی",
            ),
        ),
    ]
