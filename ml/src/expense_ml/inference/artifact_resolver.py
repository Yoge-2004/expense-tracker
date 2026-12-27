"""Artifact path resolution, model type detection, and provenance reading for ML inference."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path

logger = logging.getLogger(__name__)


def find_auxiliary_artifact(folder_name: str, loaded_path: Path | None) -> Path | None:
    if not folder_name or "/" in folder_name or "\\" in folder_name or folder_name in {".", ".."}:
        raise ValueError(f"Invalid auxiliary model folder name: {folder_name!r}")
    aux_env = os.getenv("AUXILIARY_MODEL_DIR", "").strip()
    candidates: list[Path] = []
    if aux_env:
        candidates.append(Path(aux_env) / folder_name / "model.joblib")
        candidates.append(Path(aux_env) / folder_name)
    if loaded_path:
        candidates.append(loaded_path / folder_name / "model.joblib")
        candidates.append(loaded_path.parent / folder_name / "model.joblib")
    project_root = Path(__file__).resolve().parents[3]
    candidates.extend([
        Path("models") / folder_name / "model.joblib",
        Path("ml/models") / folder_name / "model.joblib",
        project_root / "models" / folder_name / "model.joblib",
        project_root / "ml" / "models" / folder_name / "model.joblib",
    ])
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def detect_model_type(path: Path) -> str:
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


def resolve_model_path(model_id: str, revision: str) -> tuple[Path, str, str]:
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


def read_artifact_provenance(loaded_path: Path | None) -> tuple[str | None, float | None]:
    run_id: str | None = None
    test_accuracy: float | None = None
    if not loaded_path:
        return run_id, test_accuracy

    for base_dir in (loaded_path, loaded_path.parent):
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
