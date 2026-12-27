"""Classifier training, validation selection, and untouched test refit stages.

Uses Dependency Inversion via `ClassifierDeps` so callers and tests can inject
training, evaluation, and reporting hooks without tight module coupling (SRP/DIP).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path

from ..config import TrainingConfig
from ..data.sampling import balanced_training_sample
from ..reporting import write_json
from .pipeline_validation import country_gate, final_training_frame, model_key, stage

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ClassifierDeps:
    """Injected training, evaluation, and reporting callables (DIP)."""

    train_tfidf: Callable
    evaluate_model: Callable
    evaluate_by_country: Callable
    compare_models: Callable
    save_result: Callable
    validate_quality: Callable
    save_classification_figures: Callable


def _evaluate_validation_candidate(
    model,
    model_name: str,
    figure_prefix: str,
    splits,
    cfg: TrainingConfig,
    run_dir: Path,
    plots_dir: Path,
    manifest: dict,
    deps: ClassifierDeps,
):
    """Evaluates a candidate classifier on the validation split and records artifacts."""
    result = deps.evaluate_model(
        model,
        splits.validation,
        model_name,
        batch_size=cfg.eval_batch_size,
        confidence_threshold=cfg.confidence_threshold,
        progress=cfg.progress,
    )
    deps.save_result(result, run_dir / "reports" / f"{model_name}_validation.json")
    deps.save_classification_figures(result, plots_dir, f"{figure_prefix}-validation")
    country_metrics = deps.evaluate_by_country(
        model,
        splits.validation,
        f"{model_name}-validation",
        minimum_samples=cfg.minimum_country_samples,
        batch_size=cfg.eval_batch_size,
        confidence_threshold=cfg.confidence_threshold,
        progress=cfg.progress,
    )
    write_json(country_metrics, run_dir / "reports" / f"{model_name}_validation_country_metrics.json")
    manifest["models"][model_key(model_name)] = {
        "status": "trained",
        "artifact": f"models/category-{model_name}",
        "validation_accuracy": result.accuracy,
        "validation_macro_f1": result.macro_f1,
    }
    logger.info("%s validation: acc=%.4f macro_f1=%.4f", model_name, result.accuracy, result.macro_f1)
    return result


def train_and_select_classifier(
    splits,
    cfg: TrainingConfig,
    run_cfg: TrainingConfig,
    run_dir: Path,
    plots_dir: Path,
    manifest: dict,
    *,
    include_transformer: bool,
    bar,
    deps: ClassifierDeps,
):
    """Trains candidate classifiers on the training split and selects the best via validation."""
    train_sample = balanced_training_sample(splits.train, cfg.baseline_max_rows, cfg.seed)
    transformer_sample = balanced_training_sample(splits.train, cfg.transformer_max_rows, cfg.seed + 1)
    write_json(
        {
            "full_train_rows": len(splits.train),
            "baseline_rows": len(train_sample),
            "transformer_rows": len(transformer_sample),
            "baseline_country_counts": train_sample["country"].value_counts().to_dict(),
            "transformer_country_counts": transformer_sample["country"].value_counts().to_dict(),
            "baseline_class_counts": train_sample["label"].value_counts().to_dict(),
            "transformer_class_counts": transformer_sample["label"].value_counts().to_dict(),
        },
        run_dir / "reports" / "training_sampling.json",
    )

    validation_results = []
    trained_models: dict[str, object] = {}

    stage(bar, "TF-IDF + Logistic Regression — validation")
    tfidf = deps.train_tfidf(train_sample, run_cfg)
    validation_results.append(
        _evaluate_validation_candidate(tfidf, "tfidf", "TFIDF", splits, cfg, run_dir, plots_dir, manifest, deps)
    )
    trained_models["tfidf"] = tfidf
    bar.update(1)

    stage(bar, "Optional transformer classifier — validation")
    if include_transformer:
        if splits.validation.empty:
            raise ValueError("Transformer training requires a non-empty validation split.")
        from ..training.train_transformer import train_transformer

        transformer = train_transformer(transformer_sample, splits.validation, run_cfg)
        validation_results.append(
            _evaluate_validation_candidate(
                transformer, "transformer", "Transformer", splits, cfg, run_dir, plots_dir, manifest, deps
            )
        )
        trained_models["transformer"] = transformer
    else:
        manifest["models"]["category_transformer"] = {"status": "disabled"}
    bar.update(1)

    stage(bar, "Model selection from validation")
    validation_comparison = deps.compare_models(validation_results)
    selected = validation_comparison["selected"]
    if not selected or selected not in trained_models:
        raise ValueError("Validation model selection did not produce a trained category model.")
    selected_validation = next(result for result in validation_results if result.model_name == selected)
    deps.validate_quality(
        selected_validation,
        minimum_accuracy=cfg.minimum_accuracy,
        minimum_macro_f1=cfg.minimum_macro_f1,
        minimum_confidence_coverage=cfg.minimum_confidence_coverage,
        minimum_high_confidence_accuracy=cfg.minimum_high_confidence_accuracy,
    )
    manifest["selected_model"] = {
        "name": selected,
        "artifact": manifest["models"][model_key(selected)]["artifact"],
        "selection_metric": "validation_macro_f1",
        "validation_accuracy": selected_validation.accuracy,
        "validation_macro_f1": selected_validation.macro_f1,
    }
    write_json(validation_comparison, run_dir / "reports" / "model_selection_validation.json")
    logger.info("Selected classifier: %s (macro_f1=%.4f)", selected, selected_validation.macro_f1)
    bar.update(1)
    return selected, selected_validation, validation_comparison


def refit_and_evaluate_selected(
    selected: str,
    selected_validation,
    validation_comparison: dict,
    splits,
    cfg: TrainingConfig,
    run_cfg: TrainingConfig,
    run_dir: Path,
    plots_dir: Path,
    manifest: dict,
    *,
    deps: ClassifierDeps,
):
    """Refits the selected model on train+validation and enforces untouched test & holdout gates."""
    if selected == "transformer":
        from ..training.train_transformer import train_transformer

        final_train = final_training_frame(splits, cfg.transformer_max_rows, cfg.seed + 10)
        selected_model = train_transformer(final_train, None, run_cfg)
    else:
        final_train = final_training_frame(splits, cfg.baseline_max_rows, cfg.seed + 10)
        selected_model = deps.train_tfidf(final_train, run_cfg)
    manifest["models"][model_key(selected)]["final_training_rows"] = len(final_train)

    selected_test = deps.evaluate_model(
        selected_model, splits.test, selected,
        batch_size=cfg.eval_batch_size, confidence_threshold=cfg.confidence_threshold, progress=cfg.progress,
    )
    deps.save_result(selected_test, run_dir / "reports" / "category_test.json")
    deps.save_classification_figures(selected_test, plots_dir, f"{selected.title()}-test")
    final_country_metrics = deps.evaluate_by_country(
        selected_model, splits.test, f"{selected}-test",
        minimum_samples=cfg.minimum_country_samples, batch_size=cfg.eval_batch_size,
        confidence_threshold=cfg.confidence_threshold, progress=cfg.progress,
    )
    write_json(final_country_metrics, run_dir / "reports" / "category_test_country_metrics.json")
    deps.validate_quality(
        selected_test,
        minimum_accuracy=cfg.minimum_accuracy, minimum_macro_f1=cfg.minimum_macro_f1,
        minimum_confidence_coverage=cfg.minimum_confidence_coverage,
        minimum_high_confidence_accuracy=cfg.minimum_high_confidence_accuracy,
    )
    country_gate(final_country_metrics, cfg.minimum_country_macro_f1)

    selected_india = None
    if len(splits.india_holdout):
        selected_india = deps.evaluate_model(
            selected_model, splits.india_holdout, f"{selected}-india-holdout",
            batch_size=cfg.eval_batch_size, confidence_threshold=cfg.confidence_threshold, progress=cfg.progress,
        )
        deps.save_result(selected_india, run_dir / "reports" / "category_india_holdout.json")
        deps.validate_quality(
            selected_india,
            minimum_accuracy=cfg.minimum_accuracy, minimum_macro_f1=cfg.minimum_india_macro_f1,
            minimum_confidence_coverage=cfg.minimum_confidence_coverage,
            minimum_high_confidence_accuracy=cfg.minimum_high_confidence_accuracy,
        )

    metrics_update = {"test_accuracy": selected_test.accuracy, "test_macro_f1": selected_test.macro_f1}
    manifest["models"][model_key(selected)].update(metrics_update)
    manifest["selected_model"].update(metrics_update)
    write_json(
        {
            **validation_comparison,
            "selected": selected,
            "selected_validation": asdict(selected_validation),
            "selected_test": asdict(selected_test),
            "final_refit_training_rows": len(final_train),
            "accepted": True,
        },
        run_dir / "reports" / "model_comparison.json",
    )
    logger.info("Final test evaluation (%s): acc=%.4f macro_f1=%.4f", selected, selected_test.accuracy, selected_test.macro_f1)
    return selected_test, selected_india, final_country_metrics
