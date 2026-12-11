"""Browser sessions: real middleware/CSRF, no external services."""
from datetime import timedelta

import pytest
from django.conf import settings
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.browser_sessions import MARKER
from apps.accounts.models import User
from apps.organizations.models import Workspace

pytestmark = pytest.mark.django_db
ROOT = "/api/v1/auth/"
PASSWORD = "Browser-test-password!"


@pytest.fixture
def browser_world(settings):
    settings.CUSTOMER_WORKSPACE_HOSTS = {"testserver": "browser"}
    settings.CUSTOMER_ALLOW_WORKSPACE_HEADER = False
    workspace = Workspace.objects.create(name="Browser", slug="browser", workspace_mode="personal")
    user = User.objects.create_user(username="advisor", password=PASSWORD,
                                   workspace=workspace, role="consultant")
    return workspace, user


def browser_login(client, username="advisor", password=PASSWORD):
    csrf = client.get(ROOT + "session/csrf/")
    assert csrf.status_code == 200
    return client.post(ROOT + "session/login/", {"username": username, "password": password},
                       format="json", HTTP_X_CSRFTOKEN=csrf.data["csrf_token"])


@pytest.fixture
def logged_browser(browser_world):
    client = APIClient(enforce_csrf_checks=True)
    response = browser_login(client)
    assert response.status_code == 200
    return client, response.data["csrf_token"]


def test_login_persistent_cookie_and_current_user(browser_world, logged_browser):
    client, _token = logged_browser
    cookie = client.cookies[settings.SESSION_COOKIE_NAME]
    assert cookie["httponly"] and cookie["samesite"] == "Lax"
    assert cookie["path"] == "/" and not cookie["domain"]
    assert cookie["expires"] and int(cookie["max-age"]) > 0
    restarted = APIClient(enforce_csrf_checks=True)
    restarted.cookies = client.cookies.copy()
    response = restarted.get(ROOT + "me/")
    assert response.status_code == 200
    assert response.data["id"] == str(browser_world[1].pk)
    assert response.data["workspace_id"] == str(browser_world[0].pk)
    assert "no-store" in response["Cache-Control"]


@pytest.mark.parametrize("username,password", [("advisor", "wrong"), ("missing", PASSWORD)])
def test_failed_credentials(browser_world, username, password):
    client = APIClient(enforce_csrf_checks=True)
    response = browser_login(client, username, password)
    assert response.status_code == 401
    assert "no-store" in response["Cache-Control"]
    assert not Session.objects.exists()


@pytest.mark.parametrize("inactive", ["user", "workspace"])
def test_login_rejects_inactive_membership(browser_world, inactive):
    workspace, user = browser_world
    model, pk = (User, user.pk) if inactive == "user" else (Workspace, workspace.pk)
    model.objects.filter(pk=pk).update(is_active=False)
    assert browser_login(APIClient(enforce_csrf_checks=True)).status_code == 401
    assert not Session.objects.exists()


def test_login_scopes_duplicate_usernames(browser_world, settings):
    other = Workspace.objects.create(name="Other", slug="other", workspace_mode="personal")
    User.objects.create_user(username="advisor", password="Other-password!",
                             workspace=other, role="consultant")
    settings.ALLOWED_HOSTS = ["testserver", "other.example"]
    settings.CUSTOMER_WORKSPACE_HOSTS = {"testserver": "browser", "other.example": "other"}
    client = APIClient(enforce_csrf_checks=True, HTTP_HOST="other.example")
    assert browser_login(client).status_code == 401
    assert browser_login(client, password="Other-password!").status_code == 200
    assert client.get(ROOT + "me/").data["workspace_id"] == str(other.pk)


def test_anonymous_login_requires_csrf(browser_world):
    response = APIClient(enforce_csrf_checks=True).post(
        ROOT + "session/login/", {"username": "advisor", "password": PASSWORD})
    assert response.status_code == 403
    assert "no-store" in response["Cache-Control"]
    assert not Session.objects.exists()


@pytest.mark.parametrize("path", ["session/logout/", "session/activity/", "me/"])
def test_unsafe_session_requests_require_csrf(logged_browser, path):
    client, token = logged_browser
    assert client.post(ROOT + path, {}, format="json").status_code == 403
    assert client.post(ROOT + path, {}, format="json", HTTP_X_CSRFTOKEN=token,
                       HTTP_ORIGIN="https://foreign.example").status_code == 403


