"""Cold-process startup contracts; no database, broker, worker or server needed."""
import os
from pathlib import Path
import subprocess
import sys
import textwrap

import pytest


ROOT = Path(__file__).resolve().parents[2]
PRODUCTION = "config.settings.production"
DEVELOPMENT = "config.settings.development"

# Installed libraries are available, but local .env and inherited credentials are not.
PRELUDE = """
import os
import socket
import dotenv
dotenv.load_dotenv = lambda *args, **kwargs: False

def forbidden(*args, **kwargs):
    raise AssertionError('Startup attempted external I/O')

socket.socket.connect = forbidden
socket.socket.connect_ex = forbidden
socket.create_connection = forbidden
from django.db.backends.base.base import BaseDatabaseWrapper
BaseDatabaseWrapper.ensure_connection = forbidden
"""


def cold_process(source, *, module=None, missing=None):
    env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP") if key in os.environ}
    env.update({
        "DJANGO_SECRET_KEY": "startup-test-only-not-a-real-secret-" * 2,
        "DB_NAME": "unused_startup_test", "DB_USER": "unused", "DB_PASSWORD": "unused",
        "DB_HOST": "127.0.0.1", "DB_PORT": "3306",
        "CELERY_BROKER_URL": "memory://",
        "CHAT_REDIS_URL": "redis://127.0.0.1:6379/15",
        "PYTHONDONTWRITEBYTECODE": "1",
    })
    if module is not None:
        env["DJANGO_SETTINGS_MODULE"] = module
    if missing:
        env.pop(missing)
    result = subprocess.run(
        [sys.executable, "-B", "-c", PRELUDE + textwrap.dedent(source)],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize("entry", ["config.asgi", "config.wsgi"])
@pytest.mark.parametrize("module", [None, PRODUCTION, DEVELOPMENT])
def test_cold_server_settings_and_application(entry, module):
    expected = module or PRODUCTION
    cold_process(f"""
        import importlib
        entry = importlib.import_module({entry!r})
        from django.conf import settings
        assert os.environ['DJANGO_SETTINGS_MODULE'] == {expected!r}
        assert settings.SETTINGS_MODULE == {expected!r}
        assert settings.DEBUG is {expected == DEVELOPMENT!r}
        assert callable(entry.application)
        if {entry!r} == 'config.asgi':
            assert set(entry.application.application_mapping) == {{'http', 'websocket'}}
    """, module=module)


@pytest.mark.parametrize("module", [None, PRODUCTION, DEVELOPMENT])
def test_cold_celery_preserves_settings_and_discovers_matching_tasks(module):
    expected = module or PRODUCTION
    cold_process(f"""
        import config
        from config.celery import app
        assert config.celery_app is app
        assert os.environ['DJANGO_SETTINGS_MODULE'] == {expected!r}
        import django
        django.setup()
        app.autodiscover_tasks(force=True)
        assert 'apps.matching.tasks.generate_recommendations' in app.tasks
        assert 'apps.matching.tasks.recover_recommendations' in app.tasks
        from django.conf import settings
        assert settings.SETTINGS_MODULE == {expected!r}
        assert app.conf.broker_url == 'memory://'
    """, module=module)


@pytest.mark.parametrize("module", [None, PRODUCTION, DEVELOPMENT])
def test_manage_default_precedes_config_without_executing_a_command(module):
    expected = module or DEVELOPMENT
    cold_process(f"""
        import runpy
        from unittest.mock import patch
        def capture(argv):
            assert os.environ['DJANGO_SETTINGS_MODULE'] == {expected!r}
            import config
            assert os.environ['DJANGO_SETTINGS_MODULE'] == {expected!r}
        with patch('django.core.management.execute_from_command_line', side_effect=capture) as execute:
            runpy.run_path('manage.py', run_name='__main__')
            execute.assert_called_once()
    """, module=module)


@pytest.mark.parametrize("entry", ["config.asgi", "config.wsgi"])
@pytest.mark.parametrize("module", [None, PRODUCTION])
@pytest.mark.parametrize("missing", ["DJANGO_SECRET_KEY", "DB_NAME"])
def test_missing_production_configuration_fails_without_development_fallback(entry, module, missing):
    cold_process(f"""
        import importlib
        import sys
        try:
            importlib.import_module({entry!r})
        except KeyError as error:
            assert error.args == ({missing!r},)
        else:
            raise AssertionError('Missing required configuration did not fail startup')
        assert os.environ['DJANGO_SETTINGS_MODULE'] == 'config.settings.production'
        assert 'config.settings.development' not in sys.modules
    """, module=module, missing=missing)
