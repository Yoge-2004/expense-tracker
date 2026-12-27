"""Artifact staging, Hub download, candidate evaluation, and feedback collection helpers for retraining."""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

from expense_ml.feedback.client import fetch_training_feedback
from expense_ml.training.candidate import build_candidate_manifest
from expense_ml.training.promotion import evaluate_candidate, write_promotion_decision


def _load_previous_training_dataset(
    repo_id: str,
    token: str,
    *,
    revision: str = "production",
    dataset_repo_id: str | None = None,
):
    """Load the previously published cumulative training-ready parquet from HF Hub if available."""
    import pandas as pd
    from huggingface_hub import HfHubHTTPError, hf_hub_download

    targets = []
    if dataset_repo_id:
        targets.append((dataset_repo_id, "dataset", "training-ready.parquet", "main"))
    targets.append((repo_id, "model", "datasets/training-ready.parquet", revision))

    for target_repo, repo_type, filename, target_rev in targets:
        try:
            local_path = hf_hub_download(
                repo_id=target_repo, repo_type=repo_type, filename=filename,
                revision=target_rev, token=token,
            )
            frame = pd.read_parquet(local_path)
            if not frame.empty and {"text", "label"}.issubset(frame.columns):
                return frame, {
                    "source": "hf_cumulative_dataset", "repo_id": target_repo, "repo_type": repo_type,
                    "filename": filename, "revision": target_rev, "rows": int(len(frame)),
                }
        except HfHubHTTPError as exc:
            response = getattr(exc, "response", None)
            if response is not None and response.status_code == 404:
                continue
        except Exception:  # noqa: BLE001 - fall back cleanly to raw baseline datasets
            continue
    return None, None


def _load_current_metrics(repo_id: str, token: str, revision: str = "production") -> dict | None:
    from huggingface_hub import HfHubHTTPError, hf_hub_download

    try:
        path = hf_hub_download(
            repo_id=repo_id, repo_type="model", filename="metrics.json",
            revision=revision, token=token,
        )
    except HfHubHTTPError as exc:
        response = getattr(exc, "response", None)
        if response is not None and response.status_code == 404:
            return None
        raise
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _copy_selected_model(run_dir: Path, model_name: str, candidate_dir: Path) -> Path:
    source_name = "category-transformer" if model_name == "transformer" else "category-tfidf"
    source = run_dir / "models" / source_name
    if not source.exists():
        raise FileNotFoundError(f"Selected model artifact does not exist: {source}")
    target = candidate_dir / "model"
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target)

    for aux_name in ("merchant-similarity", "duplicate-similarity", "transaction-anomaly", "spending-forecast"):
        aux_source = run_dir / "models" / aux_name
        if aux_source.exists():
            aux_target = target / aux_name
            if aux_target.exists():
                shutil.rmtree(aux_target)
            shutil.copytree(aux_source, aux_target)
    return target


def _write_latest_summary(output: Path, summary: dict) -> dict:
    output.mkdir(parents=True, exist_ok=True)
    (output / "latest-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def _collect_feedback_records(feedback_url: str, feedback_token: str, max_pages: int = 500) -> list:
    records = []
    cursor = None
    seen_cursors: set[str] = set()
    if not (feedback_url and feedback_token):
        return records
    for _ in range(max_pages):
        page, cursor = fetch_training_feedback(
            feedback_url, feedback_token, after_cursor=cursor, check_conflicts=False,
        )
        records.extend(page)
        if not cursor or cursor in seen_cursors:
            break
        seen_cursors.add(cursor)
    return records


def _parse_feedback_threshold() -> int:
    raw_threshold = os.getenv("EXPENSE_ML_FEEDBACK_THRESHOLD", "500").strip() or "500"
    threshold = int(raw_threshold)
    if threshold < 1:
        raise ValueError("EXPENSE_ML_FEEDBACK_THRESHOLD must be >= 1")
    return threshold


def _evaluate_and_stage_candidate(
    run_dir: Path,
    manifest: dict,
    data_fingerprint: str,
    config_object,
    repo_id: str,
    token: str,
    *,
    production_revision: str = "production",
    load_metrics_fn=None,
):
    selected = manifest["selected_model"]["name"]
    revision = f"v{run_dir.name}"
    candidate_dir = run_dir / "candidate"
    _copy_selected_model(run_dir, selected, candidate_dir)

    candidate_metrics = {
        "run_id": run_dir.name,
        "model_revision": revision,
        "model_name": selected,
        "test_accuracy": manifest["selected_model"]["test_accuracy"],
        "test_macro_f1": manifest["selected_model"]["test_macro_f1"],
    }
    metrics_loader = load_metrics_fn or _load_current_metrics
    decision = evaluate_candidate(
        candidate_metrics,
        metrics_loader(repo_id, token, revision=production_revision),
        minimum_accuracy=config_object.minimum_accuracy,
        minimum_macro_f1=config_object.minimum_macro_f1,
    )
    write_promotion_decision(decision, candidate_dir / "promotion.json")
    (candidate_dir / "metrics.json").write_text(json.dumps(candidate_metrics, indent=2), encoding="utf-8")
    build_candidate_manifest(
        run_id=run_dir.name,
        training_data_fingerprint=data_fingerprint,
        model_name=selected,
        model_revision=revision,
        validation_metrics=manifest["selected_model"],
        test_metrics=manifest["test_evaluation"],
        country_metrics=manifest["country_test_metrics"],
        india_holdout_metrics=manifest.get("india_holdout_evaluation"),
        artifact_directory=run_dir,
        project_root=Path(__file__).resolve().parents[1],
    )
    return selected, revision, candidate_dir, decision


def _stage_cumulative_dataset(
    candidate_dir: Path,
    augmented: Path,
    *,
    run_id: str,
    revision: str,
    data_fingerprint: str,
    training_rows_total: int,
    new_feedback_rows: int,
    cumulative_feedback_rows: int,
    prev_meta: dict | None,
    dataset_manifest: list,
) -> None:
    staged_datasets_dir = candidate_dir / "datasets"
    staged_datasets_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(augmented, staged_datasets_dir / "training-ready.parquet")
    (staged_datasets_dir / "dataset-manifest.json").write_text(
        json.dumps(
            {
                "run_id": run_id,
                "model_revision": revision,
                "training_data_fingerprint": data_fingerprint,
                "total_rows": training_rows_total,
                "new_feedback_rows": new_feedback_rows,
                "cumulative_feedback_rows": cumulative_feedback_rows,
                "base_source": prev_meta["source"] if prev_meta else "raw_baseline_datasets",
                "dataset_manifest": dataset_manifest,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
