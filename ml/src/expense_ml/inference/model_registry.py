"""Thread-safe LRU model registry and lazy artifact loader for inference endpoints."""
from __future__ import annotations

import logging
import os
import threading
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import TypeVar

from ..models.auxiliary import (
    DuplicateSimilarityModel,
    MerchantSimilarityIndex,
    SpendingForecastModel,
    TransactionAnomalyModel,
)
from ..models.tfidf import TfidfCategoryModel
from ..models.transformer import TransformerCategoryModel
from .artifact_resolver import (
    detect_model_type,
    find_auxiliary_artifact,
    read_artifact_provenance,
    resolve_model_path,
)

logger = logging.getLogger(__name__)

_T = TypeVar("_T")
DEFAULT_MODEL_ID = "Yoge-2004/expense-intelligence-model"
DEFAULT_MODEL_REVISION = "production"


@dataclass(frozen=True)
class LoadedModel:
    """Wrapper pairing a loaded category classifier with its version metadata and LRU prediction cache."""
    model: object
    model_type: str
    revision: str
    source: str
    path: Path | None = None


class ModelRegistry:
    """Resolve, load, and manage the full 5-model ML intelligence fleet."""

    def __init__(self, loaded: LoadedModel):
        self.loaded = loaded
        self._aux_lock = threading.Lock()
        self._merchant_index: MerchantSimilarityIndex | None = None
        self._duplicate_model: DuplicateSimilarityModel | None = None
        self._anomaly_model: TransactionAnomalyModel | None = None
        self._forecast_model: SpendingForecastModel | None = None
        self._provenance: tuple[str | None, float | None] = read_artifact_provenance(self.loaded.path)
        self._predict_cache_lock = threading.Lock()
        self._predict_cache: OrderedDict[tuple[str, int], dict] = OrderedDict()
        self._predict_cache_max = 1024

    def predict_cached(self, normalized_text: str, top_n: int = 3) -> dict:
        """Returns cached top-N category predictions for a normalized transaction description."""
        key = (normalized_text, int(top_n))
        with self._predict_cache_lock:
            cached = self._predict_cache.get(key)
            if cached is not None:
                self._predict_cache.move_to_end(key)
                return {**cached, "top_k": [dict(item) for item in cached["top_k"]]}
        prediction = self.loaded.model.predict([normalized_text], top_n=top_n)
        result = {
            "category": prediction.labels[0],
            "confidence": prediction.confidence[0],
            "top_k": [
                {"category": label, "confidence": confidence}
                for label, confidence in prediction.top_k[0]
            ],
            "model_revision": self.loaded.revision,
            "model_type": self.loaded.model_type,
        }
        with self._predict_cache_lock:
            self._predict_cache[key] = {**result, "top_k": [dict(item) for item in result["top_k"]]}
            self._predict_cache.move_to_end(key)
            while len(self._predict_cache) > self._predict_cache_max:
                self._predict_cache.popitem(last=False)
        return result

    @classmethod
    def from_environment(cls) -> ModelRegistry:
        """Builds a `ModelRegistry` configured from environment variables and default artifact paths."""
        model_id = os.getenv("MODEL_ID", "").strip() or DEFAULT_MODEL_ID
        model_revision = os.getenv("MODEL_REVISION", "").strip() or DEFAULT_MODEL_REVISION
        configured_type = os.getenv("MODEL_TYPE", "").strip().lower()

        path, resolved_revision, source = cls._resolve_path(model_id, model_revision)
        model_type = configured_type if configured_type in {"transformer", "tfidf"} else cls._detect_model_type(path)

        if model_type == "transformer":
            model = TransformerCategoryModel.load(path)
        else:
            model = TfidfCategoryModel.load(path)
            model_type = "tfidf"

        return cls(LoadedModel(model, model_type, resolved_revision, source, path=path))

    def _find_auxiliary_artifact(self, folder_name: str) -> Path | None:
        return find_auxiliary_artifact(folder_name, self.loaded.path)

    def _get_or_load_auxiliary(
        self,
        attr_name: str,
        folder_name: str,
        label: str,
        loader: Callable[[Path], _T],
        fallback: Callable[[], _T],
    ) -> _T:
        cached = getattr(self, attr_name)
        if cached is None:
            with self._aux_lock:
                cached = getattr(self, attr_name)
                if cached is None:
                    path = self._find_auxiliary_artifact(folder_name)
                    if path:
                        try:
                            cached = loader(path)
                        except Exception as exc:  # noqa: BLE001
                            logger.warning("Failed to load %s from %s: %s", label, path, exc)
                    if cached is None:
                        cached = fallback()
                    setattr(self, attr_name, cached)
        return cached

    def get_merchant_index(self) -> MerchantSimilarityIndex:
        """Returns the loaded `MerchantSimilarityIndex` auxiliary model, if available."""
        return self._get_or_load_auxiliary(
            "_merchant_index",
            "merchant-similarity",
            "merchant index",
            MerchantSimilarityIndex.load,
            lambda: MerchantSimilarityIndex.fit(["amazon", "swiggy", "uber", "netflix", "walmart"]),
        )

    def get_duplicate_model(self) -> DuplicateSimilarityModel:
        """Returns the loaded `DuplicateSimilarityModel` auxiliary model, if available."""
        return self._get_or_load_auxiliary(
            "_duplicate_model",
            "duplicate-similarity",
            "duplicate model",
            DuplicateSimilarityModel.load,
            lambda: DuplicateSimilarityModel.fit(["payment", "transfer", "purchase"]),
        )

    def get_anomaly_model(self) -> TransactionAnomalyModel:
        """Returns the loaded `TransactionAnomalyModel` auxiliary model, if available."""
        return self._get_or_load_auxiliary(
            "_anomaly_model",
            "transaction-anomaly",
            "anomaly model",
            TransactionAnomalyModel.load,
            TransactionAnomalyModel.default_baseline,
        )

    def get_forecast_model(self) -> SpendingForecastModel:
        """Returns the loaded `SpendingForecastModel` auxiliary model, if available."""
        return self._get_or_load_auxiliary(
            "_forecast_model",
            "spending-forecast",
            "forecast model",
            SpendingForecastModel.load,
            SpendingForecastModel.default_baseline,
        )

    def auxiliary_status(self) -> dict[str, dict[str, object]]:
        """Describe loaded auxiliary models without loading large artifacts as a side effect."""
        merchant, duplicate = self._merchant_index, self._duplicate_model
        anomaly, forecast = self._anomaly_model, self._forecast_model
        return {
            "merchant_similarity": {
                "status": "ready" if merchant is not None else "lazy",
                "indexed_count": len(merchant.merchants) if merchant is not None else None,
                "vocab_size": len(getattr(getattr(merchant, "vectorizer", None), "vocabulary_", {}))
                if merchant is not None else None,
            },
            "duplicate_similarity": {
                "status": "ready" if duplicate is not None else "lazy",
                "vocab_size": len(getattr(getattr(duplicate, "vectorizer", None), "vocabulary_", {}))
                if duplicate is not None else None,
            },
            "transaction_anomaly": {
                "status": "ready" if anomaly is not None else "lazy",
                "model_class": type(getattr(anomaly, "model", None)).__name__ if anomaly is not None else None,
                "features": list(getattr(anomaly, "feature_columns", [])) if anomaly is not None else [],
            },
            "spending_forecast": {
                "status": "ready" if forecast is not None else "lazy",
                "model_class": type(getattr(forecast, "model", None)).__name__ if forecast is not None else None,
                "features": list(getattr(forecast, "feature_columns", [])) if forecast is not None else [],
            },
        }

    @staticmethod
    def _detect_model_type(path: Path) -> str:
        return detect_model_type(path)

    @staticmethod
    def _resolve_path(model_id: str, revision: str) -> tuple[Path, str, str]:
        return resolve_model_path(model_id, revision)

    def metadata(self) -> dict:
        """Returns fleet metadata and provenance for the loaded primary and auxiliary models."""
        model_metadata = getattr(self.loaded.model, "labels", None)
        auxiliary = self.auxiliary_status()
        run_id, test_accuracy = self._provenance
        meta: dict[str, object] = {
            "model_type": self.loaded.model_type,
            "revision": self.loaded.revision,
            "source": self.loaded.source,
            "labels": list(model_metadata or []),
            "fleet": {
                "category_classifier": {
                    "type": self.loaded.model_type,
                    "revision": self.loaded.revision,
                    "classes": len(list(model_metadata or [])),
                },
                "merchant_similarity": {
                    "status": auxiliary["merchant_similarity"]["status"],
                    "indexed_merchants": auxiliary["merchant_similarity"]["indexed_count"],
                },
                "duplicate_detector": {
                    "status": auxiliary["duplicate_similarity"]["status"],
                    "vocab_size": auxiliary["duplicate_similarity"]["vocab_size"],
                },
                "anomaly_detector": {
                    "status": auxiliary["transaction_anomaly"]["status"],
                    "model_class": auxiliary["transaction_anomaly"]["model_class"],
                    "features": auxiliary["transaction_anomaly"]["features"],
                },
                "spending_forecaster": {
                    "status": auxiliary["spending_forecast"]["status"],
                    "model_class": auxiliary["spending_forecast"]["model_class"],
                    "features": auxiliary["spending_forecast"]["features"],
                },
            },
        }
        if run_id is not None:
            meta["run_id"] = run_id
        if test_accuracy is not None:
            meta["test_accuracy"] = test_accuracy
        return meta
