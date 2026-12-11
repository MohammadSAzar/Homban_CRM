"""Deterministic MySQL logout/renewal overlap; not a timing-based denial test."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from django.conf import settings
from django.contrib.sessions.backends.base import UpdateError
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.db import connection, connections, transaction
from rest_framework.test import APIClient

from .test_browser_sessions import ROOT, browser_world, logged_browser

pytestmark = pytest.mark.django_db(transaction=True)


class RollbackRequested(Exception):
    pass


@pytest.mark.parametrize("logout_first", [True, False])
@pytest.mark.parametrize("rollback_first", [True, False])
def test_logout_activity_serialization(logged_browser, logout_first, rollback_first):
    assert connection.vendor == "mysql", "Session overlap proof requires MySQL"
    client, token = logged_browser
    key = client.cookies[settings.SESSION_COOKIE_NAME].value
    acquired, attempted = Event(), Event()
    paths = ["session/logout/", "session/activity/"]
    if not logout_first:
        paths.reverse()

    def worker(index):
        db = connections["default"]
        seen = False

        def intercept(execute, sql, params, many, context):
            nonlocal seen
            if not seen and "django_session" in sql and "FOR UPDATE" in sql.upper():
                seen = True
                if index == 0:
                    result = execute(sql, params, many, context)
                    acquired.set()
                    assert attempted.wait(10), "second request did not attempt session lock"
                    return result
                assert acquired.wait(10), "first request did not acquire session lock"
                attempted.set()
            return execute(sql, params, many, context)

        try:
            db.ensure_connection()
            with db.cursor() as cursor:
                cursor.execute("SELECT CONNECTION_ID(), @@SESSION.transaction_isolation")
                identity, isolation = cursor.fetchone()
                assert isolation.upper().replace("-", " ") == "READ COMMITTED"
                cursor.execute("SET SESSION innodb_lock_wait_timeout = 10")
            local = APIClient(enforce_csrf_checks=True)
            local.cookies = client.cookies.copy()
            if index == 1:
                assert acquired.wait(10)
            with db.execute_wrapper(intercept):
                if index == 0 and rollback_first:
                    with pytest.raises(RollbackRequested):
                        with transaction.atomic():
                            response = local.post(ROOT + paths[index], {}, format="json", HTTP_X_CSRFTOKEN=token)
                            assert response.status_code == 204
                            raise RollbackRequested()
                else:
                    response = local.post(ROOT + paths[index], {}, format="json", HTTP_X_CSRFTOKEN=token)
            assert seen
            return identity, response.status_code
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(worker, index) for index in (0, 1)]
        results = [future.result(timeout=30) for future in futures]
    assert results[0][0] != results[1][0]
    assert results[0][1] == 204
    assert results[1][1] == (401 if logout_first and not rollback_first else 204)
    survives = logout_first and rollback_first
    assert Session.objects.filter(pk=key).exists() is survives
    assert client.get(ROOT + "me/").status_code == (200 if survives else 401)


def test_stale_django_session_save_cannot_resurrect_logout(logged_browser):
    client, token = logged_browser
    key = client.cookies[settings.SESSION_COOKIE_NAME].value
    stale = SessionStore(key)
    assert stale.items()  # Load before logout, as a concurrent request would.
    assert client.post(ROOT + "session/logout/", {}, format="json", HTTP_X_CSRFTOKEN=token).status_code == 204
    stale["irrelevant"] = "late writer"
    with pytest.raises(UpdateError):
        stale.save()
    assert not Session.objects.filter(pk=key).exists()
