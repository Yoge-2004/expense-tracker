"""Canonical data schema definitions for labeled transaction training examples.

Defines :class:`TransactionExample`, the typed record shared across dataset
fetchers, normalizers, feedback ingestion, and model training loaders.

Examples:
    Construct a canonical transaction example::

        from expense_ml.data.schema import TransactionExample
        ex = TransactionExample(text="Whole Foods Market", category="Groceries")
"""

from __future__ import annotations

from dataclasses import dataclass

REQUIRED_COLUMNS = ("text", "label", "source")
OPTIONAL_COLUMNS = ("source_label", "country", "currency", "language", "record_id")
ALL_COLUMNS = REQUIRED_COLUMNS + OPTIONAL_COLUMNS


@dataclass(frozen=True)
class TransactionExample:
    """Typed record representing a single labeled transaction training example."""
    text: str
    label: str
    source: str
    source_label: str = ""
    country: str = "unknown"
    currency: str = "unknown"
    language: str = "unknown"
    record_id: str = ""
