from django.core.wsgi import get_wsgi_application

# config.__init__ selects the default before this module or Celery loads.

application = get_wsgi_application()
