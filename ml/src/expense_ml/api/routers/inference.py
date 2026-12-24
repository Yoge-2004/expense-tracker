"""ML inference endpoints: classification, merchant matching, duplicates, anomalies, and forecasting (OCP router)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..schemas import (
    ERROR_RESPONSES,
    AnalysisResponse,
    AnomalyScoreRequest,
    AnomalyScoreResponse,
    ClassificationRequest,
    ClassificationResponse,
    DuplicateCheckRequest,
    DuplicateCheckResponse,
    MerchantMatchRequest,
    MerchantMatchResponse,
    SpendingForecastRequest,
    SpendingForecastResponse,
)
from ..security import require_internal_token
from ..state import registry_manager

router = APIRouter(prefix="/api/v1", dependencies=[Depends(require_internal_token)])


@router.post(
    "/classify",
    response_model=ClassificationResponse,
    tags=["Classification"],
    summary="Classify a transaction description",
    responses=ERROR_RESPONSES,
)
def classify(request: ClassificationRequest) -> dict:
    """Predict the spending category for a description and return the top `top_n` candidates."""
    try:
        return registry_manager.get_service().classify(request.description, top_n=request.top_n)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/analyze",
    response_model=AnalysisResponse,
    tags=["Classification"],
    summary="Classify and summarise a description",
    responses=ERROR_RESPONSES,
)
def analyze(request: ClassificationRequest) -> dict:
    """Same as `/api/v1/classify`, with an extra `analysis` block summarising the decision."""
    try:
        return registry_manager.get_service().analyze(request.description, top_n=request.top_n)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/merchants/match",
    response_model=MerchantMatchResponse,
    tags=["Merchants"],
    summary="Match text to known merchants",
    responses=ERROR_RESPONSES,
)
def match_merchant(request: MerchantMatchRequest) -> dict:
    """Return the closest canonical merchants for noisy statement text."""
    try:
        matches = registry_manager.get_service().match_merchant(request.query, top_k=request.top_k)
        return {"query": request.query, "matches": matches}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/duplicates/check",
    response_model=DuplicateCheckResponse,
    tags=["Duplicates"],
    summary="Find likely duplicate entries",
    responses=ERROR_RESPONSES,
)
def check_duplicates(request: DuplicateCheckRequest) -> dict:
    """Compare `query` with each candidate and return those at or above `threshold`."""
    try:
        matches = registry_manager.get_service().check_duplicates(
            request.query, request.candidates, threshold=request.threshold, top_k=request.top_k
        )
        return {"query": request.query, "matches": matches}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/anomalies/score",
    response_model=AnomalyScoreResponse,
    tags=["Anomalies"],
    summary="Score transactions for anomalies",
    responses=ERROR_RESPONSES,
)
def score_anomalies(request: AnomalyScoreRequest) -> dict:
    """Score each transaction with an Isolation Forest and report how many look anomalous."""
    try:
        results = registry_manager.get_service().score_anomalies(request.transactions)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    anomalies_count = sum(1 for r in results if r.get("is_anomaly") is True)
    return {"results": results, "total_anomalies": anomalies_count}


@router.post(
    "/forecast/spending",
    response_model=SpendingForecastResponse,
    tags=["Forecast"],
    summary="Forecast daily spending",
    responses={**ERROR_RESPONSES, 400: {"description": "History lacks a usable date or amount column."}},
)
def forecast_spending(request: SpendingForecastRequest) -> dict:
    """Project daily spending for the next `horizon_days` from at least 28 days of history."""
    try:
        forecast = registry_manager.get_service().forecast_spending(
            request.history, horizon_days=request.horizon_days
        )
        return {"horizon_days": request.horizon_days, "forecast": forecast}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
