"""Expense Tracker ML inference API composition root (strict SRP + OCP).

Wires lifespan warmup, security/logging middleware, unhandled exception handling,
and modular FastAPI routers (`operations`, `inference`). New ML capabilities can be
added by registering another ``APIRouter`` without modifying existing routes.
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException

from .logging_buffer import setup_api_logging
from .routers import inference as inference_router
from .routers import operations as operations_router
from .schemas import (  # noqa: F401 - re-exported for backwards compatibility
    ERROR_RESPONSES,
    AnalysisResponse,
    AnomalyScoreRequest,
    AnomalyScoreResponse,
    ClassificationRequest,
    ClassificationResponse,
    DuplicateCheckRequest,
    DuplicateCheckResponse,
    DuplicateMatchItem,
    ForecastDayItem,
    MerchantMatchItem,
    MerchantMatchRequest,
    MerchantMatchResponse,
    SpendingForecastRequest,
    SpendingForecastResponse,
)
from .security import (
    RequestLoggingMiddleware,
    unhandled_exception_handler,
)
from .security import (
    require_internal_token as _require_internal_token,  # noqa: F401
)
from .state import registry_manager

setup_api_logging()
logger = logging.getLogger(__name__)

API_DESCRIPTION = """
Machine-learning endpoints behind the **Expense Tracker** smart features.

## What it does
- **Classification**: predict a spending category from free text.
- **Merchants**: resolve messy statement text to a canonical merchant.
- **Duplicates**: flag a new entry that closely matches existing ones.
- **Anomalies**: score transactions for unusual amount, hour or day patterns.
- **Forecast**: project daily spending for the next 1 to 30 days.

## Conventions
- Business routes live under `/api/v1/` and accept and return JSON.
- Validation failures return `422`; an unavailable or still-loading model returns `503`.
- All `/api/v1/*` routes enforce `X-ML-Internal-Token` when `EXPENSE_ML_INTERNAL_TOKEN` is set.
"""

OPENAPI_TAGS = [
    {"name": "Classification", "description": "Predict a spending category from a transaction description."},
    {"name": "Merchants", "description": "Match noisy merchant text to the known-merchant index."},
    {"name": "Duplicates", "description": "Detect near-duplicate entries."},
    {"name": "Anomalies", "description": "Score transactions for unusual behaviour."},
    {"name": "Forecast", "description": "Project future daily spending."},
    {"name": "Operations", "description": "Health, logs and model hot-reload for operators."},
]


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    try:
        registry_manager.get_service()
    except HTTPException:
        logger.warning("ML startup warmup deferred; serving /health in degraded mode until reloaded.")
    yield


def create_app() -> FastAPI:
    """Assemble and return the FastAPI application from modular routers and middleware."""
    docs_enabled = os.getenv("EXPENSE_ML_ENABLE_DOCS", "0").strip() == "1"
    application = FastAPI(
        title="Expense Tracker ML API",
        version="1.3.0",
        summary="Transaction intelligence for Expense Tracker",
        description=API_DESCRIPTION,
        openapi_tags=OPENAPI_TAGS,
        license_info={"name": "Apache 2.0", "url": "https://www.apache.org/licenses/LICENSE-2.0"},
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        lifespan=_lifespan,
    )
    application.add_middleware(RequestLoggingMiddleware)
    application.add_exception_handler(Exception, unhandled_exception_handler)
    application.include_router(operations_router.router)
    application.include_router(inference_router.router)
    return application


app = create_app()
