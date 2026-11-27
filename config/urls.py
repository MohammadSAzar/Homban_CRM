"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import include, path
from apps.accounts.user_views import UserDetailView, UserListCreateView

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/v1/auth/', include('apps.accounts.urls')),
    path('api/v1/', include('apps.locations.urls')),
    path('api/v1/', include('apps.organizations.urls')),
    path('api/v1/', include('apps.staging.urls')),
    path('api/v1/', include('apps.imports.urls')),
    path('api/v1/', include('apps.ranges.urls')),
    path('api/v1/', include('apps.properties.urls')),
    path('api/v1/', include('apps.customers.urls')),
    path('api/v1/', include('apps.matching.urls')),
    path('api/v1/', include('apps.tasks.urls')),
    path('api/v1/', include('apps.notifications.urls')),
    path('api/v1/', include('apps.chat.urls')),
    path('api/v1/users/', UserListCreateView.as_view(), name='user-list'),
    path('api/v1/users/<uuid:pk>/', UserDetailView.as_view(), name='user-detail'),
]
