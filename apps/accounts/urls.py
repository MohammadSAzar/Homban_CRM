from django.urls import path

from .views import CurrentUserView, CustomerLoginView, CustomerRefreshView
from .session_views import SessionActivityView, SessionCSRFView, SessionLoginView, SessionLogoutView

app_name = "accounts"

urlpatterns = [
    path("session/csrf/", SessionCSRFView.as_view(), name="session-csrf"),
    path("session/login/", SessionLoginView.as_view(), name="session-login"),
    path("session/logout/", SessionLogoutView.as_view(), name="session-logout"),
    path("session/activity/", SessionActivityView.as_view(), name="session-activity"),
    path("login/", CustomerLoginView.as_view(), name="login"),
    path("refresh/", CustomerRefreshView.as_view(), name="refresh"),
    path("me/", CurrentUserView.as_view(), name="me"),
]
