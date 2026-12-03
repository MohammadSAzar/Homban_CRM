"""Server/worker startup defaults to production before Celery is imported.

Explicit DJANGO_SETTINGS_MODULE always wins. manage.py sets its local development
default before importing this package; pytest likewise selects its settings first.
No entry point should change settings after Django has initialized.
"""
import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")

from .celery import app as celery_app

__all__ = ("celery_app",)
