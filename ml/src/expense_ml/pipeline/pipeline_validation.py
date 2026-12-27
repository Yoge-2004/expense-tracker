"""Validation, fingerprinting, and invariant helpers for the ML master pipeline.

Keeps data hygiene, label coverage checks, country quality gates, and manifest
I/O cleanly separated from model orchestration (SRP).
"""

from __future__ import annotations

import hashlib
import json
import logging
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

from ..data.sampling import balanced_training_sample
from ..data.taxonomy import CANONICAL_CATEGORIES

logger = logging.getLogger(__name__)


def run_id() -> str:
    """Generates a deterministic UTC timestamp identifier for a pipeline run."""
    return datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")


def text_frame(frame: pd.DataFrame) -> pd.DataFrame:
    """Normalizes required text/label columns and drops blank rows."""
    missing = {"text", "label"} - set(frame.columns)
    if missing:
        raise ValueError(f"Prepared data is missing required columns: {sorted(missing)}")
    out = frame.copy()
    out["text"] = out["text"].fillna("").astype(str)
    out["label"] = out["label"].fillna("").astype(str)
    out = out[(out["text"].str.strip() != "") & (out["label"].str.strip() != "")]
    if "source" not in out:
        out["source"] = "unknown"
    if "country" not in out:
        out["country"] = "unknown"
    out["source"] = out["source"].fillna("unknown").astype(str)
    out["country"] = out["country"].fillna("unknown").astype(str)
    return out.reset_index(drop=True)


def frame_fingerprint(frame: pd.DataFrame) -> str:
    """Computes a canonical SHA-256 fingerprint over the key dataset columns."""
    columns = [c for c in ("text", "label", "source", "country", "currency", "language") if c in frame]
    payload = frame.loc[:, columns].sort_values(columns).to_json(orient="records", force_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def stage(bar, name: str) -> None:
    """Updates the progress bar description and logs the active pipeline stage."""
    logger.info("Pipeline stage: %s", name)
    bar.set_description(name)
    bar.refresh()


def country_gate(country_metrics: dict[str, dict], minimum_macro_f1: float) -> None:
    """Enforces per-country macro-F1 floor before accepting a trained classifier."""
    failures = []
    for country, result in sorted(country_metrics.items()):
        score = float(result["macro_f1"])
        if score < minimum_macro_f1:
            failures.append(f"{country}: macro_f1={score:.4f} < {minimum_macro_f1:.4f}")
    if failures:
        logger.error("Country quality gate failed: %s", "; ".join(failures))
        raise ValueError("Country quality gate failed: " + "; ".join(failures))


def read_fetch_manifest(prepared_path: Path) -> list[dict]:
    """Reads and validates the optional dataset fetch manifest adjacent to prepared data."""
    path = prepared_path.parent / "fetch_manifest.json"
    if not path.exists():
        return []
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        logger.error("Invalid JSON in fetch manifest %s: %s", path, exc)
        raise ValueError(f"Invalid dataset fetch manifest: {path}") from exc
    if not isinstance(value, list):
        raise TypeError(f"Dataset fetch manifest must be a list: {path}")
    return value


def assert_split_label_coverage(splits, expected_labels: set[str]) -> None:
    """Verifies every expected canonical label appears in train, validation, and test splits."""
    checks = {"train": splits.train, "validation": splits.validation, "test": splits.test}
    failures = []
    for name, frame in checks.items():
        actual = set(frame["label"].dropna().astype(str))
        missing = sorted(expected_labels - actual)
        if missing:
            failures.append(f"{name} is missing labels: {missing}")
    if failures:
        logger.error("Label coverage invariant failed: %s", "; ".join(failures))
        raise ValueError("Label coverage invariant failed: " + "; ".join(failures))


def model_key(name: str) -> str:
    """Maps a short model identifier to its manifest model key."""
    return "category_transformer" if name == "transformer" else "category_tfidf"


def final_training_frame(splits, max_rows: int, seed: int) -> pd.DataFrame:
    """Combines train and validation splits into a balanced final refit sample."""
    combined = pd.concat([splits.train, splits.validation], ignore_index=True)
    return balanced_training_sample(combined, max_rows, seed)


def validate_training_frame(frame: pd.DataFrame) -> tuple[pd.DataFrame, set[str]]:
    """Validates minimum corpus size, canonical taxonomy membership, and class cardinality."""
    validated = text_frame(frame)
    if len(validated) < 20:
        raise ValueError("Training corpus is too small for a reliable train/validation/test evaluation.")
    unexpected = sorted(set(validated["label"]) - set(CANONICAL_CATEGORIES))
    if unexpected:
        raise ValueError(f"Prepared data contains non-canonical labels: {unexpected}")
    expected_labels = set(validated["label"].unique())
    if len(expected_labels) < 2:
        raise ValueError("Training corpus must contain at least two categories.")
    logger.info(
        "Validated training frame: rows=%d classes=%d",
        len(validated),
        len(expected_labels),
    )
    return validated, expected_labels
