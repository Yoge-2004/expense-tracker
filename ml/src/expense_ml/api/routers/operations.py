"""Operational endpoints: health, in-memory logs, and hot-reload (OCP router)."""

from __future__ import annotations

import sys
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from ..logging_buffer import get_log_handler
from ..security import require_internal_token
from ..state import registry_manager

router = APIRouter()


@router.get(
    "/health",
    tags=["Operations"],
    summary="Service and model health",
    response_description="`status` is `ok` when the model is loaded, or `degraded` with a `model_error`.",
)
def health() -> dict[str, Any]:
    """Report whether the primary model and each auxiliary model are loaded, together with runtime details."""
    try:
        service = registry_manager.get_service()
    except HTTPException:
        return {"status": "degraded", "model_error": registry_manager.load_error or "model not loaded"}

    return {
        "status": "ok",
        "model": service.registry.metadata(),
        "auxiliary_models": service.registry.auxiliary_status(),
        "runtime": {
            "python_version": sys.version.split()[0],
            "framework": "FastAPI + scikit-learn",
            "timestamp": datetime.now(UTC).isoformat(),
        },
    }


@router.get("/logs", include_in_schema=False, dependencies=[Depends(require_internal_token)])
@router.get(
    "/api/v1/logs",
    tags=["Operations"],
    summary="Recent service log entries",
    response_description="Newest log entries from the in-memory buffer.",
    dependencies=[Depends(require_internal_token)],
)
def get_logs(
    lines: int = Query(default=150, ge=1, le=1000, description="Maximum number of entries to return."),
    level: str = Query(default="ALL", max_length=20, description="Minimum level filter, e.g. `ERROR`, or `ALL`."),
    query: str | None = Query(default=None, max_length=200, description="Only entries containing this text."),
) -> list[dict[str, Any]]:
    """Return recent log lines from the in-memory buffer, optionally filtered."""
    return get_log_handler().get_logs(limit=lines, level=level, query=query)


@router.post("/reload", include_in_schema=False, dependencies=[Depends(require_internal_token)])
@router.post(
    "/api/v1/reload",
    tags=["Operations"],
    summary="Reload models from disk",
    response_description="Metadata of the freshly loaded model.",
    responses={500: {"description": "Reload failed; the previous state is reported in `/health`."}},
    dependencies=[Depends(require_internal_token)],
)
def reload_models() -> dict[str, Any]:
    """Re-read the model registry so a newly trained or promoted model takes effect without restarting."""
    return registry_manager.reload()
