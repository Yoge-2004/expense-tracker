"""Typed dataclass schema and alias normalization for user feedback records."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

_REQUIRED_FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "feedback_id": ("feedback_id", "feedbackId"),
    "transaction_id": ("transaction_id", "transactionId"),
    "text": ("text",),
    "predicted_category": ("predicted_category", "predictedCategory"),
    "corrected_category": ("corrected_category", "correctedCategory"),
    "confidence": ("confidence",),
    "model_version": ("model_version", "modelVersion"),
    "created_at": ("created_at", "createdAt"),
    "training_status": ("training_status", "trainingStatus"),
}


@dataclass(frozen=True)
class FeedbackRecord:
    """One backend-approved user/model feedback record."""

    feedback_id: str
    transaction_id: str
    text: str
    predicted_category: str
    corrected_category: str
    confidence: float
    model_version: str
    created_at: str
    training_status: str
    source: str = "spring-boot"

    @classmethod
    def from_mapping(cls, payload: Mapping[str, object]) -> FeedbackRecord:
        """Build a validated FeedbackRecord from either Spring Boot camelCase or snake_case JSON."""
        if not isinstance(payload, Mapping):
            raise TypeError("Feedback record payload must be a mapping")
        resolved: dict[str, object] = {}
        missing: list[str] = []
        for canonical, aliases in _REQUIRED_FIELD_ALIASES.items():
            value = next((payload[alias] for alias in aliases if payload.get(alias) is not None), None)
            if value is None:
                missing.append(canonical)
            else:
                resolved[canonical] = value
        if missing:
            raise ValueError(f"Feedback record is missing required fields: {sorted(missing)}")

        raw_confidence = resolved["confidence"]
        if isinstance(raw_confidence, bool) or not isinstance(raw_confidence, (int, float, str)):
            raise TypeError("Feedback record field 'confidence' must be numeric")

        raw_source = payload.get("source")
        source = str(raw_source) if raw_source is not None else "spring-boot"
        return cls(
            feedback_id=str(resolved["feedback_id"]),
            transaction_id=str(resolved["transaction_id"]),
            text=str(resolved["text"]),
            predicted_category=str(resolved["predicted_category"]),
            corrected_category=str(resolved["corrected_category"]),
            confidence=float(raw_confidence),
            model_version=str(resolved["model_version"]),
            created_at=str(resolved["created_at"]),
            training_status=str(resolved["training_status"]),
            source=source,
        )
