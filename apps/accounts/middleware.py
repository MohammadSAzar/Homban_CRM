from django.utils.cache import patch_cache_control, patch_vary_headers


class AuthenticationNoStoreMiddleware:
    """Include errors as well as successful authentication responses."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith("/api/v1/auth/"):
            patch_cache_control(response, no_store=True, private=True)
            patch_vary_headers(response, ("Cookie", "Authorization"))
        return response
