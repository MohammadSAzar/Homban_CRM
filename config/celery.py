from celery import Celery

# config.__init__ owns the default; explicit process settings remain authoritative.
app = Celery("homban")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
