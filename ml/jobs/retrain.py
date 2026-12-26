from __future__ import annotations

import gc
import json
import os
import shutil
from pathlib import Path

from expense_ml.feedback.client import (
    count_training_feedback,
    fetch_training_feedback,
    mark_feedback_consumed,
)
from expense_ml.training.candidate import build_candidate_manifest
from expense_ml.training.dataset import build_training_frame, training_data_fingerprint
from expense_ml.training.job import run_training_job
from expense_ml.training.promotion import evaluate_candidate, write_promotion_decision


def should_retrain(new_feedback_count: int, threshold: int, scheduled: bool, force: bool = False) -> bool:
    """Decide whether an automation run has enough new information."""
    if force:
        return True
    if new_feedback_count < 0 or threshold < 1:
        raise ValueError("new_feedback_count must be >= 0 and threshold must be >= 1")
    return scheduled and new_feedback_count >= threshold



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
                repo_id=target_repo,
                repo_type=repo_type,
                filename=filename,
                revision=target_rev,
                token=token,
            )
            frame = pd.read_parquet(local_path)
            if not frame.empty and {"text", "label"}.issubset(frame.columns):
                return frame, {
                    "source": "hf_cumulative_dataset",
                    "repo_id": target_repo,
                    "repo_type": repo_type,
                    "filename": filename,
                    "revision": target_rev,
                    "rows": int(len(frame)),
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
            repo_id=repo_id,
            repo_type="model",
            filename="metrics.json",
            revision=revision,
            token=token,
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

    # Bundle all auxiliary fleet models trained in the run
    auxiliary_names = [
        "merchant-similarity",
        "duplicate-similarity",
        "transaction-anomaly",
        "spending-forecast",
    ]
    for aux_name in auxiliary_names:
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
            feedback_url,
            feedback_token,
            after_cursor=cursor,
            check_conflicts=False,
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
    decision = evaluate_candidate(
        candidate_metrics,
        _load_current_metrics(repo_id, token, revision=production_revision),
        minimum_accuracy=config_object.minimum_accuracy,
        minimum_macro_f1=config_object.minimum_macro_f1,
    )
    write_promotion_decision(decision, candidate_dir / "promotion.json")
    (candidate_dir / "metrics.json").write_text(
        json.dumps(candidate_metrics, indent=2), encoding="utf-8"
    )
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
    from expense_ml.master_pipeline import load_input

    rebuild_base = os.getenv("EXPENSE_ML_REBUILD_BASE_DATASET", "0") == "1"
    prev_frame, prev_meta = (None, None)
    if not rebuild_base:
        prev_frame, prev_meta = _load_previous_training_dataset(
            repo_id,
            token,
            revision=production_revision,
            dataset_repo_id=dataset_repo_id,
        )

    if prev_frame is not None:
        base_frame = prev_frame
        raw_cfg = yaml.safe_load(config.read_text(encoding="utf-8")) or {}
        base_cfg = TrainingConfig.from_mapping(raw_cfg.get("training", {}))
        config_object = TrainingConfig.from_env(
            TrainingConfig.from_mapping({**base_cfg.__dict__, "datasets": raw_cfg.get("datasets", [])})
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

    feedback_count = count_training_feedback(feedback_url, feedback_token) if (feedback_url and feedback_token) else 0
    if not should_retrain(feedback_count, threshold, scheduled, force=force):
        return _write_latest_summary(output, {
            "status": "skipped",
            "reason": "insufficient_new_feedback",
            "feedback_count": feedback_count,
            "threshold": threshold,
        })

    repo_id = os.getenv("HF_MODEL_REPO", "").strip()
    token = os.getenv("HF_TOKEN", "").strip()
    if not repo_id or not token:
        raise RuntimeError("HF_MODEL_REPO and HF_TOKEN are required before running retraining")
    production_revision = os.getenv("HF_MODEL_PRODUCTION_REVISION", "production").strip() or "production"

    records = _collect_feedback_records(feedback_url, feedback_token)

    dataset_repo_id = os.getenv("HF_DATASET_REPO", "").strip() or None
    (
        augmented,
        config_object,
        dataset_manifest,
        prev_meta,
        training_rows_total,
        cumulative_feedback_rows,
        data_fingerprint,
    ) = _prepare_augmented_training_data(
        config,
        prepared,
        output,
        records,
        repo_id=repo_id,
        token=token,
        production_revision=production_revision,
        dataset_repo_id=dataset_repo_id,
    )

    manifest = run_training_job(
        config,
        augmented,
        output,
        include_transformer=os.getenv("EXPENSE_ML_NO_TRANSFORMER") != "1",
        dataset_manifest=dataset_manifest,
    )
    run_dir = Path(manifest["run_directory"])
    selected, revision, candidate_dir, decision = _evaluate_and_stage_candidate(
        run_dir,
        manifest,
        data_fingerprint,
        config_object,
        repo_id,
        token,
        production_revision=production_revision,
    )
    if not decision.promote:
        return _write_latest_summary(output, {
            "status": "rejected",
            "run_directory": str(run_dir),
            "candidate_revision": revision,
            "decision": decision.to_dict(),
        })

    try:
        from .publish import publish_candidate, wait_for_space_revision
    except ImportError:
        from publish import publish_candidate, wait_for_space_revision

    space_repo = os.getenv("HF_SPACE_REPO", "Yoge-2004/expense-tracker-backend").strip() or None
    space_url = os.getenv("HF_SPACE_URL", "https://yoge-2004-expense-tracker-backend.hf.space").strip()
    # Stage the transformed, training-ready cumulative dataset alongside the promoted model
    # so the next retraining run starts from baseline + all previously corrected samples + new corrections.
    _stage_cumulative_dataset(
        candidate_dir,
        augmented,
        run_id=run_dir.name,
        revision=revision,
        data_fingerprint=data_fingerprint,
        training_rows_total=training_rows_total,
        new_feedback_rows=len(records),
        cumulative_feedback_rows=cumulative_feedback_rows,
        prev_meta=prev_meta,
        dataset_manifest=dataset_manifest,
    )

    published = publish_candidate(
        candidate_dir,
        repo_id=repo_id,
        revision=revision,
        token=token,
        private=os.getenv("HF_MODEL_PRIVATE", "1") == "1",
        production_revision=production_revision,
        space_repo_id=space_repo,
        space_url=space_url or None,
        model_type=selected,
        dataset_repo_id=dataset_repo_id,
    )
    # Mark feedback consumed as soon as the promoted model is committed to HF Hub so a slow
    # Space restart timeout cannot leave already-trained feedback unconsumed.
    if records and feedback_url and feedback_token:
        mark_feedback_consumed(feedback_url, feedback_token, [record.feedback_id for record in records])
    if published.get("space_restarted") and space_url:
        wait_for_space_revision(
            space_url,
            published["production_revision"],
            expected_run_id=run_dir.name,
            timeout_seconds=int(os.getenv("EXPENSE_ML_SPACE_HEALTH_TIMEOUT", "600")),
            interval_seconds=int(os.getenv("EXPENSE_ML_SPACE_HEALTH_INTERVAL", "10")),
        )

    summary = {
        "status": "promoted",
        "run_directory": str(run_dir),
        "candidate_revision": revision,
        "published": published,
        "decision": decision.to_dict(),
        "feedback_consumed": len(records),
    }
    (candidate_dir / "promotion-summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return _write_latest_summary(output, summary)


if __name__ == "__main__":
    print(json.dumps(run_automated_retraining(), indent=2))
