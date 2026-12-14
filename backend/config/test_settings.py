from .settings import *


DEBUG = True
SECRET_KEY = "careermatch-test-key-that-is-not-used-outside-tests"
ALLOWED_HOSTS = ["testserver", "localhost"]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}
MEDIA_ROOT = BASE_DIR / "test-media"
