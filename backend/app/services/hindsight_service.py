import json
from typing import Any

from hindsight_client import Hindsight

from app.core.config import settings


class HindsightUnavailable(RuntimeError):
    pass


class HindsightService:
    """Adapter for Hindsight retain, recall, and reflect operations."""

    @staticmethod
    def _serialize(value: Any) -> Any:
        if value is None:
            return None
        if hasattr(value, "model_dump"):
            return value.model_dump(by_alias=True)
        if hasattr(value, "dict"):
            return value.dict()
        if hasattr(value, "__dict__"):
            return vars(value)
        return value

    def _client(self) -> Hindsight:
        if not settings.hindsight_api_key:
            raise HindsightUnavailable("HINDSIGHT_API_KEY is not configured")
        return Hindsight(
            base_url=settings.hindsight_api_url,
            api_key=settings.hindsight_api_key,
        )

    def create_memory_bank(self, organization_id: str) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            client = self._client()
            return client.create_bank(bank_id=bank, name=f"IncidentIQ {organization_id}")
        except Exception as exc:
            raise HindsightUnavailable("Hindsight memory bank could not be initialized") from exc

    def retain_incident(self, organization_id: str, incident: dict[str, Any]) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            return self._client().retain(
                bank_id=bank,
                content=json.dumps(incident, ensure_ascii=False),
                tags=["incident", "hypothesis", f"service:{incident['service']}"],
            )
        except Exception as exc:
            raise HindsightUnavailable("Hindsight is unavailable; incident was preserved in PostgreSQL") from exc

    def retain_resolution(self, organization_id: str, incident: dict[str, Any]) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            return self._client().retain(
                bank_id=bank,
                content=json.dumps(incident, ensure_ascii=False),
                tags=["incident", "verified-resolution", f"service:{incident['service']}"],
            )
        except Exception as exc:
            raise HindsightUnavailable("Verified resolution could not be retained in Hindsight") from exc

    def recall_similar_incidents(self, organization_id: str, query: str) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            return self._serialize(self._client().recall(bank_id=bank, query=query, budget="low"))
        except Exception as exc:
            raise HindsightUnavailable("Hindsight memory is temporarily unavailable") from exc

    def reflect_on_incident(self, organization_id: str, incident: dict[str, Any]) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            return self._serialize(
                self._client().reflect(
                    bank_id=bank,
                    query=json.dumps(incident, ensure_ascii=False),
                )
            )
        except Exception as exc:
            raise HindsightUnavailable("Hindsight reflection is temporarily unavailable") from exc

    def status(self, organization_id: str) -> dict[str, Any]:
        bank = f"incidentiq-{organization_id}"
        try:
            client = self._client()
            details = self._serialize(client.list_knowledge_banks(q=bank, limit=10))
            return {"configured": True, "available": True, "bank": bank, "details": details}
        except Exception:
            return {"configured": bool(settings.hindsight_api_key), "available": False, "bank": bank}
