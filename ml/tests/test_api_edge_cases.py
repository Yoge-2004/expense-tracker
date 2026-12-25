"""Comprehensive edge-case, boundary, security, and concurrency tests for the ML API.

Designed to run both under pytest (`cd ml && uv run pytest`) and stdlib unittest
(`PYTHONPATH=ml/src python3 -m unittest ml/tests/test_api_edge_cases.py`) without
requiring heavy ML binaries on disk.
"""

from __future__ import annotations

import os
import sys
import threading
import time
import types
import unittest
from unittest.mock import patch

from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from expense_ml.api.schemas import (
    AnomalyScoreRequest,
    ClassificationRequest,
    DuplicateCheckRequest,
    MerchantMatchRequest,
    SpendingForecastRequest,
)
from expense_ml.api.security import (
    _DEFAULT_MAX_REQUEST_BYTES,
    RequestLoggingMiddleware,
    max_request_bytes,
    require_internal_token,
    sanitize_log_token,
    unhandled_exception_handler,
)


def _import_state_module():
    """Import expense_ml.api.state even in minimal environments without joblib."""
    try:
        from expense_ml.api import state as state_mod

        return state_mod
    except ModuleNotFoundError:
        fake_reg_mod = types.ModuleType("expense_ml.inference.model_registry")

        class _StubRegistry:
            @classmethod
            def from_environment(cls):
                raise RuntimeError("stub")

        fake_reg_mod.ModelRegistry = _StubRegistry

        fake_svc_mod = types.ModuleType("expense_ml.inference.service")

        class _StubInferenceService:
            def __init__(self, registry):
                self.registry = registry

        fake_svc_mod.InferenceService = _StubInferenceService

        sys.modules.setdefault("expense_ml.inference", types.ModuleType("expense_ml.inference"))
        sys.modules["expense_ml.inference.model_registry"] = fake_reg_mod
        sys.modules["expense_ml.inference.service"] = fake_svc_mod
        from expense_ml.api import state as state_mod

        return state_mod


class TestSchemaBoundaries(unittest.TestCase):
    """Verify exact Pydantic min/max/whitespace/range boundaries across all request DTOs."""

    def test_classification_request_boundaries(self):
        # Exact valid bounds
        req_min = ClassificationRequest(description="a", top_n=1)
        self.assertEqual(req_min.description, "a")
        self.assertEqual(req_min.top_n, 1)

        req_max = ClassificationRequest(description="x" * 4000, top_n=10)
        self.assertEqual(len(req_max.description), 4000)
        self.assertEqual(req_max.top_n, 10)

        # Strips whitespace and preserves Unicode/Tamil/emoji
        req_uni = ClassificationRequest(description="  சென்னை உணவகம் 🍛  ")
        self.assertEqual(req_uni.description, "சென்னை உணவகம் 🍛")

        # Reject empty, whitespace-only, over-max, and out-of-range top_n
        for bad_kwargs in [
            {"description": ""},
            {"description": "   \t\n  "},
            {"description": "x" * 4001},
            {"description": "coffee", "top_n": 0},
            {"description": "coffee", "top_n": -1},
            {"description": "coffee", "top_n": 11},
            {"description": "coffee", "top_n": "not-an-int"},
        ]:
            with (
                self.subTest(bad_kwargs=bad_kwargs),
                self.assertRaises(ValidationError),
            ):
                ClassificationRequest(**bad_kwargs)

    def test_merchant_match_request_boundaries(self):
        self.assertEqual(MerchantMatchRequest(query="  Uber  ", top_k=1).query, "Uber")
        self.assertEqual(len(MerchantMatchRequest(query="m" * 200, top_k=20).query), 200)

        for bad_kwargs in [
            {"query": ""},
            {"query": " \n\t "},
            {"query": "m" * 201},
            {"query": "Uber", "top_k": 0},
            {"query": "Uber", "top_k": 21},
        ]:
            with (
                self.subTest(bad_kwargs=bad_kwargs),
                self.assertRaises(ValidationError),
            ):
                MerchantMatchRequest(**bad_kwargs)

    def test_duplicate_check_request_boundaries(self):
        valid = DuplicateCheckRequest(
            query="q" * 500,
            candidates=["c" * 500],
            threshold=0.0,
            top_k=1,
        )
        self.assertEqual(valid.threshold, 0.0)
        self.assertEqual(
            DuplicateCheckRequest(query="uber", candidates=["uber"], threshold=1.0, top_k=20).threshold,
            1.0,
        )

        for bad_kwargs in [
            {"query": "   ", "candidates": ["a"]},
            {"query": "q" * 501, "candidates": ["a"]},
            {"query": "uber", "candidates": []},
            {"query": "uber", "candidates": ["a"] * 1001},
            {"query": "uber", "candidates": ["ok", "c" * 501]},
            {"query": "uber", "candidates": ["a"], "threshold": -0.001},
            {"query": "uber", "candidates": ["a"], "threshold": 1.001},
            {"query": "uber", "candidates": ["a"], "top_k": 0},
            {"query": "uber", "candidates": ["a"], "top_k": 21},
        ]:
            with (
                self.subTest(bad_kwargs=bad_kwargs),
                self.assertRaises(ValidationError),
            ):
                DuplicateCheckRequest(**bad_kwargs)

    def test_anomaly_score_request_boundaries(self):
        req = AnomalyScoreRequest(transactions=[{"amount": 10.0, "merchant": "Swiggy"}])
        self.assertEqual(req.transactions[0]["merchant"], "Swiggy")

        with self.assertRaises(ValidationError):
            AnomalyScoreRequest(transactions=[])
        with self.assertRaises(ValidationError):
            AnomalyScoreRequest(transactions=[{"amount": 1.0}] * 10001)

    def test_spending_forecast_request_boundaries(self):
        day = {"date": "2026-01-01", "amount": 50.0}
        self.assertEqual(SpendingForecastRequest(history=[day] * 28, horizon_days=1).horizon_days, 1)
        self.assertEqual(SpendingForecastRequest(history=[day] * 28, horizon_days=30).horizon_days, 30)

        for bad_kwargs in [
            {"history": [day] * 27, "horizon_days": 7},
            {"history": [day] * 5001, "horizon_days": 7},
            {"history": [day] * 28, "horizon_days": 0},
            {"history": [day] * 28, "horizon_days": 31},
        ]:
            with (
                self.subTest(bad_kwargs=bad_kwargs),
                self.assertRaises(ValidationError),
            ):
                SpendingForecastRequest(**bad_kwargs)