def test_logout_revokes_cookie_reuse(logged_browser):
    client, token = logged_browser
    old_key = client.cookies[settings.SESSION_COOKIE_NAME].value
    assert client.post(ROOT + "session/logout/", {}, format="json",
                       HTTP_X_CSRFTOKEN=token).status_code == 204
    assert not Session.objects.filter(pk=old_key).exists()
    client.cookies[settings.SESSION_COOKIE_NAME] = old_key
    assert client.get(ROOT + "me/").status_code == 401
    assert client.post(ROOT + "session/activity/", {}, format="json",
                       HTTP_X_CSRFTOKEN=token).status_code == 401


def test_admin_session_not_customer_session(browser_world):
    admin = User.objects.create_user(username="internal", password=PASSWORD,
                                    workspace=None, is_staff=True, is_superuser=True)
    client = APIClient(enforce_csrf_checks=True)
    client.force_login(admin, backend="apps.accounts.backends.WorkspaceIdentityBackend")
    assert client.get(ROOT + "me/").status_code == 401
    assert client.get("/admin/").status_code == 200


def test_customer_staff_flags_do_not_open_django_admin(browser_world, logged_browser):
    User.objects.filter(pk=browser_world[1].pk).update(is_staff=True, is_superuser=True)
    client, _ = logged_browser
    assert client.get(ROOT + "me/").status_code == 200
    response = client.get("/admin/")
    assert response.status_code == 302 and "/admin/login/" in response["Location"]


@pytest.mark.parametrize("change", ["user", "workspace", "membership", "password"])
def test_current_state_invalidates_access(browser_world, logged_browser, change):
    workspace, user = browser_world
    if change == "user":
        User.objects.filter(pk=user.pk).update(is_active=False)
    elif change == "workspace":
        Workspace.objects.filter(pk=workspace.pk).update(is_active=False)
    elif change == "membership":
        other = Workspace.objects.create(name="Other", slug="other", workspace_mode="personal")
        User.objects.filter(pk=user.pk).update(workspace=other)
    else:
        user.set_password("Changed-password!")
        user.save(update_fields=["password"])
    assert logged_browser[0].get(ROOT + "me/").status_code == 401


def test_host_binding_and_conflicting_header(browser_world, logged_browser, settings):
    Workspace.objects.create(name="Other", slug="other", workspace_mode="personal")
    settings.ALLOWED_HOSTS = ["testserver", "other.example"]
    settings.CUSTOMER_WORKSPACE_HOSTS = {"testserver": "browser", "other.example": "other"}
    client, _ = logged_browser
    assert client.get(ROOT + "me/", HTTP_HOST="other.example").status_code == 401
    assert client.get(ROOT + "me/", HTTP_X_WORKSPACE_SLUG="other").status_code == 401


def test_development_header_remains_bound(browser_world, settings):
    settings.CUSTOMER_WORKSPACE_HOSTS = {}
    settings.CUSTOMER_ALLOW_WORKSPACE_HEADER = True
    client = APIClient(enforce_csrf_checks=True, HTTP_X_WORKSPACE_SLUG="browser")
    assert browser_login(client).status_code == 200
    assert client.get(ROOT + "me/").status_code == 200
    Workspace.objects.create(name="Other", slug="other", workspace_mode="personal")
    assert client.get(ROOT + "me/", HTTP_X_WORKSPACE_SLUG="other").status_code == 401


def test_jwt_precedence_and_no_cookie_fallback(logged_browser):
    client, _ = logged_browser
    jwt = client.post(ROOT + "login/", {"username": "advisor", "password": PASSWORD}, format="json")
    assert jwt.status_code == 200 and set(jwt.data) == {"access", "refresh"}
    assert client.get(ROOT + "me/", HTTP_AUTHORIZATION="Bearer invalid").status_code == 401
    assert client.get(ROOT + "me/", HTTP_AUTHORIZATION="Basic invalid").status_code == 401
    bearer = APIClient()
    bearer.credentials(HTTP_AUTHORIZATION="Bearer " + jwt.data["access"])
    assert bearer.get(ROOT + "me/").status_code == 200
    rotated = bearer.post(ROOT + "refresh/", {"refresh": jwt.data["refresh"]})
    assert rotated.status_code == 200
    assert bearer.post(ROOT + "refresh/", {"refresh": jwt.data["refresh"]}).status_code == 401


