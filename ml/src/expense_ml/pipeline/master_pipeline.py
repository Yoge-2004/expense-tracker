"""End-to-end ML training orchestration pipeline for Expense Tracker categorization.

Coordinates dataset validation, deterministic splitting, classifier selection,
auxiliary model fitting, quality gates, and report export under a tracked run ID.
Delegates validation, classifier selection, and auxiliary training to dedicated
loosely coupled modules (SRP/DIP, <= 250 LOC).
"""

from __future__ import annotations

import argparse
import json
import logging
import platform
import sys
from dataclasses import asdict, replace
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
from tqdm.auto import tqdm

from ..config import TrainingConfig
from ..data.prepare import load_configured_datasets, save_prepared
from ..data.split import split_dataset
from ..data.taxonomy import CANONICAL_CATEGORIES
from ..reporting import (  # noqa: F401
    save_classification_figures,
    save_data_quality,
    save_dataset_figures,
    save_model_comparison,
    write_json,
    write_master_report,
)
from ..resources import configure_resources
from ..training.evaluate import (
    compare_models,
    evaluate_by_country,
    evaluate_model,
    save_result,
    validate_quality,
)
from ..training.train_baseline import train_tfidf
from .pipeline_auxiliary import fit_auxiliary_models
from .pipeline_classifier import (
    ClassifierDeps,
    refit_and_evaluate_selected,
    train_and_select_classifier,
)
from .pipeline_validation import assert_split_label_coverage as _assert_split_label_coverage
from .pipeline_validation import frame_fingerprint as _frame_fingerprint
from .pipeline_validation import read_fetch_manifest as _read_fetch_manifest
from .pipeline_validation import run_id as _run_id
from .pipeline_validation import stage as _stage
from .pipeline_validation import validate_training_frame as _validate_training_frame

PIPELINE_VERSION = "2.0.0"
logger = logging.getLogger(__name__)


def _build_classifier_deps() -> ClassifierDeps:
    """Assembles module-level hooks so callers and tests can override dependencies cleanly."""
    return ClassifierDeps(
        train_tfidf=train_tfidf,
        evaluate_model=evaluate_model,
        evaluate_by_country=evaluate_by_country,
        compare_models=compare_models,
        save_result=save_result,
        validate_quality=validate_quality,
        save_classification_figures=save_classification_figures,
    )


