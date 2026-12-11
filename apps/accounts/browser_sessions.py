"""Workspace-bound customer sessions using Django's existing database table.

Only explicit foreground activity renews idle time. The cookie/database expiry
is the fixed absolute deadline; ordinary requests never save or renew sessions.
"""
import math
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import (
    BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY, get_user_model,
)
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.authentication import SessionAuthentication

from .authentication import customer_can_authenticate
from .workspace_context import resolve_customer_workspace

MARKER = "customer_browser"
BACKEND = "apps.accounts.backends.WorkspaceIdentityBackend"


def denied():
    return AuthenticationFailed(_("نشست معتبر نیست یا منقضی شده است. دوباره وارد شوید."))


def enforce_csrf(request):
    # DRF's check also validates Origin/Referer. Do not expose its English reason.
    try:
        SessionAuthentication().enforce_csrf(request)
    except PermissionDenied:
        raise PermissionDenied(_("اعتبار درخواست تأیید نشد. صفحه را تازه‌سازی کنید.")) from None


def session_row(request, *, lock=False):
    key = request.COOKIES.get(settings.SESSION_COOKIE_NAME)
    if not key:
        raise denied()
    query = Session.objects
    if lock:
        query = query.select_for_update()
    try:
        return query.get(session_key=key)
    except Session.DoesNotExist:
        raise denied() from None


def validate_row(request, row):
    data = row.get_decoded()
    state = data.get(MARKER)
    now = timezone.now()
    if not isinstance(state, dict) or data.get(BACKEND_SESSION_KEY) != BACKEND:
        raise denied()
    started, active = state.get("started"), state.get("active")
    if any(type(value) not in (int, float) or not math.isfinite(value)
           for value in (started, active)):
        raise denied()
    timestamp = now.timestamp()
    if (row.expire_date <= now or not started <= active <= timestamp
            or timestamp - started >= settings.CUSTOMER_SESSION_ABSOLUTE_SECONDS
            or timestamp - active >= settings.CUSTOMER_SESSION_IDLE_SECONDS):
        raise denied()
    try:
        user = get_user_model().objects.select_related("workspace").get(pk=data.get(SESSION_KEY))
    except (get_user_model().DoesNotExist, ValidationError, ValueError, TypeError):
        raise denied() from None
    if (not customer_can_authenticate(user)
            or state.get("workspace") != str(user.workspace_id)):
        raise denied()
    # Preserve Django password-change invalidation, including configured key rotation.
    stored_hash = data.get(HASH_SESSION_KEY)
    if not isinstance(stored_hash, str) or not any(
        constant_time_compare(stored_hash, value)
        for value in (user.get_session_auth_hash(), *user.get_session_auth_fallback_hash())
    ):
        raise denied()
    workspace = resolve_customer_workspace(request)
    if workspace.pk != user.workspace_id:
        raise denied()
    return user, data


def authenticate_browser(request):
    if not request.COOKIES.get(settings.SESSION_COOKIE_NAME):
        return None
    user, _data = validate_row(request, session_row(request))
    enforce_csrf(request)
    return user, None


def initialize_browser_session(request, user):
    """Called after credential validation; never retain an old session identifier."""
    from django.contrib.auth import login
    request.session.flush()
    login(request, user, backend=BACKEND)
    now = timezone.now()
    request.session[MARKER] = {
        "workspace": str(user.workspace_id),
        "started": now.timestamp(), "active": now.timestamp(),
    }
    request.session.set_expiry(now + timedelta(seconds=settings.CUSTOMER_SESSION_ABSOLUTE_SECONDS))
    request.session.save()


@transaction.atomic
def renew_browser_session(request):
    row = session_row(request, lock=True)
    _user, data = validate_row(request, row)
    data[MARKER]["active"] = timezone.now().timestamp()
    # Never use a stale request.session cache, never INSERT, never move the
    # absolute deadline. Logout uses this same row lock.
    row.session_data = request.session.encode(data)
    row.save(update_fields=["session_data"])


@transaction.atomic
def logout_browser_session(request):
    from django.contrib.auth import logout
    row = session_row(request, lock=True)
    validate_row(request, row)
    row.delete()
    logout(request)
