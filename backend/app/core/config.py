from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "IncidentIQ"
    environment: str = "development"
    secret_key: str
    database_url: str = "sqlite:///./incidentiq.db"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"
    hindsight_api_url: str = "https://api.hindsight.ai"
    hindsight_api_key: str = ""
    hindsight_bank: str = "incidentiq-demo"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"

    @field_validator("secret_key")
    @classmethod
    def validate_secret_key(cls, value: str) -> str:
        if len(value.encode("utf-8")) < 32 or value in {
            "change-this-in-production",
            "replace-with-a-random-secret-at-least-32-characters",
        }:
            raise ValueError("SECRET_KEY must be a unique random value of at least 32 bytes")
        return value


settings = Settings()
