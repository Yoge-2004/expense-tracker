"""Security dependencies, pure-ASGI request-size enforcement, and logging middleware for the ML API."""

from __future__ import annotations

import hmac
import logging
import os
import re
import time

from fastapi import Header, HTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger(__name__)

_CTRL_CHARS_RE = re.compile(r"[\r\n\x00-\x1f\x7f]")
_DEFAULT_MAX_REQUEST_BYTES = 2 * 1024 * 1024  # 2 MiB


class _PayloadTooLargeError(Exception):
    """Internal sentinel raised when a streamed request body exceeds max_request_bytes."""


def require_internal_token(
    x_ml_internal_token: str | None = Header(default=None, alias="X-ML-Internal-Token"),
) -> None:
    """FastAPI dependency enforcing the shared internal `X-ML-Internal-Token` header."""
    expected = os.getenv("EXPENSE_ML_INTERNAL_TOKEN", "").strip()
    if not expected:
        if os.getenv("EXPENSE_ML_REQUIRE_INTERNAL_TOKEN", "0").strip() == "1":
            raise HTTPException(status_code=403, detail="Internal token is required but not configured")
        return
    if not x_ml_internal_token or not hmac.compare_digest(x_ml_internal_token, expected):
        raise HTTPException(status_code=403, detail="Forbidden")


def max_request_bytes() -> int:
    """Returns the configured maximum allowed HTTP request body size in bytes."""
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
    """Attaches defensive HTTP security headers (`X-Content-Type-Options`, `Cache-Control`, etc.) to responses."""
    response.headers.setdefault("Cache-Control", "no-store, private")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def sanitize_log_token(value: str, limit: int = 256) -> str:
    """Redacts control characters and truncates untrusted strings before structured logging."""
    return _CTRL_CHARS_RE.sub("", value)[:limit]


def _ensure_security_headers(headers: list[tuple[bytes, bytes]]) -> list[tuple[bytes, bytes]]:
    present = {name.lower() for name, _ in headers}
    updated = list(headers)
    if b"cache-control" not in present:
        updated.append((b"cache-control", b"no-store, private"))
    if b"x-content-type-options" not in present:
        updated.append((b"x-content-type-options", b"nosniff"))
    return updated


class RequestLoggingMiddleware:
    """Pure ASGI middleware enforcing streaming request-size limits, security headers, and safe request logs."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        max_bytes = max_request_bytes()
        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        content_length_raw = headers.get(b"content-length")
        if content_length_raw is not None:
            try:
                parsed_len = int(content_length_raw.decode("latin-1").strip())
            except (UnicodeDecodeError, ValueError):
                response = apply_security_headers(
                    JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header"})
                )
                await response(scope, receive, send)
                return
            if parsed_len < 0:
                response = apply_security_headers(
                    JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header"})
                )
                await response(scope, receive, send)
                return
            if parsed_len > max_bytes:
                response = apply_security_headers(
                    JSONResponse(status_code=413, content={"detail": "Request payload too large"})
                )
                await response(scope, receive, send)
                return

        bytes_read = 0

        async def bounded_receive() -> Message:
            """ASGI receive wrapper enforcing the configured maximum request body byte limit."""
            nonlocal bytes_read
            message = await receive()
            if message["type"] == "http.request":
                body = message.get("body", b"")
                bytes_read += len(body)
                if bytes_read > max_bytes:
                    raise _PayloadTooLargeError()
            return message

        path = scope.get("path", "")
        method = scope.get("method", "GET")
        status_code = 500
        response_started = False
        start = time.perf_counter()

        async def send_with_headers(message: Message) -> None:
            """Executes `send with headers` for the Expense ML pipeline."""
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status_code = int(message.get("status", 500))
                message = {
                    **message,
                    "headers": _ensure_security_headers(list(message.get("headers", []))),
                }
            await send(message)

        try:
            await self.app(scope, bounded_receive, send_with_headers)
        except _PayloadTooLargeError:
            if not response_started:
                response = apply_security_headers(
                    JSONResponse(status_code=413, content={"detail": "Request payload too large"})
                )
                await response(scope, receive, send)
                status_code = 413

        if not path.endswith("/logs"):
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            safe_method = sanitize_log_token(method, 16)
            safe_path = sanitize_log_token(path, 256)
            logger.info("%s %s -> %d (%.2fms)", safe_method, safe_path, status_code, elapsed_ms)


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Global FastAPI exception handler returning a sanitized HTTP 500 JSON payload."""
    safe_path = sanitize_log_token(request.url.path, 256)
    logger.exception("Unhandled error on %s: %s", safe_path, type(exc).__name__)
    return apply_security_headers(
        JSONResponse(status_code=500, content={"detail": "Internal server error"})
    )
