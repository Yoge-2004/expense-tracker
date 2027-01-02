"""Automated feedback-driven retraining job for expense classification models."""
from __future__ import annotations

import gc
import json
import logging
import os
import sys
from pathlib import Path

from expense_ml.feedback.client import (
    count_training_feedback,
    fetch_training_feedback,
    mark_feedback_consumed,
)
from expense_ml.training.dataset import build_training_frame, training_data_fingerprint
from expense_ml.training.job import run_training_job

try:
    from .retrain_staging import (
        _collect_feedback_records,
        _copy_selected_model,
        _evaluate_and_stage_candidate,
        _load_current_metrics,
        _load_previous_training_dataset,
        _parse_feedback_threshold,
        _stage_cumulative_dataset,
        _write_latest_summary,
    )
except ImportError:
    from retrain_staging import (
        _collect_feedback_records,
        _copy_selected_model,
        _evaluate_and_stage_candidate,
        _load_current_metrics,
        _load_previous_training_dataset,
        _parse_feedback_threshold,
        _stage_cumulative_dataset,
        _write_latest_summary,
    )

__all__ = [
    "should_retrain",
    "run_automated_retraining",
    "fetch_training_feedback",
    "_collect_feedback_records",
    "_copy_selected_model",
    "_evaluate_and_stage_candidate",
    "_load_current_metrics",
    "_load_previous_training_dataset",
    "_parse_feedback_threshold",
    "_stage_cumulative_dataset",
    "_write_latest_summary",
]


def _emit_progress(stage: str, percent: int, detail: str) -> None:
    pct = max(0, min(100, int(percent)))
    filled = pct // 5
    bar = "#" * filled + "-" * (20 - filled)
    sys.stdout.write(f"{stage}: {pct}%|{bar}| {detail}\n")
    sys.stdout.flush()


def should_retrain(
    new_feedback_count: int, threshold: int, scheduled: bool, force: bool = False
) -> bool:
    """Decide whether an automation run has enough new information."""
    if force:
        return True
    if new_feedback_count < 0 or threshold < 1:
        raise ValueError("new_feedback_count must be >= 0 and threshold must be >= 1")
    return scheduled and new_feedback_count >= threshold


def _prepare_augmented_training_data(
    config: Path,
    prepared: Path,
    output: Path,
    records: list,
    *,
    repo_id: str,
    token: str,
    production_revision: str,
    dataset_repo_id: str | None,
):
    import yaml
    from expense_ml.config import TrainingConfig
    from expense_ml.pipeline.master_pipeline import load_input

    rebuild_base = os.getenv("EXPENSE_ML_REBUILD_BASE_DATASET", "0") == "1"
    prev_frame, prev_meta = (None, None)
    if not rebuild_base:
        prev_frame, prev_meta = _load_previous_training_dataset(
            repo_id, token, revision=production_revision, dataset_repo_id=dataset_repo_id
        )

    if prev_frame is not None:
        base_frame = prev_frame
        raw_cfg = yaml.safe_load(config.read_text(encoding="utf-8")) or {}
        base_cfg = TrainingConfig.from_mapping(raw_cfg.get("training", {}))
        config_object = TrainingConfig.from_env(
            TrainingConfig.from_mapping(
                {**base_cfg.__dict__, "datasets": raw_cfg.get("datasets", [])}
            )
        )
        dataset_manifest = [prev_meta]
    else:
        base_frame, config_object, dataset_manifest = load_input(config, prepared)

    training_frame = build_training_frame(base_frame, records)
    del base_frame
    training_rows_total = int(len(training_frame))
    cumulative_feedback_rows = (
        int((training_frame["source"].astype(str) == "verified-feedback").sum())
        if "source" in training_frame
        else 0
    )
    data_fingerprint = training_data_fingerprint(training_frame)
    augmented = output / "working" / "augmented-training.parquet"
    augmented.parent.mkdir(parents=True, exist_ok=True)
    training_frame.to_parquet(augmented, index=False)
    del training_frame
    gc.collect()
    return (
        augmented,
        config_object,
        dataset_manifest,
        prev_meta,
        training_rows_total,
        cumulative_feedback_rows,
        data_fingerprint,
    )


