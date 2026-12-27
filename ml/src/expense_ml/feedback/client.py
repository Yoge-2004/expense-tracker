"""SSRF-guarded HTTP client for fetching user classification feedback from the backend."""
from __future__ import annotations

import ipaddress
import json
from collections.abc import Mapping
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .schema import FeedbackRecord
from .validation import eligible_feedback

_MAX_RESPONSE_BYTES = 10 * 1024 * 1024  # 10 MiB
_MAX_CONSUME_BATCH_SIZE = 1000  # Matches Spring Boot POST /api/internal/ml/feedback/consume limit


class FeedbackClientError(RuntimeError):
    """Raised when the Spring Boot feedback endpoint cannot be consumed safely."""


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        """Rejects HTTP redirects to prevent SSRF or credential leakage across hosts."""
        raise HTTPError(req.full_url, code, "Redirects are not permitted", headers, fp)


_NO_REDIRECT_OPENER = build_opener(_NoRedirectHandler())
_BLOCKED_METADATA_HOSTS = frozenset({"metadata.google.internal", "metadata.goog", "169.254.169.254"})


def _validate_target_host(host: str | None) -> None:
    if not host:
        raise FeedbackClientError("Feedback API URL must include a host")
    lowered = host.strip().lower().rstrip(".")
    if lowered in _BLOCKED_METADATA_HOSTS:
        raise FeedbackClientError("Feedback API URL host is not permitted")
    try:
        addr = ipaddress.ip_address(lowered)
    except ValueError:
        return
    if addr.is_link_local or addr.is_multicast or addr.is_unspecified:
        raise FeedbackClientError("Feedback API URL IP address is not permitted")


def _request_json(
    url: str,
    token: str,
    *,
    method: str = "GET",
    payload: object | None = None,
    timeout: float = 30.0,
) -> object:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        # urlopen would also read file: and custom-scheme URLs; the endpoint is always the backend.
        raise FeedbackClientError("Feedback API URL must be an http(s) URL")
    _validate_target_host(parsed.hostname)
    body = None
    headers = {
        "Accept": "application/json",
        "X-ML-Training-Token": token,
    }
    if payload is not None:
        body = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    request = Request(url, headers=headers, method=method, data=body)
    try:
        with _NO_REDIRECT_OPENER.open(request, timeout=timeout) as response:  # nosec B310 - scheme/host checked, no redirects
            raw = response.read(_MAX_RESPONSE_BYTES + 1)
            if len(raw) > _MAX_RESPONSE_BYTES:
                raise FeedbackClientError("Feedback endpoint response exceeded maximum allowed size")
    except HTTPError as exc:
        raise FeedbackClientError(f"Feedback endpoint returned HTTP {exc.code}") from exc
    except URLError as exc:
        raise FeedbackClientError("Feedback endpoint could not be reached") from exc

    if not raw:
        return {}
    try:
        return json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise FeedbackClientError("Feedback endpoint returned invalid JSON") from exc


def count_training_feedback(
    base_url: str,
    token: str,
    *,
    timeout: float = 30.0,
) -> int:
    """Read the eligible-feedback count without downloading training rows."""
    if not base_url.strip() or not token.strip():
        raise ValueError("Feedback API base_url and token must be non-empty")
    payload = _request_json(
        f"{base_url.rstrip('/')}/api/internal/ml/feedback/count",
        token,
        timeout=timeout,
    )
    if not isinstance(payload, Mapping):
        raise FeedbackClientError("Feedback count response must be a JSON object")
    try:
        count = int(payload["eligibleCount"])
    except (KeyError, TypeError, ValueError) as exc:
        raise FeedbackClientError("Feedback count response has an invalid eligibleCount") from exc
    if count < 0:
        raise FeedbackClientError("Feedback count response cannot be negative")
    return count


def fetch_training_feedback(
    base_url: str,
    token: str,
    *,
    after_cursor: str | None = None,
    limit: int = 1000,
    timeout: float = 30.0,
    resolve_conflicts: bool = False,
    check_conflicts: bool = False,
) -> tuple[list[FeedbackRecord], str | None]:
    """Fetch one validated page of training-eligible feedback from Spring Boot."""
    if not base_url.strip():
        raise ValueError("Feedback API base_url must be non-empty")
    if not token.strip():
        raise ValueError("Feedback API token must be non-empty")
    if not 1 <= limit <= 5000:
        raise ValueError("Feedback API limit must be between 1 and 5000")

    params = {"limit": str(limit)}
    if after_cursor:
        params["after"] = after_cursor
    separator = "&" if "?" in base_url else "?"
    url = f"{base_url.rstrip('/')}/api/internal/ml/feedback{separator}{urlencode(params)}"
    payload = _request_json(url, token, timeout=timeout)
    if not isinstance(payload, Mapping):
        raise FeedbackClientError("Feedback endpoint response must be a JSON object")
    raw_records = payload.get("records", [])
    if not isinstance(raw_records, list):
        raise FeedbackClientError("Feedback endpoint 'records' must be a JSON array")

    records = [FeedbackRecord.from_mapping(item) for item in raw_records]
    validated = eligible_feedback(
        records,
        resolve_conflicts=resolve_conflicts,
        check_conflicts=check_conflicts,
    )
    raw_cursor = payload.get("nextCursor")
    if raw_cursor is None:
        raw_cursor = payload.get("next_cursor")
    next_cursor = str(raw_cursor) if raw_cursor is not None and str(raw_cursor).strip() else None
    return validated, next_cursor


def mark_feedback_consumed(
    base_url: str,
    token: str,
    feedback_ids: list[str],
    *,
    timeout: float = 30.0,
    batch_size: int = _MAX_CONSUME_BATCH_SIZE,
) -> None:
    """Mark successfully published feedback as consumed in <=1000-ID batches."""
    if not 1 <= batch_size <= _MAX_CONSUME_BATCH_SIZE:
        raise ValueError(f"batch_size must be between 1 and {_MAX_CONSUME_BATCH_SIZE}")
    unique_ids = list(dict.fromkeys(fid.strip() for fid in feedback_ids if isinstance(fid, str) and fid.strip()))
    if not unique_ids:
        return
    endpoint = f"{base_url.rstrip('/')}/api/internal/ml/feedback/consume"
    for start in range(0, len(unique_ids), batch_size):
        chunk = unique_ids[start : start + batch_size]
        payload = _request_json(
            endpoint,
            token,
            method="POST",
            payload={"feedbackIds": chunk},
            timeout=timeout,
        )
        if not isinstance(payload, Mapping) or payload.get("status") != "ok":
            raise FeedbackClientError("Feedback endpoint did not acknowledge consumption")
