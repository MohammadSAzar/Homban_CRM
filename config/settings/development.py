from .base import *


DEBUG = True
SESSION_COOKIE_NAME = "homban_dev_session"
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_NAME = "homban_dev_csrf"
CSRF_COOKIE_SECURE = False
CUSTOMER_ALLOW_WORKSPACE_HEADER = True

ALLOWED_HOSTS = [
    "127.0.0.1",
    "localhost",
]

DATABASES["default"]["TEST"] = {
    "NAME": "test_homban_db",
}
