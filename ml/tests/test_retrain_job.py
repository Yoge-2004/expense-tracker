import importlib.util
import json
import sys
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from expense_ml.jobs.retrain import run_automated_retraining, should_retrain
from expense_ml.jobs.retrain_staging import _extract_metrics_from_manifest


def test_retrain_waits_until_feedback_threshold_or_force():
    assert should_retrain(new_feedback_count=499, threshold=500, scheduled=True) is False
    assert should_retrain(new_feedback_count=500, threshold=500, scheduled=True) is True
    assert should_retrain(new_feedback_count=1, threshold=500, scheduled=False) is False
    assert should_retrain(new_feedback_count=1, threshold=500, scheduled=False, force=True) is True


def test_extract_metrics_from_manifest_reads_selected_model_scores():
    extracted = _extract_metrics_from_manifest(
        {
            "run_id": "20260918T064102Z",
            "selected_model": {
                "name": "tfidf",
                "test_accuracy": 0.9929,
                "test_macro_f1": 0.9932,
            },
        },
        "production",
    )
    assert extracted is not None
    assert extracted["test_accuracy"] == pytest.approx(0.9929)
    assert extracted["test_macro_f1"] == pytest.approx(0.9932)
    assert extracted["model_name"] == "tfidf"


def test_publish_module_imports_from_jobs_directory_without_ml_package(monkeypatch):
    jobs_dir = Path(__file__).resolve().parents[1] / "jobs"
    monkeypatch.syspath_prepend(str(jobs_dir))
    spec = importlib.util.spec_from_file_location("standalone_publish_check", jobs_dir / "publish.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.pop("standalone_publish_check", None)
    spec.loader.exec_module(module)
    assert callable(module.publish_candidate)


@contextmanager
def _fake_count_server(eligible_count: int):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get("X-ML-Training-Token") != "train-token":
                self.send_response(403)
                self.end_headers()
                return
            if self.path == "/api/internal/ml/feedback/count":
                encoded = json.dumps({"eligibleCount": eligible_count}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)
                return
            self.send_response(404)
            self.end_headers()

        def log_message(self, format, *args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address
        yield f"http://{host}:{port}"
    finally:
        server.shutdown()
        server.server_close()


def test_run_automated_retraining_skips_below_threshold_without_hf_token(monkeypatch, tmp_path):
    output_dir = tmp_path / "automation-runs"
    monkeypatch.delenv("HF_TOKEN", raising=False)
    monkeypatch.delenv("HF_MODEL_REPO", raising=False)
    monkeypatch.delenv("EXPENSE_ML_FORCE_RETRAIN", raising=False)
    monkeypatch.setenv("EXPENSE_ML_FEEDBACK_TOKEN", "train-token")
    monkeypatch.setenv("EXPENSE_ML_FEEDBACK_THRESHOLD", "500")
    monkeypatch.setenv("EXPENSE_ML_SCHEDULED", "1")
    monkeypatch.setenv("EXPENSE_ML_OUTPUT", str(output_dir))

    with _fake_count_server(3) as base_url:
        monkeypatch.setenv("EXPENSE_ML_FEEDBACK_URL", base_url)
        summary = run_automated_retraining()

    assert summary == {
        "status": "skipped",
        "reason": "insufficient_new_feedback",
        "feedback_count": 3,
        "threshold": 500,
    }
    written = json.loads((output_dir / "latest-summary.json").read_text(encoding="utf-8"))
    assert written == summary


def test_run_automated_retraining_requires_hf_credentials_when_threshold_is_met(monkeypatch, tmp_path):
    output_dir = tmp_path / "automation-runs"
    monkeypatch.delenv("HF_TOKEN", raising=False)
    monkeypatch.delenv("HF_MODEL_REPO", raising=False)
    monkeypatch.setenv("EXPENSE_ML_FEEDBACK_TOKEN", "train-token")
    monkeypatch.setenv("EXPENSE_ML_FEEDBACK_THRESHOLD", "500")
    monkeypatch.setenv("EXPENSE_ML_SCHEDULED", "1")
    monkeypatch.setenv("EXPENSE_ML_OUTPUT", str(output_dir))

    with _fake_count_server(500) as base_url:
        monkeypatch.setenv("EXPENSE_ML_FEEDBACK_URL", base_url)
        with pytest.raises(RuntimeError, match="HF_MODEL_REPO and HF_TOKEN are required"):
            run_automated_retraining()
