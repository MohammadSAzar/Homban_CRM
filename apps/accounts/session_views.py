"""Additive browser-only endpoints; existing JWT endpoints keep their contract."""
from django.middleware.csrf import get_token
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .browser_sessions import (
    authenticate_browser, enforce_csrf, initialize_browser_session,
    logout_browser_session, renew_browser_session,
)
from .serializers import authenticate_customer
from .user_serializers import StrictInputSerializer


class BrowserOnlyAuthentication(BaseAuthentication):
    def authenticate(self, request):
        if "HTTP_AUTHORIZATION" in request.META:
            raise AuthenticationFailed(_("برای این درخواست از نشست مرورگر استفاده کنید."))
        return authenticate_browser(request)

    def authenticate_header(self, request):
        return 'Session realm="customer"'


class SessionCredentials(StrictInputSerializer):
    username = serializers.CharField(label=_("نام کاربری"))
    password = serializers.CharField(trim_whitespace=False, write_only=True, label=_("رمز عبور"))


class SessionCSRFView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrf_token": get_token(request._request)})


class SessionLoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get_authenticate_header(self, request):
        return 'Session realm="customer"'

    def post(self, request):
        enforce_csrf(request)  # Mandatory even for anonymous users.
        data = SessionCredentials(data=request.data)
        data.is_valid(raise_exception=True)
        user = authenticate_customer(request, **data.validated_data)
        initialize_browser_session(request._request, user)
        # Django rotates CSRF on login. Return the new masked token.
        return Response({"csrf_token": get_token(request._request)})


class SessionLogoutView(APIView):
    authentication_classes = [BrowserOnlyAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        data = StrictInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        logout_browser_session(request._request)
        return Response(status=204)


class SessionActivityView(APIView):
    authentication_classes = [BrowserOnlyAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        data = StrictInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        renew_browser_session(request._request)
        return Response(status=204)
