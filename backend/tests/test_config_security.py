import pytest
from pydantic import ValidationError

from app.core.config import Settings


@pytest.mark.parametrize(
    "secret",
    [
        "change-this-in-production",
        "replace-with-a-random-secret-at-least-32-characters",
        "short",
    ],
)
def test_settings_reject_unsafe_jwt_secrets(secret):
    with pytest.raises(ValidationError):
        Settings(secret_key=secret)


def test_settings_accept_random_jwt_secret():
    settings = Settings(secret_key="a" * 64)
    assert settings.secret_key == "a" * 64