def train_all(
    frame: pd.DataFrame,
    cfg: TrainingConfig,
    run_dir: Path,
    *,
    include_transformer: bool = False,
    dataset_manifest: list[dict] | None = None,
) -> dict:
    """Runs baseline TF-IDF, optional transformer, and auxiliary model training stages."""
    run_dir.mkdir(parents=True, exist_ok=True)
    plots_dir = run_dir / "reports" / "figures"
    models_dir = run_dir / "models"
    run_cfg = replace(cfg, artifacts_dir=models_dir, model_dir=models_dir / "category-transformer")
    resources = configure_resources(cfg.cpu_threads, configure_torch=include_transformer, torch_threads=cfg.torch_threads)
    logger.info("Starting ML master pipeline run_id=%s include_transformer=%s", run_dir.name, include_transformer)

    manifest = {
        "status": "running",
        "run_id": run_dir.name,
        "pipeline_version": PIPELINE_VERSION,
        "created_at_utc": datetime.now(UTC).isoformat(),
        "python": sys.version,
        "platform": platform.platform(),
        "seed": cfg.seed,
        "taxonomy_categories": list(CANONICAL_CATEGORIES),
        "resources": resources,
        "datasets": dataset_manifest or [],
        "models": {},
    }

    frame, expected_labels = _validate_training_frame(frame)
    write_json(
        {
            "rows": len(frame),
            "classes": len(expected_labels),
            "fingerprint": _frame_fingerprint(frame),
            "class_counts": frame["label"].value_counts().to_dict(),
            "country_counts": frame["country"].value_counts().to_dict(),
            "source_counts": frame["source"].value_counts().to_dict(),
        },
        run_dir / "reports" / "dataset_summary.json",
    )

    deps = _build_classifier_deps()
    stages = [
        "dataset-validation",
        "split",
        "tfidf-validation",
        "optional-transformer-validation",
        "model-selection",
        "final-test",
        "merchant",
        "duplicates",
        "anomaly",
        "forecast",
        "reports",
    ]
    with tqdm(total=len(stages), unit="stage", desc="ML pipeline", disable=not cfg.progress) as bar:
        _stage(bar, "Dataset validation")
        save_dataset_figures(frame, plots_dir)
        write_json(save_data_quality(frame, plots_dir), run_dir / "reports" / "dataset_quality.json")
        bar.update(1)

        _stage(bar, "Leakage-safe split")
        splits = split_dataset(frame, cfg.seed, cfg.test_size, cfg.validation_size)
        _assert_split_label_coverage(splits, expected_labels)
        write_json(
            {
                "train_rows": len(splits.train),
                "validation_rows": len(splits.validation),
                "test_rows": len(splits.test),
                "india_holdout_rows": len(splits.india_holdout),
                "train_fingerprint": _frame_fingerprint(splits.train),
                "validation_fingerprint": _frame_fingerprint(splits.validation),
                "test_fingerprint": _frame_fingerprint(splits.test),
                "india_holdout_fingerprint": _frame_fingerprint(splits.india_holdout),
            },
            run_dir / "reports" / "split_summary.json",
        )
        bar.update(1)

        selected, selected_validation, validation_comparison = train_and_select_classifier(
            splits, cfg, run_cfg, run_dir, plots_dir, manifest,
            include_transformer=include_transformer, bar=bar, deps=deps,
        )

        _stage(bar, "Final refit + untouched test evaluation")
        selected_test, selected_india, final_country_metrics = refit_and_evaluate_selected(
            selected, selected_validation, validation_comparison,
            splits, cfg, run_cfg, run_dir, plots_dir, manifest, deps=deps,
        )
        bar.update(1)

        fit_auxiliary_models(splits, cfg, run_cfg, models_dir, run_dir, plots_dir, manifest, bar)

        _stage(bar, "Reports and export manifest")
        manifest["quality_gates"] = {
            "minimum_accuracy": cfg.minimum_accuracy,
            "minimum_macro_f1": cfg.minimum_macro_f1,
            "minimum_country_macro_f1": cfg.minimum_country_macro_f1,
            "minimum_india_macro_f1": cfg.minimum_india_macro_f1,
            "minimum_confidence_coverage": cfg.minimum_confidence_coverage,
            "minimum_high_confidence_accuracy": cfg.minimum_high_confidence_accuracy,
        }
        manifest["test_evaluation"] = asdict(selected_test)
        if selected_india is not None:
            manifest["india_holdout_evaluation"] = asdict(selected_india)
        manifest["country_test_metrics"] = final_country_metrics
        write_json(manifest, run_dir / "manifest.json")
        write_master_report(manifest, run_dir / "reports")
        bar.update(1)

    manifest["status"] = "completed"
    write_json(manifest, run_dir / "manifest.json")
    logger.info("Completed ML master pipeline run_id=%s selected=%s", run_dir.name, selected)
    return manifest


def load_input(config_path: Path, prepared_path: Path) -> tuple[pd.DataFrame, TrainingConfig, list[dict]]:
    """Loads the prepared training dataset from disk or triggers dataset fetching when absent."""
    import yaml

    raw = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    cfg = TrainingConfig.from_mapping(raw.get("training", {}))
    datasets = raw.get("datasets", [])
    cfg = TrainingConfig.from_env(TrainingConfig.from_mapping({**cfg.__dict__, "datasets": datasets}))
    if prepared_path.exists():
        logger.info("Loading prepared dataset from %s", prepared_path)
        return pd.read_parquet(prepared_path), cfg, _read_fetch_manifest(prepared_path)
    logger.info("Prepared dataset missing at %s; fetching configured datasets", prepared_path)
    frame = load_configured_datasets(
        cfg.datasets, cfg.data_dir, progress=cfg.progress, normalize_chunk_size=cfg.normalize_chunk_size,
    )
    save_prepared(frame, prepared_path)
    return frame, cfg, _read_fetch_manifest(prepared_path)


def main() -> None:
    """CLI entrypoint parsing arguments and executing the module workflow."""
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Master offline training pipeline for Expense Tracker ML")
    parser.add_argument("--config", type=Path, default=Path("config/datasets.yaml"))
    parser.add_argument("--prepared", type=Path, default=Path("data/prepared/transactions.parquet"))
    parser.add_argument("--output", type=Path, default=Path("artifacts/master-runs"))
    parser.add_argument("--with-transformer", action="store_true", help="Opt in to transformer training; disabled by default.")
    args = parser.parse_args()

    frame, cfg, dataset_manifest = load_input(args.config, args.prepared)
    run_dir = args.output / _run_id()
    manifest = train_all(
        frame, cfg, run_dir, include_transformer=args.with_transformer, dataset_manifest=dataset_manifest,
    )
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
