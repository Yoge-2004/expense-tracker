import pytest

from expense_ml.feedback.client import FeedbackClientError, count_training_feedback
from expense_ml.feedback.schema import FeedbackRecord
from expense_ml.feedback.validation import eligible_feedback, validate_feedback_rows


def _record(**overrides):
    values = {
        "feedback_id": "1",
        "transaction_id": "t1",
        "text": "coffee shop",
        "predicted_category": "shopping_retail",
        "corrected_category": "food_dining",
        "confidence": 0.8,
        "model_version": "category-transformer@1.0.0",
        "created_at": "2026-09-18T00:00:00Z",
        "training_status": "eligible",
    }
    values.update(overrides)
    return FeedbackRecord(**values)


def test_feedback_validator_rejects_unknown_categories():
    with pytest.raises(ValueError, match="Unknown category"):
        validate_feedback_rows([_record(corrected_category="not_real")])


def test_feedback_validator_rejects_conflicting_eligible_corrections():
    with pytest.raises(ValueError, match="Conflicting eligible feedback corrections"):
        validate_feedback_rows([
            _record(feedback_id="1", corrected_category="food_dining"),
            _record(feedback_id="2", corrected_category="transportation"),
        ])


def test_eligible_feedback_excludes_pending_records():
    records = [
        _record(feedback_id="1", training_status="eligible"),
        _record(feedback_id="2", training_status="pending"),
    ]
    result = eligible_feedback(records)
    assert [record.feedback_id for record in result] == ["1"]


@pytest.mark.parametrize("base_url", ["file:///etc", "ftp://host/path", "javascript:alert(1)", "http://"])
def test_feedback_client_rejects_non_http_urls(base_url):
    with pytest.raises(FeedbackClientError, match="http"):
        count_training_feedback(base_url, "token")


def test_eligible_feedback_includes_approved_and_excludes_dismissed():
    records = [
        _record(feedback_id="1", training_status="eligible"),
        _record(feedback_id="2", text="metro card", corrected_category="transportation", training_status="approved"),
        _record(feedback_id="3", text="unknown", training_status="dismissed"),
    ]
    result = eligible_feedback(records)
    assert [record.feedback_id for record in result] == ["1", "2"]


def test_resolve_conflicts_prefers_approved_over_eligible():
    records = [
        _record(feedback_id="1", corrected_category="transportation", training_status="eligible"),
        _record(feedback_id="2", corrected_category="food_dining", training_status="approved"),
    ]
    result = eligible_feedback(records, resolve_conflicts=True)
    assert [record.corrected_category for record in result] == ["food_dining"]


def test_build_training_frame_overrides_conflicting_base_label():
    import pandas as pd
    from expense_ml.training.dataset import build_training_frame

    base = pd.DataFrame([{"text": "coffee shop", "label": "shopping_retail", "source": "seed"}])
    feedback = [_record(feedback_id="1", text="coffee shop", corrected_category="food_dining", training_status="approved")]
    combined = build_training_frame(base, feedback)
    assert len(combined) == 1
    assert combined.iloc[0]["label"] == "food_dining"
