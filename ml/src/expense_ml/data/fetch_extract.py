"""Row extraction, batch normalization, HF loading, and cache helpers for external dataset fetching."""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections.abc import Mapping, Sequence
from pathlib import Path

from .taxonomy import SOURCE_LABEL_MAP

NORMALIZATION_VERSION = "2.2"


def _extract_label(row: dict, label_column: str):
    if "." not in label_column:
        return row.get(label_column)
    current = row.get(label_column.split(".")[0])
    for part in label_column.split(".")[1:]:
        current = current.get(part) if isinstance(current, dict) else None
    return current


def _extract_finee_chatml(row: dict) -> tuple[str, str | None]:
    messages = row.get("messages")
    if not isinstance(messages, list):
        raise TypeError("FinEE ChatML row must contain a list-valued 'messages' field.")

    user_content = None
    assistant_content = None
    for message in messages:
        if not isinstance(message, dict):
            continue
        role = message.get("role")
        if role == "user" and user_content is None:
            user_content = message.get("content")
        elif role == "assistant" and assistant_content is None:
            assistant_content = message.get("content")

    if not isinstance(user_content, str) or not user_content.strip():
        raise ValueError("FinEE ChatML row has no non-empty user message content.")
    if not isinstance(assistant_content, str) or not assistant_content.strip():
        raise ValueError("FinEE ChatML row has no non-empty assistant message content.")

    transaction_text = re.sub(
        r"^\s*extract financial entities from\s*:\s*",
        "",
        user_content.strip(),
        flags=re.IGNORECASE,
    )

    payload_text = assistant_content.strip()
    if payload_text.startswith("```"):
        lines = payload_text.splitlines()
        if lines and lines[0].strip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        payload_text = "\n".join(lines).strip()
        if payload_text.lower().startswith("json"):
            payload_text = payload_text[4:].lstrip()

    try:
        payload = json.loads(payload_text)
    except json.JSONDecodeError as exc:
        raise ValueError("FinEE assistant content is not valid JSON.") from exc

    if not isinstance(payload, dict):
        raise TypeError("FinEE assistant JSON must be an object.")
    category = payload.get("category")
    if category is None or not str(category).strip():
        return transaction_text, None

    return transaction_text, str(category)


def _extract_training_fields(
    row: dict,
    *,
    dataset_id: str,
    text_column: str,
    label_column: str,
    dataset_format: str | None,
) -> tuple[object, object]:
    if dataset_format == "finee-chatml":
        return _extract_finee_chatml(row)

    if text_column not in row:
        raise KeyError(f"Dataset '{dataset_id}' does not contain text column '{text_column}'.")
    return row[text_column], _extract_label(row, label_column)


def _batch_to_rows(batch: object) -> list[dict]:
    """Normalize Hugging Face columnar batches and lightweight row-mapping test doubles."""
    if isinstance(batch, Mapping):
        keys = list(batch)
        if not keys:
            return []
        columns = {key: batch[key] for key in keys}
        try:
            lengths = {len(values) for values in columns.values()}
        except TypeError as exc:
            raise TypeError("Dataset batch columns must be sized sequences.") from exc
        if len(lengths) != 1:
            raise ValueError("Dataset batch columns have inconsistent lengths.")
        row_count = next(iter(lengths))
        return [{key: columns[key][index] for key in keys} for index in range(row_count)]

    if isinstance(batch, Sequence) and not isinstance(batch, (str, bytes, bytearray)):
        rows: list[dict] = []
        for index, value in enumerate(batch):
            if not isinstance(value, Mapping):
                raise TypeError(f"Dataset row {index} must be a mapping, got {type(value).__name__}.")
            rows.append(dict(value))
        return rows

    raise TypeError(
        "Dataset slice must be either a mapping of column sequences or a sequence of row mappings."
    )


def _cache_signature(
    *,
    dataset_id: str,
    split: str,
    source: str,
    text_column: str,
    label_column: str,
    dataset_format: str | None,
    country_column: str | None,
    currency_column: str | None,
    language_column: str | None,
    default_country: str,
    default_currency: str,
    default_language: str,
    revision: str | None = None,
) -> dict:
    mapping = SOURCE_LABEL_MAP.get(source)
    if mapping is None:
        raise ValueError(f"No canonical taxonomy mapping is registered for source '{source}'.")
    payload = {
        "normalization_version": NORMALIZATION_VERSION,
        "dataset_id": dataset_id,
        "split": split,
        "source": source,
        "text_column": text_column,
        "label_column": label_column,
        "dataset_format": dataset_format,
        "country_column": country_column,
        "currency_column": currency_column,
        "language_column": language_column,
        "default_country": default_country,
        "default_currency": default_currency,
        "default_language": default_language,
        "taxonomy_mapping": dict(sorted(mapping.items())),
    }
    if revision:
        payload["revision"] = revision
    fingerprint = hashlib.sha256(
        json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()
    return {"fingerprint": fingerprint, **payload}


def _cache_is_current(metadata_path: Path, expected_signature: dict) -> bool:
    try:
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    return metadata.get("cache_signature") == expected_signature


def _load_hf_split(dataset_id: str, split: str, cache_dir: str | Path | None, revision: str | None):
    from datasets import load_dataset
    from datasets.exceptions import DatasetNotFoundError

    hf_token = os.getenv("HF_TOKEN") or None
    try:
        return load_dataset(
            dataset_id,
            split=split,
            cache_dir=str(cache_dir) if cache_dir else None,
            token=hf_token,
            revision=revision,
        )
    except DatasetNotFoundError as exc:
        if "gated dataset" in str(exc).lower():
            if not hf_token:
                raise RuntimeError(
                    f"Hugging Face dataset '{dataset_id}' is gated and requires authentication. "
                    "In Kaggle, attach a Secret named 'HF_TOKEN' containing a Hugging Face "
                    "access token with permission to this dataset."
                ) from exc
            raise RuntimeError(
                f"Hugging Face authentication was provided, but access to gated dataset "
                f"'{dataset_id}' was not granted for that token."
            ) from exc
        raise
