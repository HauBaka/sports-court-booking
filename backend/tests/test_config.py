import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_production_requires_an_explicit_jwt_secret(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("JWT_SECRET", raising=False)

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None)


@pytest.mark.parametrize(
    "secret",
    [
        pytest.param(Settings.model_fields["JWT_SECRET"].default, id="default"),
        pytest.param("x" * 31, id="31-characters"),
        pytest.param(" " * 32, id="blank"),
        pytest.param(" " + "x" * 31, id="space-padding"),
    ],
)
def test_production_rejects_unsafe_jwt_secret(secret):
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None, ENVIRONMENT=" Production ", JWT_SECRET=secret)


def test_production_accepts_jwt_secret_at_minimum_length():
    secret = "0123456789abcdef" * 2

    settings = Settings(_env_file=None, ENVIRONMENT="production", JWT_SECRET=secret)

    assert settings.JWT_SECRET == secret


def test_development_keeps_default_jwt_secret(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)

    settings = Settings(_env_file=None, ENVIRONMENT="development")

    assert settings.JWT_SECRET == Settings.model_fields["JWT_SECRET"].default


def test_jwt_secret_validation_error_does_not_display_settings_inputs():
    secret = "test-only-short-jwt"
    password = "test-only-database-password"

    with pytest.raises(ValidationError, match="JWT_SECRET") as error:
        Settings(_env_file=None, ENVIRONMENT="production", JWT_SECRET=secret, DB_PASSWORD=password)

    assert secret not in str(error.value)
    assert password not in str(error.value)
