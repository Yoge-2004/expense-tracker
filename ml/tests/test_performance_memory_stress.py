"""Performance, memory-bound, security, concurrent stress, and load tests for the Python ML backend.

Runnable live under both pytest (`cd ml && uv run pytest`) and stdlib unittest
(`PYTHONPATH=ml/src python3 -m unittest -v ml/tests/test_performance_memory_stress.py`).
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import gc
import logging
import os
import sys
import tempfile
import threading
import time
import tracemalloc
import types
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from expense_ml.api.logging_buffer import (
    MAX_LOG_MESSAGE_CHARS,
    RingBufferLogHandler,
    _safe_log_path,
)
from expense_ml.api.security import RequestLoggingMiddleware, unhandled_exception_handler


def _import_state_and_routers():
    try:
        from expense_ml.api import state as state_mod
        from expense_ml.api.routers import inference as inference_mod
        from expense_ml.api.routers import operations as operations_mod

        return state_mod, operations_mod, inference_mod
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
        from expense_ml.api.routers import inference as inference_mod
        from expense_ml.api.routers import operations as operations_mod

        return state_mod, operations_mod, inference_mod


class _FastStubLoaded:
    def __init__(self, rev: str):
        self.model_type = "tfidf"
        self.revision = rev


class _FastStubRegistry:
    def __init__(self, rev: str):
        self.loaded = _FastStubLoaded(rev)

    def metadata(self):
        return {"revision": self.loaded.revision, "model_type": "tfidf"}

    def auxiliary_status(self):
        return {
            "merchant_similarity": True,
            "duplicate_similarity": True,
            "transaction_anomaly": True,
            "spending_forecast": True,
        }


class _FastStubService:
    def __init__(self, rev: str = "stress-rev"):
        self.registry = _FastStubRegistry(rev)

    def classify(self, description: str, top_n: int = 3):
        return {
            "category": "Food & Dining",
            "confidence": 0.94,
            "top_k": [{"category": "Food & Dining", "confidence": 0.94}][:top_n],
            "model_revision": self.registry.loaded.revision,
            "model_type": "tfidf",
        }

    def analyze(self, description: str, top_n: int = 3):
        base = self.classify(description, top_n=top_n)
        return {
            **base,
            "analysis": {"classification": base["category"], "confidence": base["confidence"]},
        }

    def score_anomalies(self, transactions: list[dict]):
        return [
            {**tx, "anomaly_score": -0.7 if tx.get("amount", 0) > 10000 else 0.4, "is_anomaly": tx.get("amount", 0) > 10000}
            for tx in transactions
        ]


class TestMemoryAndSecurityBounds(unittest.TestCase):
    """Verify bounded memory growth, secret redaction at truncation edges, and path traversal defense."""

    def test_ring_buffer_bounds_memory_and_redacts_secrets_under_high_volume(self):
        handler = RingBufferLogHandler(capacity=200)
        logger = logging.getLogger("stress_memory_logger")
        logger.handlers.clear()
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False

        secret_payload = (
            "A" * 4080
            + " Bearer eyJhbGciOiJIUzI1NiJ9.supersecretpayload.signature123 "
            + "hf_1234567890abcdef1234567890 "
            + "password=UltraSecretPassword99 "
            + "X-ML-Internal-Token: internal-secret-xyz "
            + ("B" * 4000)
        )

        gc.collect()
        tracemalloc.start()
        try:
            snap_before = tracemalloc.take_snapshot()
            # Push ~40 MiB of raw log volume through the 200-entry ring buffer
            for i in range(5000):
                logger.info("entry=%d %s", i, secret_payload)
            gc.collect()
            snap_after = tracemalloc.take_snapshot()
            diffs = snap_after.compare_to(snap_before, "lineno")
            net_bytes = sum(d.size_diff for d in diffs if d.size_diff > 0)
        finally:
            tracemalloc.stop()
            logger.handlers.clear()

        self.assertEqual(len(handler.buffer), 200)
        # Net retained heap for 40 MiB of input must stay strictly bounded (< 8 MiB)
        self.assertLess(net_bytes, 8 * 1024 * 1024, f"Unbounded memory growth detected: {net_bytes} bytes")

        max_allowed_len = MAX_LOG_MESSAGE_CHARS + len("...[truncated]")
        for entry in handler.get_logs(limit=200):
            msg = entry["message"]
            self.assertLessEqual(len(msg), max_allowed_len)
            self.assertNotIn("supersecretpayload", msg)
            self.assertNotIn("hf_1234567890abcdef1234567890", msg)
            self.assertNotIn("UltraSecretPassword99", msg)
            self.assertNotIn("internal-secret-xyz", msg)

    def test_safe_log_path_blocks_system_directories_and_traversal(self):
        for forbidden in [
            "/etc/passwd",
            "/etc/cron.d/pwn",
            "/proc/self/environ",
            "/sys/kernel/notes",
            "/usr/local/bin/evil",
            "/dev/null",
            "/tmp/../../etc/shadow",
            "   ",
            None,
        ]:
            with self.subTest(path=forbidden):
                self.assertIsNone(_safe_log_path(forbidden))

        with tempfile.TemporaryDirectory() as tmpdir:
            safe = _safe_log_path(str(Path(tmpdir) / "ml-service.log"))
            self.assertIsNotNone(safe)
            self.assertTrue(str(safe).endswith("ml-service.log"))


class TestConcurrentStressAndLoad(unittest.TestCase):
    """Multi-threaded stress, load, throughput/p95 latency SLA, and zero-downtime hot-reload tests."""

    def test_ring_buffer_concurrent_writers_and_readers_stress(self):
        handler = RingBufferLogHandler(capacity=300)
        logger = logging.getLogger("concurrent_stress_logger")
        logger.handlers.clear()
        logger.addHandler(handler)
        logger.setLevel(logging.DEBUG)
        logger.propagate = False

        errors: list[Exception] = []
        stop_readers = threading.Event()

        def writer(tid: int):
            try:
                for i in range(250):
                    if i % 5 == 0:
                        logger.error("worker=%d err=%d token=secret_%d_%d", tid, i, tid, i)
                    elif i % 3 == 0:
                        logger.warning("worker=%d warn=%d", tid, i)
                    else:
                        logger.info("worker=%d info=%d", tid, i)
            except Exception as exc:  # noqa: BLE001
                errors.append(exc)

        def reader():
            try:
                while not stop_readers.is_set():
                    logs = handler.get_logs(limit=100, level="WARN")
                    for item in logs:
                        assert item["level"] in {"WARN", "ERROR"}
                        assert "secret_" not in item["message"]
                    # Poll like a real client. A bare spin loop starves the writers of the GIL and the buffer lock, which
                    # makes this test measure the CI machine's core count instead of the handler.
                    stop_readers.wait(0.001)
            except Exception as exc:  # noqa: BLE001
                errors.append(exc)

        start = time.perf_counter()
        reader_threads = [threading.Thread(target=reader) for _ in range(4)]
        writer_threads = [threading.Thread(target=writer, args=(t,)) for t in range(8)]
        for t in reader_threads + writer_threads:
            t.start()
        for t in writer_threads:
            t.join(timeout=10.0)
        stop_readers.set()
        for t in reader_threads:
            t.join(timeout=10.0)
        elapsed = time.perf_counter() - start
        logger.handlers.clear()

        self.assertEqual(errors, [])
        self.assertLessEqual(len(handler.buffer), 300)
        self.assertLess(elapsed, 5.0, f"Concurrent log stress too slow: {elapsed:.2f}s")

    def test_zero_downtime_hot_reload_under_active_inference_load(self):
        state_mod, _, _ = _import_state_and_routers()
        mgr = state_mod.ModelRegistryManager(retry_backoff_seconds=0.01)

        rev_counter = 0
        rev_lock = threading.Lock()

        def alternating_load():
            nonlocal rev_counter
            with rev_lock:
                rev_counter += 1
                n = rev_counter
            if n > 1 and n % 2 == 0:
                raise RuntimeError(f"transient reload failure #{n}")
            return _FastStubRegistry(f"rev-{n}")

        errors: list[Exception] = []
        reads_completed = 0
        reads_lock = threading.Lock()
        stop_event = threading.Event()

        with patch.object(state_mod.ModelRegistry, "from_environment", side_effect=alternating_load):
            # Warm initial registry
            initial = mgr.get_service()
            self.assertEqual(initial.registry.loaded.revision, "rev-1")

            def reader_worker():
                nonlocal reads_completed
                try:
                    while not stop_event.is_set():
                        svc = mgr.get_service()
                        assert svc is not None and svc.registry is not None
                        assert svc.registry.loaded.revision.startswith("rev-")
                        with reads_lock:
                            reads_completed += 1
                except Exception as exc:  # noqa: BLE001
                    errors.append(exc)

            def reloader_worker():
                for _ in range(10):
                    # Expected on alternating failure cycles; must NEVER take down active readers
                    with contextlib.suppress(Exception):
                        mgr.reload()
                    time.sleep(0.005)

            readers = [threading.Thread(target=reader_worker) for _ in range(6)]
            reloaders = [threading.Thread(target=reloader_worker) for _ in range(2)]
            for t in readers + reloaders:
                t.start()
            for t in reloaders:
                t.join(timeout=10.0)
            stop_event.set()
            for t in readers:
                t.join(timeout=10.0)

        self.assertEqual(errors, [], f"Readers experienced outage during reload: {errors}")
        self.assertGreater(reads_completed, 200)

    def test_fastapi_concurrent_mixed_load_and_latency_sla(self):
        _, operations_mod, inference_mod = _import_state_and_routers()
        app = FastAPI()
        app.add_middleware(RequestLoggingMiddleware)
        app.add_exception_handler(Exception, unhandled_exception_handler)
        app.include_router(operations_mod.router)
        app.include_router(inference_mod.router)
        client = TestClient(app, raise_server_exceptions=False)

        stub_svc = _FastStubService()
        latencies_ms: list[float] = []
        lat_lock = threading.Lock()
        headers = {"X-ML-Internal-Token": "load-secret-token"}

        def execute_request(idx: int) -> tuple[int, int]:
            t0 = time.perf_counter()
            mod = idx % 6
            if mod == 0:
                r = client.get("/health")
                expected = 200
            elif mod == 1:
                r = client.post("/api/v1/classify", json={"description": f"Swiggy order {idx}", "top_n": 3}, headers=headers)
                expected = 200
            elif mod == 2:
                r = client.post("/api/v1/analyze", json={"description": f"Uber trip {idx}", "top_n": 2}, headers=headers)
                expected = 200
            elif mod == 3:
                r = client.post(
                    "/api/v1/anomalies/score",
                    json={"transactions": [{"amount": 50.0}, {"amount": 25000.0}]},
                    headers=headers,
                )
                expected = 200
            elif mod == 4:
                # Unauthorized probe under load
                r = client.post("/api/v1/classify", json={"description": "Swiggy"})
                expected = 403
            else:
                # Invalid payload under load
                r = client.post("/api/v1/classify", json={"description": "   "}, headers=headers)
                expected = 422

            dt_ms = (time.perf_counter() - t0) * 1000.0
            with lat_lock:
                latencies_ms.append(dt_ms)

            self.assertEqual(r.headers.get("Cache-Control"), "no-store, private")
            self.assertEqual(r.headers.get("X-Content-Type-Options"), "nosniff")
            return r.status_code, expected

        total_requests = 180
        with patch.dict(os.environ, {"EXPENSE_ML_INTERNAL_TOKEN": "load-secret-token"}, clear=True), patch.object(
            operations_mod.registry_manager, "get_service", return_value=stub_svc
        ), patch.object(
            inference_mod.registry_manager, "get_service", return_value=stub_svc
        ):
            t_start = time.perf_counter()
            with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
                outcomes = list(pool.map(execute_request, range(total_requests)))
            total_s = time.perf_counter() - t_start

        for actual, expected in outcomes:
            self.assertEqual(actual, expected)

        latencies_ms.sort()
        p95 = latencies_ms[int(len(latencies_ms) * 0.95) - 1]
        rps = total_requests / max(total_s, 0.001)
        self.assertLess(p95, 250.0, f"p95 latency exceeded SLA: {p95:.1f}ms")
        self.assertGreater(rps, 30.0, f"Throughput below SLA: {rps:.1f} req/s")


if __name__ == "__main__":
    unittest.main()
