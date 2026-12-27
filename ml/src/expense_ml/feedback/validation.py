"""Feedback record validation, deduplication, and canonical taxonomy checks."""
from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable

from ..data.normalize import normalize_text
from ..data.taxonomy import CANONICAL_CATEGORIES
from .schema import FeedbackRecord

_ALLOWED_STATUSES = {"pending", "eligible", "approved", "dismissed", "rejected", "consumed"}
_TRAINABLE_STATUSES = {"eligible", "approved"}


def _pick_winning_category(group: list[FeedbackRecord]) -> str:
    """Resolve conflicting corrections deterministically: approved > eligible, majority, latest."""
    priority_counts: dict[str, int] = defaultdict(int)
    totals: Counter[str] = Counter()
    latest_key: dict[str, tuple[str, str]] = {}
    for rec in group:
        weight = 2 if rec.training_status == "approved" else 1
        priority_counts[rec.corrected_category] += weight
        totals[rec.corrected_category] += 1
        candidate_key = (rec.created_at, rec.feedback_id)
        prev = latest_key.get(rec.corrected_category)
        if prev is None or candidate_key > prev:
            latest_key[rec.corrected_category] = candidate_key

    return max(
        totals.keys(),
        key=lambda cat: (priority_counts[cat], totals[cat], latest_key[cat]),
    )


def validate_feedback_rows(
    records: Iterable[FeedbackRecord],
    *,
    resolve_conflicts: bool = False,
    check_conflicts: bool = True,
) -> list[FeedbackRecord]:
    """Validate and deterministically filter feedback eligible for training."""
    values = list(records)
    seen_ids: set[str] = set()
    conflicts: dict[str, set[str]] = defaultdict(set)
    trainable_by_text: dict[str, list[FeedbackRecord]] = defaultdict(list)
    valid: list[FeedbackRecord] = []

    for record in values:
        if not record.feedback_id.strip() or not record.transaction_id.strip():
            raise ValueError("Feedback identifiers must be non-empty")
        if record.feedback_id in seen_ids:
            raise ValueError(f"Duplicate feedback_id: {record.feedback_id}")
        seen_ids.add(record.feedback_id)

        text = normalize_text(record.text)
        if not text:
            raise ValueError(f"Feedback {record.feedback_id} has empty transaction text")
        if record.predicted_category not in CANONICAL_CATEGORIES:
            raise ValueError(f"Unknown category in predicted_category: {record.predicted_category}")
        if record.corrected_category not in CANONICAL_CATEGORIES:
            raise ValueError(f"Unknown category in corrected_category: {record.corrected_category}")
        if not 0 <= record.confidence <= 1:
            raise ValueError(f"Feedback {record.feedback_id} confidence must be between 0 and 1")
        if not record.model_version.strip():
            raise ValueError(f"Feedback {record.feedback_id} model_version must be non-empty")
        if record.training_status not in _ALLOWED_STATUSES:
            raise ValueError(
                f"Feedback {record.feedback_id} has unsupported training_status: {record.training_status}"
            )
        if record.training_status in _TRAINABLE_STATUSES:
            conflicts[text].add(record.corrected_category)
            trainable_by_text[text].append(record)

        valid.append(record)

    conflicting_texts = {text for text, labels in conflicts.items() if len(labels) > 1}
    if conflicting_texts and (resolve_conflicts or check_conflicts):
        if not resolve_conflicts:
            examples = sorted(conflicting_texts)[:10]
            raise ValueError(f"Conflicting eligible feedback corrections for normalized text: {examples}")
        winners = {
            text: _pick_winning_category(trainable_by_text[text])
            for text in conflicting_texts
        }
        valid = [
            record
            for record in valid
            if record.training_status not in _TRAINABLE_STATUSES
            or normalize_text(record.text) not in winners
            or record.corrected_category == winners[normalize_text(record.text)]
        ]

    return valid


def eligible_feedback(
    records: Iterable[FeedbackRecord],
    *,
    resolve_conflicts: bool = False,
    check_conflicts: bool = True,
) -> list[FeedbackRecord]:
    """Return validated records explicitly marked eligible or approved for training."""
    validated = validate_feedback_rows(
        records,
        resolve_conflicts=resolve_conflicts,
        check_conflicts=check_conflicts,
    )
    return [record for record in validated if record.training_status in _TRAINABLE_STATUSES]
