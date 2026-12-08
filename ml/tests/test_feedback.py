import json
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

from expense_ml.feedback.client import (
    FeedbackClientError,
    count_training_feedback,
    fetch_training_feedback,
    mark_feedback_consumed,
)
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


@contextmanager
def _fake_spring_feedback_server():
    captured: list[dict] = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get("X-ML-Training-Token") != "secret-token":
                self.send_response(403)
                self.end_headers()
                return
            parsed = urlparse(self.path)
            params = parse_qs(parsed.query)
            if parsed.path == "/api/internal/ml/feedback":
                after = params.get("after", [None])[0]
                if after is None:
                    body = {
                        "records": [
                            {
                                "feedbackId": "fb1",
                                "transactionId": "101",
                                "text": "starbucks reserve",
                                "predictedCategory": "shopping_retail",
                                "correctedCategory": "food_dining",
                                "confidence": 0.62,
                                "modelVersion": "category-tfidf@local",
                                "createdAt": "2026-12-07T10:00:00",
                                "trainingStatus": "eligible",
                                "source": "spring-boot",
                            }
                        ],
                        "nextCursor": "101",
                    }
                else:
                    body = {
                        "records": [
                            {
                                "feedbackId": "fb2",
                                "transactionId": "102",
                                "text": "uber airport",
                                "predictedCategory": "utilities_services",
                                "correctedCategory": "transportation",
                                "confidence": 0.91,
                                "modelVersion": "category-tfidf@local",
                                "createdAt": "2026-12-07T10:05:00",
                                "trainingStatus": "approved",
                                "source": None,
                            }
                        ],
                        "nextCursor": None,
                    }
                encoded = json.dumps(body).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            if self.headers.get("X-ML-Training-Token") != "secret-token":
                self.send_response(403)
                self.end_headers()
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8")
            parsed_body = json.loads(raw) if raw else {}
            captured.append({"path": self.path, "body": parsed_body})
            encoded = json.dumps({"status": "ok", "consumed": len(parsed_body.get("feedbackIds", []))}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def log_message(self, format, *args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address
        yield f"http://{host}:{port}", captured
    finally:
        server.shutdown()
        server.server_close()


def test_feedback_record_from_mapping_accepts_spring_camel_case_and_snake_case():
    spring_record = FeedbackRecord.from_mapping({
        "feedbackId": "fb-1",
        "transactionId": "901",
        "text": "Swiggy order",
        "predictedCategory": "shopping_retail",
        "correctedCategory": "food_dining",
        "confidence": 0.77,
        "modelVersion": "category-tfidf@1",
        "createdAt": "2026-12-07T12:00:00",
        "trainingStatus": "eligible",
        "source": None,
    })
    assert spring_record.feedback_id == "fb-1"
    assert spring_record.corrected_category == "food_dining"
    assert spring_record.source == "spring-boot"

    snake_record = FeedbackRecord.from_mapping({
        "feedback_id": "fb-2",
        "transaction_id": "902",
        "text": "Metro card",
        "predicted_category": "shopping_retail",
        "corrected_category": "transportation",
        "confidence": 0.85,
        "model_version": "category-tfidf@1",
        "created_at": "2026-12-07T12:05:00Z",
        "training_status": "approved",
    })
    assert snake_record.feedback_id == "fb-2"
    assert snake_record.corrected_category == "transportation"

    with pytest.raises(ValueError, match="missing required fields"):
        FeedbackRecord.from_mapping({"feedbackId": "fb-3"})


def test_feedback_client_paginates_and_consumes_spring_boot_contract():
    with _fake_spring_feedback_server() as (base_url, captured):
        page1, cursor1 = fetch_training_feedback(base_url, "secret-token", limit=1)
        assert cursor1 == "101"
        assert [rec.feedback_id for rec in page1] == ["fb1"]

        page2, cursor2 = fetch_training_feedback(base_url, "secret-token", after_cursor=cursor1, limit=1)
        assert cursor2 is None
        assert [rec.feedback_id for rec in page2] == ["fb2"]
        assert page2[0].source == "spring-boot"

        mark_feedback_consumed(base_url, "secret-token", [page1[0].feedback_id, page2[0].feedback_id])
        assert captured == [
            {
                "path": "/api/internal/ml/feedback/consume",
                "body": {"feedbackIds": ["fb1", "fb2"]},
            }
        ]


def test_fetch_training_feedback_defers_conflicts_for_global_training_resolution():
    import pandas as pd

    from expense_ml.training.dataset import build_training_frame

    class ConflictHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            params = parse_qs(urlparse(self.path).query)
            after = params.get("after", [None])[0]
            if after is None:
                body = {
                    "records": [
                        {
                            "feedbackId": "fb1",
                            "transactionId": "101",
                            "text": "amazon marketplace",
                            "predictedCategory": "utilities_services",
                            "correctedCategory": "food_dining",
                            "confidence": 0.60,
                            "modelVersion": "category-tfidf@1",
                            "createdAt": "2026-12-07T09:00:00",
                            "trainingStatus": "eligible",
                        },
                        {
                            "feedbackId": "fb2",
                            "transactionId": "102",
                            "text": "amazon marketplace",
                            "predictedCategory": "utilities_services",
                            "correctedCategory": "shopping_retail",
                            "confidence": 0.70,
                            "modelVersion": "category-tfidf@1",
                            "createdAt": "2026-12-07T09:05:00",
                            "trainingStatus": "eligible",
                        },
                    ],
                    "nextCursor": "102",
                }
            else:
                body = {
                    "records": [
                        {
                            "feedbackId": "fb3",
                            "transactionId": "103",
                            "text": "AMAZON MARKETPLACE",
                            "predictedCategory": "utilities_services",
                            "correctedCategory": "shopping_retail",
                            "confidence": 0.85,
                            "modelVersion": "category-tfidf@1",
                            "createdAt": "2026-12-07T09:10:00",
                            "trainingStatus": "eligible",
                        }
                    ],
                    "nextCursor": None,
                }
            encoded = json.dumps(body).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def log_message(self, format, *args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), ConflictHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address
        base_url = f"http://{host}:{port}"

        with pytest.raises(ValueError, match="Conflicting eligible feedback corrections"):
            fetch_training_feedback(base_url, "secret-token", limit=2, check_conflicts=True)

        records = []
        cursor = None
        while True:
            page, cursor = fetch_training_feedback(
                base_url,
                "secret-token",
                after_cursor=cursor,
                limit=2,
                check_conflicts=False,
            )
            records.extend(page)
            if not cursor:
                break

        assert [rec.feedback_id for rec in records] == ["fb1", "fb2", "fb3"]

        base = pd.DataFrame([{"text": "coffee house", "label": "food_dining", "source": "seed"}])
        combined = build_training_frame(base, records, resolve_conflicts=True)
        amazon_rows = combined.loc[combined["text"] == "amazon marketplace"]
        assert len(amazon_rows) == 1
        assert amazon_rows.iloc[0]["label"] == "shopping_retail"
    finally:
        server.shutdown()
        server.server_close()