def test_polling_never_renews_idle(logged_browser, monkeypatch):
    client, _ = logged_browser
    key = client.cookies[settings.SESSION_COOKIE_NAME].value
    original = Session.objects.get(pk=key).session_data
    now = timezone.now()
    monkeypatch.setattr("apps.accounts.browser_sessions.timezone.now", lambda: now + timedelta(days=6))
    assert client.get(ROOT + "me/").status_code == 200
    assert Session.objects.get(pk=key).session_data == original
    monkeypatch.setattr("apps.accounts.browser_sessions.timezone.now", lambda: now + timedelta(days=7))
    assert client.get(ROOT + "me/").status_code == 401


def test_foreground_renewal_never_extends_absolute_limit(logged_browser, monkeypatch):
    client, token = logged_browser
    key = client.cookies[settings.SESSION_COOKIE_NAME].value
    deadline = Session.objects.get(pk=key).expire_date
    now = timezone.now()
    for day in (6, 12, 18, 24, 29):
        monkeypatch.setattr("apps.accounts.browser_sessions.timezone.now", lambda day=day: now + timedelta(days=day))
        assert client.post(ROOT + "session/activity/", {}, format="json",
                           HTTP_X_CSRFTOKEN=token).status_code == 204
        assert Session.objects.get(pk=key).expire_date == deadline
    monkeypatch.setattr("apps.accounts.browser_sessions.timezone.now", lambda: now + timedelta(days=30))
    assert client.get(ROOT + "me/").status_code == 401


def test_login_rotates_identifier_and_csrf(logged_browser):
    client, old_token = logged_browser
    old_key = client.cookies[settings.SESSION_COOKIE_NAME].value
    assert browser_login(client).status_code == 200
    assert client.cookies[settings.SESSION_COOKIE_NAME].value != old_key
    assert not Session.objects.filter(pk=old_key).exists()
    assert client.post(ROOT + "session/activity/", {}, format="json",
                       HTTP_X_CSRFTOKEN=old_token).status_code == 403


def test_production_cookie_flags(browser_world, settings):
    settings.SESSION_COOKIE_NAME = "__Host-homban_session"
    settings.CSRF_COOKIE_NAME = "__Host-homban_csrf"
    settings.SESSION_COOKIE_SECURE = settings.CSRF_COOKIE_SECURE = True
    client = APIClient(enforce_csrf_checks=True)
    token = client.get(ROOT + "session/csrf/", secure=True).data["csrf_token"]
    response = client.post(ROOT + "session/login/", {"username": "advisor", "password": PASSWORD},
                           format="json", secure=True, HTTP_X_CSRFTOKEN=token,
                           HTTP_REFERER="https://testserver/")
    assert response.status_code == 200
    for name in (settings.SESSION_COOKIE_NAME, settings.CSRF_COOKIE_NAME):
        cookie = response.cookies[name]
        assert cookie["secure"] and cookie["httponly"]
        assert not cookie["domain"] and cookie["path"] == "/"


def test_strict_login_and_activity_payloads(browser_world, logged_browser):
    client, token = logged_browser
    for path in ("session/activity/", "session/logout/"):
        assert client.post(ROOT + path, {"workspace_id": "foreign"}, format="json",
                           HTTP_X_CSRFTOKEN=token).status_code == 400
    assert client.post(ROOT + "session/login/", {"username": "advisor", "password": PASSWORD,
                       "workspace_id": "foreign"}, format="json", HTTP_X_CSRFTOKEN=token).status_code == 400


def test_legacy_or_malformed_session_is_denied(logged_browser):
    client, _ = logged_browser
    store = SessionStore(client.cookies[settings.SESSION_COOKIE_NAME].value)
    store[MARKER] = {"workspace": "invalid", "started": "bad", "active": None}
    store.save()
    assert client.get(ROOT + "me/").status_code == 401
