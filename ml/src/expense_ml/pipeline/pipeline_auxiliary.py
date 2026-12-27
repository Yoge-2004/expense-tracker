"""Auxiliary model training stages for the Expense Tracker ML pipeline.

Trains and exports merchant similarity, duplicate detection, transaction anomaly
detection, and spending forecast artifacts independently of classifier selection (SRP).
"""

from __future__ import annotations

import logging
from pathlib import Path

from ..config import TrainingConfig
from ..data.sampling import balanced_training_sample
from ..models.auxiliary import (
    DuplicateSimilarityModel,
    MerchantSimilarityIndex,
    SpendingForecastModel,
    TransactionAnomalyModel,
)
from ..reporting import save_anomaly_figure, save_spending_forecast, write_json
from .pipeline_validation import stage

logger = logging.getLogger(__name__)


def fit_auxiliary_models(
    splits,
    cfg: TrainingConfig,
    run_cfg: TrainingConfig,
    models_dir: Path,
    run_dir: Path,
    plots_dir: Path,
    manifest: dict,
    bar,
) -> None:
    """Fits and persists all auxiliary ML artifacts and updates the run manifest."""
    stage(bar, "Merchant similarity")
    merchant_sample = balanced_training_sample(splits.train, cfg.max_merchants, cfg.seed + 3)
    merchant = MerchantSimilarityIndex.fit(merchant_sample["text"].tolist(), max_merchants=cfg.max_merchants)
    merchant.save(models_dir / "merchant-similarity")
    manifest["models"]["merchant_similarity"] = {
        "status": "trained",
        "artifact": "models/merchant-similarity",
        "training_rows": len(merchant_sample),
    }
    logger.info("Trained merchant similarity index on %d rows", len(merchant_sample))
    bar.update(1)

    stage(bar, "Duplicate similarity")
    duplicate_sample = balanced_training_sample(splits.train, cfg.duplicate_max_rows, cfg.seed + 4)
    duplicate = DuplicateSimilarityModel.fit(duplicate_sample["text"].tolist(), max_rows=cfg.duplicate_max_rows)
    pairs = duplicate.duplicate_pairs()
    duplicate.save(models_dir / "duplicate-similarity")
    write_json(
        {
            "indexed_rows": len(duplicate_sample),
            "candidate_pairs": len(pairs),
            "threshold": 0.92,
            "examples": pairs[:1000],
        },
        run_dir / "reports" / "duplicate_candidates.json",
    )
    manifest["models"]["duplicate_similarity"] = {
        "status": "trained",
        "artifact": "models/duplicate-similarity",
        "training_rows": len(duplicate_sample),
    }
    logger.info("Trained duplicate similarity index: rows=%d candidate_pairs=%d", len(duplicate_sample), len(pairs))
    bar.update(1)

    stage(bar, "Transaction anomaly detection")
    if "amount" not in splits.train.columns:
        manifest["models"]["transaction_anomaly"] = {
            "status": "not_applicable",
            "reason": "No amount feature is present in the configured category datasets.",
        }
        logger.info("Skipping transaction anomaly detection: no amount column")
    else:
        anomaly_sample = balanced_training_sample(splits.train, run_cfg.anomaly_max_rows, run_cfg.seed + 5)
        anomaly, scored = TransactionAnomalyModel.fit(anomaly_sample, run_cfg.seed)
        anomaly.save(models_dir / "transaction-anomaly")
        save_anomaly_figure(scored["anomaly_score"].to_numpy(), plots_dir)
        write_json(
            {
                "rows": len(scored),
                "anomalies": int(scored["is_anomaly"].sum()),
                "anomaly_rate": float(scored["is_anomaly"].mean()),
                "features": anomaly.feature_columns,
            },
            run_dir / "reports" / "anomaly_report.json",
        )
        manifest["models"]["transaction_anomaly"] = {
            "status": "trained",
            "artifact": "models/transaction-anomaly",
            "training_rows": len(splits.train),
        }
        logger.info("Trained transaction anomaly model: rows=%d anomalies=%d", len(scored), int(scored["is_anomaly"].sum()))
    bar.update(1)

    stage(bar, "Spending forecast")
    date_columns = {"date", "transaction_date", "timestamp", "datetime"}
    amount_columns = {"amount", "value", "transaction_amount"}
    if not date_columns.intersection(splits.train.columns) or not amount_columns.intersection(splits.train.columns):
        manifest["models"]["spending_forecast"] = {
            "status": "not_applicable",
            "reason": "Category datasets do not provide transaction date and amount fields.",
        }
        logger.info("Skipping spending forecast: missing date or amount columns")
    else:
        forecast_sample = balanced_training_sample(splits.train, run_cfg.forecast_max_rows, run_cfg.seed + 6)
        forecaster, forecast = SpendingForecastModel.fit(forecast_sample, run_cfg.seed)
        forecaster.save(models_dir / "spending-forecast")
        write_json(
            {
                "mae": forecast.mae,
                "rmse": forecast.rmse,
                "r2": forecast.r2,
                "holdout_days": len(forecast.actual),
            },
            run_dir / "reports" / "spending_forecast.json",
        )
        save_spending_forecast(forecast.actual, forecast.predicted, plots_dir)
        manifest["models"]["spending_forecast"] = {
            "status": "trained",
            "artifact": "models/spending-forecast",
            "training_rows": len(splits.train),
        }
        logger.info("Trained spending forecast model: mae=%.4f rmse=%.4f", forecast.mae, forecast.rmse)
    bar.update(1)