def _publish_and_reload(
    *,
    candidate_dir: Path,
    augmented: Path,
    run_dir: Path,
    revision: str,
    selected: str,
    repo_id: str,
    token: str,
    production_revision: str,
    dataset_repo_id: str | None,
    data_fingerprint: str,
    training_rows_total: int,
    records: list,
    cumulative_feedback_rows: int,
    prev_meta: dict | None,
    dataset_manifest: list,
    feedback_url: str,
    feedback_token: str,
) -> dict:
    try:
        from .publish import publish_candidate, wait_for_space_revision
    except ImportError:
        from publish import publish_candidate, wait_for_space_revision

    space_repo = os.getenv("HF_SPACE_REPO", "Yoge-2004/expense-tracker-backend").strip() or None
    space_url = os.getenv("HF_SPACE_URL", "https://yoge-2004-expense-tracker-backend.hf.space").strip()
    skip_restart = os.getenv("EXPENSE_ML_SKIP_SPACE_RESTART", "0") == "1"
    _stage_cumulative_dataset(
        candidate_dir, augmented, run_id=run_dir.name, revision=revision,
        data_fingerprint=data_fingerprint, training_rows_total=training_rows_total,
        new_feedback_rows=len(records), cumulative_feedback_rows=cumulative_feedback_rows,
        prev_meta=prev_meta, dataset_manifest=dataset_manifest,
    )
    _emit_progress("Publishing candidate", 85, f"Uploading {revision} and promoting hf://{repo_id}@{production_revision}")
    published = publish_candidate(
        candidate_dir, repo_id=repo_id, revision=revision, token=token,
        private=os.getenv("HF_MODEL_PRIVATE", "1") == "1", production_revision=production_revision,
        space_repo_id=space_repo, space_url=space_url or None, model_type=selected,
        dataset_repo_id=dataset_repo_id, skip_space_restart=skip_restart,
    )
    if records and feedback_url and feedback_token:
        _emit_progress(
            "Consuming feedback", 93, f"Marking {len(records)} feedback records consumed"
        )
        mark_feedback_consumed(
            feedback_url, feedback_token, [record.feedback_id for record in records]
        )
    if published.get("space_restarted") and space_url:
        _emit_progress(
            "Verifying Space", 96, f"Waiting for {space_url} to serve {production_revision}"
        )
        wait_for_space_revision(
            space_url, published["production_revision"], expected_run_id=run_dir.name,
            timeout_seconds=int(os.getenv("EXPENSE_ML_SPACE_HEALTH_TIMEOUT", "600")),
            interval_seconds=int(os.getenv("EXPENSE_ML_SPACE_HEALTH_INTERVAL", "10")),
        )
    return published


