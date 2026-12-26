from __future__ import annotations

import json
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
        # LoadedModel is frozen; cache provenance once to avoid disk JSON reads on every /health poll.
        self._provenance: tuple[str | None, float | None] = self._read_artifact_provenance()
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
                return {
                    **cached,
                    "top_k": [dict(item) for item in cached["top_k"]],
                }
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
            self._predict_cache[key] = {
                **result,
                "top_k": [dict(item) for item in result["top_k"]],
            }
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

        if configured_type in {"transformer", "tfidf"}:
            model_type = configured_type
        else:
            model_type = cls._detect_model_type(path)

        if model_type == "transformer":
            model = TransformerCategoryModel.load(path)
        else:
            model = TfidfCategoryModel.load(path)
            model_type = "tfidf"

        return cls(LoadedModel(model, model_type, resolved_revision, source, path=path))

    def _find_auxiliary_artifact(self, folder_name: str) -> Path | None:
        if not folder_name or "/" in folder_name or "\\" in folder_name or folder_name in {".", ".."}:
            raise ValueError(f"Invalid auxiliary model folder name: {folder_name!r}")
        aux_env = os.getenv("AUXILIARY_MODEL_DIR", "").strip()
        candidates: list[Path] = []
        if aux_env:
            candidates.append(Path(aux_env) / folder_name / "model.joblib")
            candidates.append(Path(aux_env) / folder_name)
        if self.loaded.path:
            candidates.append(self.loaded.path / folder_name / "model.joblib")
            candidates.append(self.loaded.path.parent / folder_name / "model.joblib")
        candidates.extend([
            Path("models") / folder_name / "model.joblib",
            Path("ml/models") / folder_name / "model.joblib",
            Path(__file__).resolve().parents[3] / "models" / folder_name / "model.joblib",
            Path(__file__).resolve().parents[3] / "ml" / "models" / folder_name / "model.joblib",
        ])
        for candidate in candidates:
            if candidate.exists():
                return candidate
        return None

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
        merchant = self._merchant_index
        duplicate = self._duplicate_model
        anomaly = self._anomaly_model
        forecast = self._forecast_model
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
        metadata_file = path / "metadata.json"
        if metadata_file.exists():
            try:
                data = json.loads(metadata_file.read_text(encoding="utf-8"))
                m_type = str(data.get("model_type", "")).lower()
                if "tfidf" in m_type:
                    return "tfidf"
                if "transformer" in m_type:
                    return "transformer"
            except (json.JSONDecodeError, OSError) as exc:
                logger.debug("Failed to parse metadata.json in %s: %s", path, exc)
        if (path / "model.joblib").exists():
            return "tfidf"
        if (path / "config.json").exists() or (path / "model.safetensors").exists():
            return "transformer"
        return "tfidf"

    @staticmethod
    def _resolve_path(model_id: str, revision: str) -> tuple[Path, str, str]:
        local = Path(model_id)
        if local.exists():
            return local, "local", str(local)

        try:
            from huggingface_hub import snapshot_download
        except ImportError as exc:
            raise RuntimeError("huggingface-hub is required to load Hub-hosted models") from exc

        token = os.getenv("HF_TOKEN")
        try:
            local_path = snapshot_download(repo_id=model_id, revision=revision, token=token)
            return Path(local_path), revision, f"hf://{model_id}@{revision}"
        except Exception as primary_exc:
            try:
                cached_path = snapshot_download(
                    repo_id=model_id,
                    revision=revision,
                    token=token,
                    local_files_only=True,
                )
                logger.warning(
                    "Hugging Face Hub unreachable for '%s@%s' (%s); serving cached snapshot.",
                    model_id,
                    revision,
                    type(primary_exc).__name__,
                )
                return Path(cached_path), revision, f"hf://{model_id}@{revision} (cached)"
            except Exception:
                raise RuntimeError(
                    f"Unable to load model repository '{model_id}' at revision '{revision}'"
                ) from primary_exc

    def _read_artifact_provenance(self) -> tuple[str | None, float | None]:
        run_id: str | None = None
        test_accuracy: float | None = None
        if not self.loaded.path:
            return run_id, test_accuracy

        search_dirs = [self.loaded.path, self.loaded.path.parent]
        for base_dir in search_dirs:
            for filename in ("metrics.json", "manifest.json", "metadata.json"):
                candidate = base_dir / filename
                if not candidate.exists():
                    continue
                try:
                    payload = json.loads(candidate.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError):
                    continue
                if run_id is None and isinstance(payload.get("run_id"), str) and payload["run_id"].strip():
                    run_id = payload["run_id"].strip()
                if test_accuracy is None:
                    raw_acc = payload.get("test_accuracy")
                    if raw_acc is None and isinstance(payload.get("validation_metrics"), dict):
                        raw_acc = payload["validation_metrics"].get("test_accuracy")
                    if raw_acc is None and isinstance(payload.get("test_metrics"), dict):
                        raw_acc = payload["test_metrics"].get("accuracy")
                    if isinstance(raw_acc, (int, float)) and 0.0 <= float(raw_acc) <= 1.0:
                        test_accuracy = round(float(raw_acc), 6)
        return run_id, test_accuracy

    def metadata(self) -> dict:
        """Executes `metadata` for the Expense ML pipeline."""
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
