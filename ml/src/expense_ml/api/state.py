"""Thread-safe lifecycle manager for the active ModelRegistry and InferenceService (strict SRP)."""

from __future__ import annotations

import gc
import logging
import threading
import time
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException

from ..inference.model_registry import ModelRegistry
from ..inference.service import InferenceService

logger = logging.getLogger(__name__)


class ModelRegistryManager:
    """Owns lazy loading, retry backoff, and non-blocking hot-reloads of ``ModelRegistry``."""

    def __init__(self, retry_backoff_seconds: float = 30.0) -> None:
        self._registry_lock = threading.Lock()
        self._reload_lock = threading.Lock()
        self._registry: ModelRegistry | None = None
        self._load_error: str | None = None
        self._next_load_attempt = 0.0
        self._retry_backoff_seconds = retry_backoff_seconds

    @property
    def load_error(self) -> str | None:
        """Returns the last model-loading error message, or `None` when healthy."""
        return self._load_error

    def get_service(self) -> InferenceService:
        """Returns the initialized singleton `InferenceService` instance, lazily loading models if needed."""
        if self._registry is None:
            with self._registry_lock:
                now = time.monotonic()
                if self._registry is None and now >= self._next_load_attempt:
                    try:
                        self._registry = ModelRegistry.from_environment()
                        self._load_error = None
                        self._next_load_attempt = 0.0
                    except Exception as exc:  # noqa: BLE001
                        self._load_error = f"{type(exc).__name__}: model load failed"
                        self._next_load_attempt = now + self._retry_backoff_seconds
                        logger.error("Failed to load model registry from environment: %s", exc)
        reg = self._registry
        if reg is None:
            raise HTTPException(status_code=503, detail="ML model is unavailable")
        return InferenceService(reg)

    def reload(self) -> dict[str, Any]:
        """Reloads active model artifacts from disk into the runtime `InferenceService`."""
        with self._reload_lock:
            try:
                new_registry = ModelRegistry.from_environment()
                with self._registry_lock:
                    old_registry = self._registry
                    self._registry = new_registry
                    self._load_error = None
                    self._next_load_attempt = 0.0
                if old_registry is not None:
                    del old_registry
                    gc.collect()
                logger.info(
                    "Successfully reloaded ModelRegistry: type=%s, revision=%s",
                    new_registry.loaded.model_type,
                    new_registry.loaded.revision,
                )
                return {
                    "status": "reloaded",
                    "model": new_registry.metadata(),
                    "timestamp": datetime.now(UTC).isoformat(),
                }
            except Exception as exc:  # noqa: BLE001
                with self._registry_lock:
                    self._load_error = f"{type(exc).__name__}: model load failed"
                    self._next_load_attempt = time.monotonic() + self._retry_backoff_seconds
                logger.error("Failed to reload ModelRegistry: %s", exc)
                raise HTTPException(status_code=500, detail="Model reload failed") from exc


registry_manager = ModelRegistryManager()
