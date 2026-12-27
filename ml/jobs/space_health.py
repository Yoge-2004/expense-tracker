"""Hugging Face Space restart and SSRF-safe health polling helpers."""

from __future__ import annotations

import ipaddress
import json
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

_MAX_HEALTH_RESPONSE_BYTES = 1024 * 1024  # 1 MiB
_BLOCKED_METADATA_HOSTS = frozenset({"metadata.google.internal", "metadata.goog", "169.254.169.254"})


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        """Rejects HTTP redirects to prevent SSRF or credential leakage across hosts."""
        raise HTTPError(req.full_url, code, "Redirects are not permitted", headers, fp)


_NO_REDIRECT_OPENER = build_opener(_NoRedirectHandler())


def _update_and_restart_space(
    api,
    cleaned_space_repo: str | None,
    *,
    repo_id: str,
    production_revision: str,
    model_type: str | None,
    token: str,
) -> bool:
    if not cleaned_space_repo:
        return False
    values = api.get_space_variables(repo_id=cleaned_space_repo)
    desired = {
        "MODEL_ID": repo_id,
        "MODEL_REVISION": production_revision,
    }
    if model_type:
        desired["MODEL_TYPE"] = model_type
    vars_updated = False
    for key, value in desired.items():
        existing = values.get(key)
        if existing is None or str(existing.value) != value:
            api.add_space_variable(repo_id=cleaned_space_repo, key=key, value=value)
            vars_updated = True
    try:
        api.restart_space(repo_id=cleaned_space_repo, token=token)
    except Exception as exc:  # noqa: BLE001
        # Updating Space variables already queues a restart; tolerate 409 conflict if restart is already in progress.
        response = getattr(exc, "response", None)
        if not (vars_updated and getattr(response, "status_code", None) == 409):
            raise
    return True


def _validate_space_url(space_url: str) -> None:
    if not space_url.strip():
        raise ValueError("space_url must be non-empty")
    parsed = urlparse(space_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("space_url must be an http(s) URL")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if host in _BLOCKED_METADATA_HOSTS:
        raise ValueError("space_url host is not permitted")
    try:
        addr = ipaddress.ip_address(host)
        if addr.is_link_local or addr.is_multicast or addr.is_unspecified:
            raise ValueError("space_url IP address is not permitted")
    except ValueError as ip_exc:
        if "not permitted" in str(ip_exc):
            raise


def wait_for_space_revision(
    space_url: str,
    expected_revision: str,
    *,
    expected_run_id: str | None = None,
    timeout_seconds: int = 600,
    interval_seconds: int = 10,
) -> dict:
    """Wait for the serving Space health endpoint to report the expected model revision (and run_id when given)."""
    _validate_space_url(space_url)
    if timeout_seconds < 1 or interval_seconds < 1:
        raise ValueError("timeout_seconds and interval_seconds must be >= 1")

    health_url = f"{space_url.rstrip('/')}/health"
    deadline = time.monotonic() + timeout_seconds
    last_error = "space did not become ready"
    while time.monotonic() < deadline:
        request = Request(health_url, headers={"Accept": "application/json"}, method="GET")
        try:
            with _NO_REDIRECT_OPENER.open(request, timeout=min(30, interval_seconds + 10)) as response:  # nosec B310
                if response.status == 200:
                    raw = response.read(_MAX_HEALTH_RESPONSE_BYTES + 1)
                    if len(raw) > _MAX_HEALTH_RESPONSE_BYTES:
                        raise RuntimeError("Space health response exceeded maximum allowed size")
                    payload = json.loads(raw.decode("utf-8"))
                    model = payload.get("model", {}) if isinstance(payload, dict) else {}
                    revision_ok = model.get("revision") == expected_revision
                    run_ok = expected_run_id is None or model.get("run_id") == expected_run_id
                    if payload.get("status") == "ok" and revision_ok and run_ok:
                        return payload
                    last_error = f"unexpected health payload: {payload}"
                else:
                    last_error = f"health HTTP {response.status}"
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
        remaining = deadline - time.monotonic()
        if remaining > 0:
            time.sleep(min(interval_seconds, remaining))
    raise RuntimeError(f"Space did not reach revision '{expected_revision}' within timeout: {last_error}")
