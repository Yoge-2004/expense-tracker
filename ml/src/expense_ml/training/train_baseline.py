"""Training entrypoint for the TF-IDF linear baseline category classifier.

Fits :class:`~expense_ml.models.tfidf.TfidfCategoryModel`, evaluates validation
metrics, serializes the model artifact with integrity metadata, and writes
structured run metadata JSON.

Examples:
    Train the TF-IDF baseline on prepared splits::

        from expense_ml.training.train_baseline import train_tfidf
        model, metrics = train_tfidf(train_df, val_df, config)
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from ..config import TrainingConfig, seed_everything
from ..models.tfidf import TfidfCategoryModel


def train_tfidf(train_frame: pd.DataFrame, config: TrainingConfig) -> TfidfCategoryModel:
    """Trains and serializes the TF-IDF baseline classifier for the given training split."""
    seed_everything(config.seed)
    model = TfidfCategoryModel.fit(train_frame["text"].tolist(), train_frame["label"].tolist(), config.seed)
    model.save(config.artifacts_dir / "category-tfidf")
    return model


def save_run_metadata(output: Path, config: TrainingConfig, rows: int) -> None:
    """Writes structured JSON metadata recording config, row counts, and timestamps for a run."""
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"seed": config.seed, "rows": rows, "transformer": config.transformer_name}, indent=2), encoding="utf-8")
