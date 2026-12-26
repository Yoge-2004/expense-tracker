"""Pydantic request and response schemas for the Expense Tracker ML API (strict SRP)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, field_validator

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    422: {"description": "Request body failed validation."},
    503: {"description": "The ML model is unavailable or still loading."},
}


class ClassificationRequest(BaseModel):
    """Free-text transaction description to categorise."""

    description: str = Field(
        min_length=1,
        max_length=4000,
        description="Raw transaction text, e.g. a merchant name or bank-statement line.",
        examples=["SWIGGY ORDER 48213 BANGALORE"],
    )
    top_n: int = Field(
        default=3,
        ge=1,
        le=10,
        description="How many ranked category candidates to return in `top_k`.",
    )

    @field_validator("description")
    @classmethod
    def non_blank_description(cls, value: str) -> str:
        """Validates that the transaction description is non-empty after trimming whitespace."""
        value = value.strip()
        if not value:
            raise ValueError("description must be non-empty")
        return value


class ClassificationResponse(BaseModel):
    """Predicted category plus ranked alternatives and model provenance."""

    category: str = Field(description="Best-matching category label.", examples=["Food & Dining"])
    confidence: float = Field(description="Model confidence for `category`, from 0 to 1.", examples=[0.93])
    top_k: list[dict[str, float | str]] = Field(
        description="Ranked candidates, each `{category, confidence}`, best first.",
        examples=[[{"category": "Food & Dining", "confidence": 0.93}, {"category": "Groceries", "confidence": 0.04}]],
    )
    model_revision: str = Field(description="Identifier of the model revision that produced the result.")
    model_type: str = Field(description="Model family in use, e.g. `tfidf` or `transformer`.")


class AnalysisResponse(ClassificationResponse):
    """Classification result extended with an `analysis` summary block."""

    analysis: dict[str, float | str] = Field(
        description="Summary of the decision: `classification` label and its `confidence`."
    )


class MerchantMatchRequest(BaseModel):
    """Messy merchant text to resolve against the known-merchant index."""

    query: str = Field(
        min_length=1,
        max_length=200,
        description="Merchant text as it appears on a statement.",
        examples=["AMZN MKTP IN*2K4"],
    )
    top_k: int = Field(default=5, ge=1, le=20, description="Maximum number of matches to return.")

    @field_validator("query")
    @classmethod
    def non_blank_query(cls, value: str) -> str:
        """Validates that the search query string is non-empty after trimming whitespace."""
        value = value.strip()
        if not value:
            raise ValueError("query must be non-empty")
        return value


class MerchantMatchItem(BaseModel):
    """One candidate merchant and how closely it matches the query."""

    merchant: str = Field(description="Canonical merchant name.", examples=["Amazon"])
    similarity: float = Field(description="Cosine similarity from 0 to 1 (higher is closer).", examples=[0.8123])


class MerchantMatchResponse(BaseModel):
    """Echo of the query with its ranked merchant matches."""

    query: str = Field(description="The query that was matched.")
    matches: list[MerchantMatchItem] = Field(description="Matches ordered by similarity, best first.")


class DuplicateCheckRequest(BaseModel):
    """A new entry and the existing entries to compare it against."""

    query: str = Field(
        min_length=1,
        max_length=500,
        description="Text of the new entry, e.g. a description about to be saved.",
        examples=["Netflix monthly subscription"],
    )
    candidates: list[str] = Field(
        min_length=1,
        max_length=1000,
        description="Existing entries to compare with (each at most 500 characters).",
        examples=[["Netflix subscription", "Grocery run"]],
    )
    threshold: float = Field(
        default=0.85,
        ge=0.0,
        le=1.0,
        description="Minimum similarity for a candidate to count as a duplicate.",
    )
    top_k: int = Field(default=5, ge=1, le=20, description="Maximum number of matches to return.")

    @field_validator("query")
    @classmethod
    def non_blank_query(cls, value: str) -> str:
        """Validates that the search query string is non-empty after trimming whitespace."""
        value = value.strip()
        if not value:
            raise ValueError("query must be non-empty")
        return value

    @field_validator("candidates")
    @classmethod
    def validate_candidates(cls, candidates: list[str]) -> list[str]:
        """Validates candidate transaction payloads prior to similarity or duplicate scoring."""
        for c in candidates:
            if len(c) > 500:
                raise ValueError("individual candidate string must not exceed 500 characters")
        return candidates


class DuplicateMatchItem(BaseModel):
    """A candidate that is similar enough to the query to be a likely duplicate."""

    text: str = Field(description="The matching candidate text.")
    similarity: float = Field(description="Similarity from 0 to 1 (higher is closer).")
    index: int = Field(description="Zero-based position of the candidate in the request's `candidates` list.")


class DuplicateCheckResponse(BaseModel):
    """Candidates at or above the requested similarity threshold."""

    query: str = Field(description="The query that was checked.")
    matches: list[DuplicateMatchItem] = Field(description="Likely duplicates, most similar first.")


class AnomalyScoreRequest(BaseModel):
    """Transactions to score for unusual behaviour."""

    transactions: list[dict[str, Any]] = Field(
        min_length=1,
        max_length=10000,
        description=(
            "Transaction records. Numeric fields `amount`, `balance`, `hour` and `day_of_week` "
            "are used when present (`amount` is required by the model); any other fields are "
            "passed through unchanged to the result."
        ),
        examples=[[{"amount": 4999.0, "hour": 3, "day_of_week": 6, "balance": 1200.0}]],
    )


class AnomalyScoreResponse(BaseModel):
    """Input transactions annotated with anomaly scores."""

    results: list[dict[str, Any]] = Field(
        description="Each input record plus `anomaly_score` (lower is more unusual) and `is_anomaly`."
    )
    total_anomalies: int = Field(description="Number of records flagged as anomalies.")


class SpendingForecastRequest(BaseModel):
    """Spending history used to project future daily totals."""

    history: list[dict[str, Any]] = Field(
        min_length=28,
        max_length=5000,
        description=(
            "At least 28 transaction records, each with a date field (`date`, `transaction_date`, "
            "`timestamp` or `datetime`) and an amount field (`amount`, `value` or `transaction_amount`). "
            "Records are summed per day."
        ),
        examples=[[{"date": "2026-10-01", "amount": 420.5}, {"date": "2026-10-02", "amount": 85.0}]],
    )
    horizon_days: int = Field(default=7, ge=1, le=30, description="Number of future days to forecast.")


class ForecastDayItem(BaseModel):
    """Predicted total spend for a single future day."""

    date: str = Field(description="Calendar date in ISO format (YYYY-MM-DD).", examples=["2026-11-16"])
    predicted_amount: float = Field(description="Predicted total spend for that day.", examples=[312.4])


class SpendingForecastResponse(BaseModel):
    """Day-by-day spending forecast."""

    horizon_days: int = Field(description="Number of days forecast.")
    forecast: list[ForecastDayItem] = Field(description="One entry per forecast day, in date order.")