def run_automated_retraining() -> dict:
    """Run feedback-driven training and publish only passing candidates."""
    config = Path(os.getenv("EXPENSE_ML_CONFIG", "config/datasets.yaml"))
    prepared = Path(os.getenv("EXPENSE_ML_PREPARED", "data/prepared/transactions.parquet"))
    output = Path(os.getenv("EXPENSE_ML_OUTPUT", "artifacts/automation-runs"))
    feedback_url = os.getenv("EXPENSE_ML_FEEDBACK_URL", "")
    feedback_token = os.getenv("EXPENSE_ML_FEEDBACK_TOKEN", "")
    threshold = _parse_feedback_threshold()
    scheduled = os.getenv("EXPENSE_ML_SCHEDULED", "1") == "1"
    force = os.getenv("EXPENSE_ML_FORCE_RETRAIN", "0") == "1"
    if not feedback_url and not force:
        raise RuntimeError("EXPENSE_ML_FEEDBACK_URL is required for automated retraining")
    if not feedback_token and not force:
        raise RuntimeError("EXPENSE_ML_FEEDBACK_TOKEN is required for automated retraining")

    _emit_progress("Checking feedback", 5, f"threshold={threshold}, force={force}")
    feedback_count = (
        count_training_feedback(feedback_url, feedback_token)
        if (feedback_url and feedback_token)
        else 0
    )
    if not should_retrain(feedback_count, threshold, scheduled, force=force):
        _emit_progress(
            "Skipped", 100, f"Only {feedback_count}/{threshold} approved feedback records"
        )
        return _write_latest_summary(output, {
            "status": "skipped", "reason": "insufficient_new_feedback",
            "feedback_count": feedback_count, "threshold": threshold,
        })

    repo_id = os.getenv("HF_MODEL_REPO", "").strip()
    token = os.getenv("HF_TOKEN", "").strip()
    if not repo_id or not token:
        raise RuntimeError("HF_MODEL_REPO and HF_TOKEN are required before running retraining")
    production_revision = (
        os.getenv("HF_MODEL_PRODUCTION_REVISION", "production").strip() or "production"
    )

    _emit_progress("Fetching feedback", 15, f"Loading {feedback_count} eligible feedback records")
    records = _collect_feedback_records(feedback_url, feedback_token)
    dataset_repo_id = os.getenv("HF_DATASET_REPO", "").strip() or None
    _emit_progress(
        "Preparing dataset", 28, f"Merging baseline dataset with {len(records)} feedback rows"
    )
    (
        augmented, config_object, dataset_manifest, prev_meta,
        training_rows_total, cumulative_feedback_rows, data_fingerprint,
    ) = _prepare_augmented_training_data(
        config, prepared, output, records, repo_id=repo_id, token=token,
        production_revision=production_revision, dataset_repo_id=dataset_repo_id,
    )

    _emit_progress(
        "Training candidate",
        45,
        f"Training on {training_rows_total:,} rows ({cumulative_feedback_rows} feedback)",
    )
    manifest = run_training_job(
        config, augmented, output,
        include_transformer=os.getenv("EXPENSE_ML_NO_TRANSFORMER") != "1",
        dataset_manifest=dataset_manifest,
    )
    run_dir = Path(manifest["run_directory"])
    _emit_progress(
        "Evaluating gates",
        75,
        f"Comparing candidate v{run_dir.name} against hf://{repo_id}@{production_revision}",
    )
    (
        selected, revision, candidate_dir, decision, candidate_metrics, current_metrics
    ) = _evaluate_and_stage_candidate(
        run_dir, manifest, data_fingerprint, config_object, repo_id, token,
        production_revision=production_revision, load_metrics_fn=_load_current_metrics,
    )
    if not decision.promote:
        _emit_progress("Gate rejected", 100, decision.reason)
        return _write_latest_summary(output, {
            "status": "rejected", "run_directory": str(run_dir),
            "candidate_revision": revision, "feedback_count": len(records),
            "candidate_metrics": candidate_metrics, "current_metrics": current_metrics,
            "decision": decision.to_dict(),
        })

    published = _publish_and_reload(
        candidate_dir=candidate_dir, augmented=augmented, run_dir=run_dir, revision=revision,
        selected=selected, repo_id=repo_id, token=token, production_revision=production_revision,
        dataset_repo_id=dataset_repo_id, data_fingerprint=data_fingerprint,
        training_rows_total=training_rows_total, records=records,
        cumulative_feedback_rows=cumulative_feedback_rows, prev_meta=prev_meta,
        dataset_manifest=dataset_manifest, feedback_url=feedback_url, feedback_token=feedback_token,
    )
    _emit_progress("Promoted", 100, decision.reason)
    summary = {
        "status": "promoted", "run_directory": str(run_dir), "candidate_revision": revision,
        "published": published, "decision": decision.to_dict(), "feedback_consumed": len(records),
        "candidate_metrics": candidate_metrics, "current_metrics": current_metrics,
    }
    (candidate_dir / "promotion-summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return _write_latest_summary(output, summary)


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        stream=sys.stdout,
    )
    print(json.dumps(run_automated_retraining(), indent=2))