class TestSecurityAndMiddleware(unittest.TestCase):
    """Adversarial tests for token auth, Content-Length enforcement, log sanitization, and error hiding."""

    def _build_test_app(self) -> FastAPI:
        app = FastAPI()
        app.add_middleware(RequestLoggingMiddleware)
        app.add_exception_handler(Exception, unhandled_exception_handler)

        @app.get("/ok")
        def ok():
            return {"ok": True}

        @app.get("/internal", dependencies=[Depends(require_internal_token)])
        def internal():
            return {"secret": "ok"}

        @app.post("/echo")
        async def echo(payload: ClassificationRequest):
            return {"description": payload.description}

        @app.get("/boom")
        def boom():
            raise RuntimeError("sensitive-db-password-leak-check")

        return app

    def test_require_internal_token_matrix(self):
        # Unset & not required -> allowed
        with patch.dict(os.environ, {}, clear=True):
            require_internal_token(None)

        # Unset & explicitly required -> 403 fail-closed
        with patch.dict(os.environ, {"EXPENSE_ML_REQUIRE_INTERNAL_TOKEN": "1"}, clear=True):
            with self.assertRaises(HTTPException) as ctx:
                require_internal_token(None)
            self.assertEqual(ctx.exception.status_code, 403)
            self.assertIn("not configured", ctx.exception.detail)

        # Configured with whitespace -> exact trimmed match only
        with patch.dict(os.environ, {"EXPENSE_ML_INTERNAL_TOKEN": "  MySecretToken!  "}, clear=True):
            require_internal_token("MySecretToken!")
            for bad in [None, "", "MySecretToken", "MySecretToken!extra", "mysecrettoken!"]:
                with self.subTest(bad_token=bad):
                    with self.assertRaises(HTTPException) as ctx:
                        require_internal_token(bad)
                    self.assertEqual(ctx.exception.status_code, 403)

    def test_max_request_bytes_env_validation(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(max_request_bytes(), _DEFAULT_MAX_REQUEST_BYTES)

        with patch.dict(os.environ, {"EXPENSE_ML_MAX_REQUEST_BYTES": "4096"}, clear=True):
            self.assertEqual(max_request_bytes(), 4096)

        for bad_val in ["0", "-100", "512", "1023", "abc", "1024.5", "   "]:
            with (
                self.subTest(bad_val=bad_val),
                patch.dict(os.environ, {"EXPENSE_ML_MAX_REQUEST_BYTES": bad_val}, clear=True),
            ):
                self.assertEqual(max_request_bytes(), _DEFAULT_MAX_REQUEST_BYTES)

    def test_sanitize_log_token_strips_control_chars_and_truncates(self):
        forged = "GET /health\r\n200 OK\x00\x1f\x7f" + ("a" * 300)
        cleaned = sanitize_log_token(forged, limit=64)
        self.assertEqual(len(cleaned), 64)
        self.assertNotIn("\r", cleaned)
        self.assertNotIn("\n", cleaned)
        self.assertNotIn("\x00", cleaned)
        self.assertNotIn("\x1f", cleaned)
        self.assertNotIn("\x7f", cleaned)

    def test_middleware_rejects_bad_and_oversized_content_length_with_security_headers(self):
        client = TestClient(self._build_test_app(), raise_server_exceptions=False)

        with patch.dict(os.environ, {"EXPENSE_ML_MAX_REQUEST_BYTES": "1024"}, clear=False):
            # Malformed Content-Length -> 400
            r_nan = client.post("/echo", content=b"{}", headers={"Content-Length": "abc"})
            self.assertEqual(r_nan.status_code, 400)
            self.assertEqual(r_nan.headers.get("Cache-Control"), "no-store, private")
            self.assertEqual(r_nan.headers.get("X-Content-Type-Options"), "nosniff")

            # Negative Content-Length -> 400
            r_neg = client.post("/echo", content=b"{}", headers={"Content-Length": "-5"})
            self.assertEqual(r_neg.status_code, 400)
            self.assertEqual(r_neg.headers.get("X-Content-Type-Options"), "nosniff")

            # Oversized Content-Length -> 413
            r_big = client.post(
                "/echo",
                content=b'{"description":"' + (b"a" * 1200) + b'"}',
            )
            self.assertEqual(r_big.status_code, 413)
            self.assertEqual(r_big.json()["detail"], "Request payload too large")
            self.assertEqual(r_big.headers.get("Cache-Control"), "no-store, private")
            self.assertEqual(r_big.headers.get("X-Content-Type-Options"), "nosniff")

            # Valid small body -> 200 with security headers
            r_ok = client.post("/echo", json={"description": "coffee"})
            self.assertEqual(r_ok.status_code, 200)
            self.assertEqual(r_ok.headers.get("Cache-Control"), "no-store, private")
            self.assertEqual(r_ok.headers.get("X-Content-Type-Options"), "nosniff")

    def test_unhandled_exception_hides_internal_details_and_sets_security_headers(self):
        client = TestClient(self._build_test_app(), raise_server_exceptions=False)
        resp = client.get("/boom")
        self.assertEqual(resp.status_code, 500)
        self.assertEqual(resp.json(), {"detail": "Internal server error"})
        self.assertNotIn("sensitive-db-password-leak-check", resp.text)
        self.assertEqual(resp.headers.get("Cache-Control"), "no-store, private")
        self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")


class _FakeLoaded:
    def __init__(self, revision: str):
        self.model_type = "tfidf"
        self.revision = revision


class _FakeRegistry:
    def __init__(self, revision: str):
        self.loaded = _FakeLoaded(revision)

    def metadata(self):
        return {"revision": self.loaded.revision, "model_type": self.loaded.model_type}


class TestModelRegistryManager(unittest.TestCase):
    """Lifecycle, retry-backoff, zero-downtime reload failure, and thread-safety tests."""

    def setUp(self):
        self.state_mod = _import_state_module()

    def test_lazy_load_caches_single_instance(self):
        mgr = self.state_mod.ModelRegistryManager(retry_backoff_seconds=10.0)
        calls = 0

        def fake_from_env():
            nonlocal calls
            calls += 1
            return _FakeRegistry("rev-1")

        with patch.object(self.state_mod.ModelRegistry, "from_environment", side_effect=fake_from_env):
            s1 = mgr.get_service()
            s2 = mgr.get_service()
            self.assertEqual(calls, 1)
            self.assertIs(s1.registry, s2.registry)
            self.assertIsNone(mgr.load_error)

    def test_load_failure_sets_backoff_and_recovers_after_window(self):
        mgr = self.state_mod.ModelRegistryManager(retry_backoff_seconds=0.05)
        calls = 0

        def flaky_from_env():
            nonlocal calls
            calls += 1
            if calls == 1:
                raise OSError("disk unavailable")
            return _FakeRegistry("rev-recovered")

        with patch.object(self.state_mod.ModelRegistry, "from_environment", side_effect=flaky_from_env):
            # First call fails -> 503 + load_error recorded
            with self.assertRaises(HTTPException) as ctx1:
                mgr.get_service()
            self.assertEqual(ctx1.exception.status_code, 503)
            self.assertIn("OSError", mgr.load_error)
            self.assertEqual(calls, 1)

            # Immediate retry during backoff must NOT hammer from_environment()
            with self.assertRaises(HTTPException) as ctx2:
                mgr.get_service()
            self.assertEqual(ctx2.exception.status_code, 503)
            self.assertEqual(calls, 1)

            # After backoff expires -> retries and recovers
            time.sleep(0.06)
            svc = mgr.get_service()
            self.assertEqual(calls, 2)
            self.assertEqual(svc.registry.loaded.revision, "rev-recovered")
            self.assertIsNone(mgr.load_error)

    def test_concurrent_cold_start_loads_registry_exactly_once(self):
        mgr = self.state_mod.ModelRegistryManager(retry_backoff_seconds=10.0)
        calls = 0
        call_lock = threading.Lock()
        barrier = threading.Barrier(8)

        def slow_from_env():
            nonlocal calls
            time.sleep(0.02)
            with call_lock:
                calls += 1
            return _FakeRegistry("rev-concurrent")

        results = []
        errors = []

        def worker():
            try:
                barrier.wait()
                results.append(mgr.get_service().registry)
            except Exception as exc:  # noqa: BLE001
                errors.append(exc)

        with patch.object(self.state_mod.ModelRegistry, "from_environment", side_effect=slow_from_env):
            threads = [threading.Thread(target=worker) for _ in range(8)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()

        self.assertEqual(errors, [])
        self.assertEqual(calls, 1)
        self.assertEqual(len(results), 8)
        self.assertEqual(len({id(r) for r in results}), 1)

    def test_failed_reload_preserves_existing_working_registry(self):
        mgr = self.state_mod.ModelRegistryManager(retry_backoff_seconds=10.0)
        working = _FakeRegistry("rev-stable")

        with patch.object(self.state_mod.ModelRegistry, "from_environment", return_value=working):
            self.assertIs(mgr.get_service().registry, working)

        with patch.object(self.state_mod.ModelRegistry, "from_environment", side_effect=RuntimeError("corrupt artifact")):
            with self.assertRaises(HTTPException) as ctx:
                mgr.reload()
            self.assertEqual(ctx.exception.status_code, 500)
            self.assertIn("RuntimeError", mgr.load_error)

        # Critical zero-downtime invariant: existing stable registry must STILL serve traffic
        self.assertIs(mgr.get_service().registry, working)

    def test_successful_reload_swaps_registry_and_clears_error(self):
        mgr = self.state_mod.ModelRegistryManager(retry_backoff_seconds=10.0)
        r1 = _FakeRegistry("rev-1")
        r2 = _FakeRegistry("rev-2")

        with patch.object(self.state_mod.ModelRegistry, "from_environment", return_value=r1):
            mgr.get_service()

        with patch.object(self.state_mod.ModelRegistry, "from_environment", return_value=r2):
            payload = mgr.reload()
            self.assertEqual(payload["status"], "reloaded")
            self.assertEqual(payload["model"]["revision"], "rev-2")
            self.assertIn("timestamp", payload)
            self.assertIs(mgr.get_service().registry, r2)
            self.assertIsNone(mgr.load_error)



class TestInferenceAndOperationsRouters(unittest.TestCase):
    """End-to-end router tests using the real operations + inference routers with mocked service state."""

    def setUp(self):
        self.state_mod = _import_state_module()
        from expense_ml.api.routers import inference as inference_router_mod
        from expense_ml.api.routers import operations as operations_router_mod

        self.inference_mod = inference_router_mod
        self.operations_mod = operations_router_mod

        app = FastAPI()
        app.add_middleware(RequestLoggingMiddleware)
        app.add_exception_handler(Exception, unhandled_exception_handler)
        app.include_router(operations_router_mod.router)
        app.include_router(inference_router_mod.router)
        self.client = TestClient(app, raise_server_exceptions=False)

    def test_health_returns_degraded_when_model_unavailable(self):
        with patch.object(
            self.operations_mod.registry_manager,
            "get_service",
            side_effect=HTTPException(status_code=503, detail="ML model is unavailable"),
        ), patch.object(self.operations_mod.registry_manager, "_load_error", "FileNotFoundError: model load failed"):
            resp = self.client.get("/health")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.json()["status"], "degraded")
            self.assertEqual(resp.json()["model_error"], "model unavailable")
            self.assertNotIn("FileNotFoundError", resp.json()["model_error"])

    def test_logs_query_param_boundaries(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.client.get("/api/v1/logs?lines=0").status_code, 422)
            self.assertEqual(self.client.get("/api/v1/logs?lines=1001").status_code, 422)
            self.assertEqual(self.client.get(f"/api/v1/logs?level={'A' * 21}").status_code, 422)
            self.assertEqual(self.client.get(f"/api/v1/logs?query={'q' * 201}").status_code, 422)

    def test_inference_routes_enforce_internal_token_and_map_errors(self):
        class _StubService:
            def classify(self, desc, top_n=3):
                if desc == "bad-value":
                    raise ValueError("Invalid domain input")
                if desc == "explode":
                    raise RuntimeError("secret-internal-trace")
                return {
                    "category": "Food & Dining",
                    "confidence": 0.91,
                    "top_k": [{"category": "Food & Dining", "confidence": 0.91}],
                    "model_revision": "test-rev",
                    "model_type": "tfidf",
                }

            def score_anomalies(self, transactions):
                # Mix of strict True, truthy 1/"true", False, and None to verify strict boolean counting
                return [
                    {"amount": 100.0, "is_anomaly": True, "anomaly_score": -0.8},
                    {"amount": 50.0, "is_anomaly": 1, "anomaly_score": 0.1},
                    {"amount": 25.0, "is_anomaly": "true", "anomaly_score": 0.2},
                    {"amount": 10.0, "is_anomaly": False, "anomaly_score": 0.5},
                ]

        with patch.dict(os.environ, {"EXPENSE_ML_INTERNAL_TOKEN": "tok-123"}, clear=True), patch.object(
            self.inference_mod.registry_manager, "get_service", return_value=_StubService()
        ):
            # Missing token -> 403
            r_no_tok = self.client.post("/api/v1/classify", json={"description": "Swiggy"})
            self.assertEqual(r_no_tok.status_code, 403)

            headers = {"X-ML-Internal-Token": "tok-123"}

            # ValueError -> 400 with clean message
            r_val = self.client.post("/api/v1/classify", json={"description": "bad-value"}, headers=headers)
            self.assertEqual(r_val.status_code, 400)
            self.assertEqual(r_val.json()["detail"], "Invalid domain input")

            # Unexpected RuntimeError -> 500 with zero leak
            r_err = self.client.post("/api/v1/classify", json={"description": "explode"}, headers=headers)
            self.assertEqual(r_err.status_code, 500)
            self.assertEqual(r_err.json(), {"detail": "Internal server error"})
            self.assertNotIn("secret-internal-trace", r_err.text)

            # Strict boolean anomaly counting
            r_anom = self.client.post(
                "/api/v1/anomalies/score",
                json={"transactions": [{"amount": 100.0}]},
                headers=headers,
            )
            self.assertEqual(r_anom.status_code, 200)
            self.assertEqual(r_anom.json()["total_anomalies"], 1)

    def test_inference_returns_503_with_security_headers_when_model_down(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(
            self.inference_mod.registry_manager,
            "get_service",
            side_effect=HTTPException(status_code=503, detail="ML model is unavailable"),
        ):
            resp = self.client.post("/api/v1/classify", json={"description": "Uber ride"})
            self.assertEqual(resp.status_code, 503)
            self.assertEqual(resp.headers.get("Cache-Control"), "no-store, private")
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")

if __name__ == "__main__":
    unittest.main()
