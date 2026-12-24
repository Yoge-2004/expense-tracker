"""Security dependencies, request-size enforcement, and logging middleware for the ML API (strict SRP)."""

from __future__ import annotations

import hmac
import logging
import os
import re
import time
from typing import Any

from fastapi import Header, HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

logger = logging.getLogger(__name__)

_CTRL_CHARS_RE = re.compile(r"[\r\n\x00-\x1f\x7f]")
_DEFAULT_MAX_REQUEST_BYTES = 2 * 1024 * 1024  # 2 MiB


def require_internal_token(
    x_ml_internal_token: str | None = Header(default=None, alias="X-ML-Internal-Token"),
) -> None:
    expected = os.getenv("EXPENSE_ML_INTERNAL_TOKEN", "").strip()
    if not expected:
        if os.getenv("EXPENSE_ML_REQUIRE_INTERNAL_TOKEN", "0").strip() == "1":
            raise HTTPException(status_code=403, detail="Internal token is required but not configured")
        return
    if not x_ml_internal_token or not hmac.compare_digest(x_ml_internal_token, expected):
        raise HTTPException(status_code=403, detail="Forbidden")


def max_request_bytes() -> int:
    raw = os.getenv("EXPENSE_ML_MAX_REQUEST_BYTES", "").strip()
    if raw:
        try:
            parsed = int(raw)
            if parsed >= 1024:
                return parsed
        except ValueError:
            pass
    return _DEFAULT_MAX_REQUEST_BYTES


def apply_security_headers(response: Response) -> Response:
    response.headers.setdefault("Cache-Control", "no-store, private")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def sanitize_log_token(value: str, limit: int = 256) -> str:
    return _CTRL_CHARS_RE.sub("", value)[:limit]


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Any) -> Response:
        max_bytes = max_request_bytes()
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                parsed_len = int(content_length)
            except ValueError:
                return apply_security_headers(
                    JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header"})
                )
            if parsed_len < 0:
                return apply_security_headers(
                    JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header"})
                )
            if parsed_len > max_bytes:
                return apply_security_headers(
                    JSONResponse(status_code=413, content={"detail": "Request payload too large"})
                )
        elif request.method in {"POST", "PUT", "PATCH"}:
            chunks = bytearray()
            async for chunk in request.stream():
                if len(chunks) + len(chunk) > max_bytes:
                    return apply_security_headers(
                        JSONResponse(status_code=413, content={"detail": "Request payload too large"})
                    )
                chunks.extend(chunk)
            request._body = bytes(chunks)

        if request.url.path.endswith("/logs"):
            return apply_security_headers(await call_next(request))
        start = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        safe_method = sanitize_log_token(request.method, 16)
        safe_path = sanitize_log_token(request.url.path, 256)
        logger.info("%s %s -> %d (%.2fms)", safe_method, safe_path, response.status_code, elapsed_ms)
        return apply_security_headers(response)


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    safe_path = sanitize_log_token(request.url.path, 256)
    logger.exception("Unhandled error on %s: %s", safe_path, type(exc).__name__)
    return apply_security_headers(
        JSONResponse(status_code=500, content={"detail": "Internal server error"})
    )
