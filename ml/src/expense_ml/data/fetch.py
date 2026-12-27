"""External financial dataset fetcher with deterministic caching and schema extraction.

Downloads public transaction corpora, extracts canonical text/label/country
fields (including ChatML-formatted financial datasets), and caches normalized
Parquet snapshots keyed by fetch signature.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
from tqdm.auto import tqdm

from .fetch_extract import (
    NORMALIZATION_VERSION,
    _batch_to_rows,
    _cache_is_current,
    _cache_signature,
    _extract_finee_chatml,
    _extract_label,
    _extract_training_fields,
    _load_hf_split,
)
from .normalize import prepare_dataframe

__all__ = [
    "NORMALIZATION_VERSION",
    "FetchedDataset",
    "fetch_configured_datasets",
    "fetch_huggingface_dataset",
    "_batch_to_rows",
    "_cache_is_current",
    "_cache_signature",
    "_extract_finee_chatml",
    "_extract_label",
    "_extract_training_fields",
    "_load_hf_split",
]


@dataclass(frozen=True)
class FetchedDataset:
    """Container holding a fetched dataset DataFrame alongside its provenance metadata."""

    source: str
    dataset_id: str
    split: str
    rows: int
    cache_path: str
    cached: bool


def _normalize_dataset_shards(
    dataset,
    *,
    dataset_id: str,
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
    normalize_chunk_size: int,
    progress: bool,
    shard_dir: Path,
) -> list[Path]:
    if shard_dir.exists():
        for part in shard_dir.glob("*.parquet"):
            part.unlink()
    shard_dir.mkdir(parents=True, exist_ok=True)

    total = len(dataset)
    outer = tqdm(
        range(0, total, normalize_chunk_size),
        total=(total + normalize_chunk_size - 1) // normalize_chunk_size,
        desc=f"Fetching {source}",
        unit="chunks",
        disable=not progress,
    )
    shard_paths: list[Path] = []
    for shard_number, start in enumerate(outer):
        stop = min(start + normalize_chunk_size, total)
        rows = _batch_to_rows(dataset[start:stop])
        if len(rows) != stop - start:
            raise ValueError(
                f"Dataset '{dataset_id}' returned {len(rows)} rows for requested slice "
                f"[{start}:{stop}], expected {stop - start}."
            )

        batch_rows = []
        for offset, row in enumerate(rows):
            text, label = _extract_training_fields(
                row,
                dataset_id=dataset_id,
                text_column=text_column,
                label_column=label_column,
                dataset_format=dataset_format,
            )
            raw_id = f"{source}:{start + offset}:{text}:{label}"
            record_id = hashlib.sha1(raw_id.encode("utf-8"), usedforsecurity=False).hexdigest()
            batch_rows.append(
                {
                    "text": text,
                    "label": label,
                    "source": source,
                    "source_label": label,
                    "country": row.get(country_column) if country_column else default_country,
                    "currency": row.get(currency_column) if currency_column else default_currency,
                    "language": row.get(language_column) if language_column else default_language,
                    "record_id": record_id,
                }
            )
        batch_frame = prepare_dataframe(
            pd.DataFrame(batch_rows),
            progress=progress,
            chunk_size=normalize_chunk_size,
            canonicalize=True,
            strict_taxonomy=True,
        )
        part_path = shard_dir / f"part-{shard_number:05d}.parquet"
        batch_frame.to_parquet(part_path, index=False)
        shard_paths.append(part_path)
        outer.set_postfix(rows=stop)
    return shard_paths


def fetch_huggingface_dataset(
    dataset_id: str,
    text_column: str,
    label_column: str,
    source: str,
    split: str = "train",
    cache_dir: str | Path | None = None,
    progress: bool = True,
    force: bool = False,
    dataset_format: str | None = None,
    country_column: str | None = None,
    currency_column: str | None = None,
    language_column: str | None = None,
    default_country: str = "unknown",
    default_currency: str = "unknown",
    default_language: str = "unknown",
    normalize_chunk_size: int = 250_000,
    revision: str | None = None,
) -> tuple[pd.DataFrame, FetchedDataset]:
    """Fetch, validate, normalize, and cache one dataset with configuration provenance."""
    if default_country == "unknown" and source in {"finee-india", "synthetic-indian-transactions"}:
        default_country = "India"
    if default_currency == "unknown" and source in {"finee-india", "synthetic-indian-transactions"}:
        default_currency = "INR"

    target_dir = Path(cache_dir or "data/cache") / "normalized"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{source}.parquet"
    metadata_path = target.with_suffix(".json")
    signature = _cache_signature(
        dataset_id=dataset_id, split=split, source=source, text_column=text_column,
        label_column=label_column, dataset_format=dataset_format, country_column=country_column,
        currency_column=currency_column, language_column=language_column, default_country=default_country,
        default_currency=default_currency, default_language=default_language, revision=revision,
    )

    if target.exists() and metadata_path.exists() and not force and _cache_is_current(metadata_path, signature):
        frame = pd.read_parquet(target)
        return frame, FetchedDataset(source, dataset_id, split, len(frame), str(target), True)

    dataset = _load_hf_split(dataset_id, split, cache_dir, revision)
    shard_dir = target_dir / f"{source}.parts"
    shard_paths = _normalize_dataset_shards(
        dataset, dataset_id=dataset_id, source=source, text_column=text_column,
        label_column=label_column, dataset_format=dataset_format, country_column=country_column,
        currency_column=currency_column, language_column=language_column, default_country=default_country,
        default_currency=default_currency, default_language=default_language,
        normalize_chunk_size=normalize_chunk_size, progress=progress, shard_dir=shard_dir,
    )

    if shard_paths:
        frame = pd.concat((pd.read_parquet(path) for path in shard_paths), ignore_index=True)
    else:
        frame = pd.DataFrame(
            columns=["text", "label", "source", "source_label", "country", "currency", "language", "record_id"]
        )
    frame = prepare_dataframe(frame, progress=progress, chunk_size=normalize_chunk_size)
    frame.to_parquet(target, index=False)
    metadata_path.write_text(
        json.dumps(
            {
                "cache_signature": signature, "source": source, "dataset_id": dataset_id,
                "split": split, "rows": len(frame), "dataset_format": dataset_format,
                "normalization_version": NORMALIZATION_VERSION,
                "countries": sorted(frame["country"].dropna().unique().tolist()) if "country" in frame else [],
                "categories": sorted(frame["label"].dropna().unique().tolist()),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    for part_path in shard_paths:
        part_path.unlink(missing_ok=True)
    with contextlib.suppress(OSError):
        shard_dir.rmdir()
    return frame, FetchedDataset(source, dataset_id, split, len(frame), str(target), False)


def fetch_configured_datasets(
    config: list[dict],
    cache_dir: str | Path,
    progress: bool = True,
    force: bool = False,
) -> tuple[pd.DataFrame, list[dict]]:
    """Fetch every Hugging Face dataset declared in the training manifest."""
    frames: list[pd.DataFrame] = []
    manifests: list[dict] = []

    sources = [item for item in config if item.get("dataset_id")]
    for item in tqdm(sources, desc="Dataset sources", unit="dataset", disable=not progress):
        frame, fetched = fetch_huggingface_dataset(
            dataset_id=item["dataset_id"], text_column=item.get("text_column", ""),
            label_column=item.get("label_column", ""), source=item["source"],
            split=item.get("split", "train"), cache_dir=cache_dir, progress=progress, force=force,
            dataset_format=item.get("format"), country_column=item.get("country_column"),
            currency_column=item.get("currency_column"), language_column=item.get("language_column"),
            default_country=item.get("default_country", "unknown"),
            default_currency=item.get("default_currency", "unknown"),
            default_language=item.get("default_language", "unknown"),
            normalize_chunk_size=item.get("normalize_chunk_size", 250_000), revision=item.get("revision"),
        )
        frames.append(frame)
        manifests.append(
            {
                "source": fetched.source, "dataset_id": fetched.dataset_id, "split": fetched.split,
                "rows": fetched.rows, "cache_path": fetched.cache_path, "cached": fetched.cached,
            }
        )

    if not frames:
        raise ValueError("No Hugging Face datasets with dataset_id were configured.")
    combined = prepare_dataframe(pd.concat(frames, ignore_index=True), progress=progress, chunk_size=250_000)
    return combined, manifests
