from __future__ import annotations

import json
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen


def _commit_operations(model_dir: Path, candidate_dir: Path, metadata_files: tuple[str, ...]):
    from huggingface_hub import CommitOperationAdd

    operations: list[CommitOperationAdd] = []
    for file_path in sorted(p for p in model_dir.rglob("*") if p.is_file()):
        rel_path = file_path.relative_to(model_dir).as_posix()
        operations.append(CommitOperationAdd(path_in_repo=rel_path, path_or_fileobj=str(file_path)))
    for filename in metadata_files:
        meta_path = candidate_dir / filename
        if meta_path.is_file():
            operations.append(CommitOperationAdd(path_in_repo=filename, path_or_fileobj=str(meta_path)))
    return operations


def publish_candidate(
    candidate_dir: Path,
    *,
    repo_id: str,
    revision: str,
    token: str,
    private: bool = True,
    production_revision: str = "production",
    space_repo_id: str | None = None,
    space_url: str | None = None,
    model_type: str | None = None,
) -> dict:
    """Publish a versioned candidate atomically, advance production, and restart the Space."""
    if not candidate_dir.exists():
        raise FileNotFoundError(f"Candidate directory does not exist: {candidate_dir}")
    model_dir = candidate_dir / "model"
    if not model_dir.exists():
        raise FileNotFoundError(f"Candidate model directory does not exist: {model_dir}")
    if not token.strip():
        raise ValueError("Hugging Face token must be non-empty")

    from huggingface_hub import HfApi

    api = HfApi(token=token)
    api.create_repo(repo_id=repo_id, repo_type="model", private=private, exist_ok=True)

    for target_revision in (revision, production_revision):
        api.create_branch(
            repo_id=repo_id,
            repo_type="model",
            branch=target_revision,
            revision="main",
            exist_ok=True,
        )

    candidate_ops = _commit_operations(model_dir, candidate_dir, ("manifest.json", "metrics.json", "promotion.json"))
    api.create_commit(
        repo_id=repo_id,
        repo_type="model",
        revision=revision,
        operations=candidate_ops,
        commit_message=f"Publish Expense Tracker candidate {revision}",
    )

    production_ops = _commit_operations(model_dir, candidate_dir, ("manifest.json", "metrics.json"))
    api.create_commit(
        repo_id=repo_id,
        repo_type="model",
        revision=production_revision,
        operations=production_ops,
        commit_message=f"Promote Expense Tracker candidate {revision} to {production_revision}",
    )

    restarted = False
    if space_repo_id:
        values = api.get_space_variables(repo_id=space_repo_id)
        desired = {
            "MODEL_ID": repo_id,
            "MODEL_REVISION": production_revision,
        }
        if model_type:
            desired["MODEL_TYPE"] = model_type
        for key, value in desired.items():
            existing = values.get(key)
            if existing is None or str(existing.value) != value:
                api.add_space_variable(repo_id=space_repo_id, key=key, value=value)
        api.restart_space(repo_id=space_repo_id, token=token)
        restarted = True

    return {
        "repo_id": repo_id,
        "revision": revision,
        "production_revision": production_revision,
        "model_ref": f"hf://{repo_id}@{production_revision}",
        "space_repo_id": space_repo_id,
        "space_url": space_url,
        "space_restarted": restarted,
    }


def wait_for_space_revision(
    space_url: str,
    expected_revision: str,
    *,
    expected_run_id: str | None = None,
    timeout_seconds: int = 600,
    interval_seconds: int = 10,
) -> dict:
    """Wait for the serving Space health endpoint to report the expected model revision (and run_id when given)."""
    if not space_url.strip():
        raise ValueError("space_url must be non-empty")
    parsed = urlparse(space_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("space_url must be an http(s) URL")
    if timeout_seconds < 1 or interval_seconds < 1:
        raise ValueError("timeout_seconds and interval_seconds must be >= 1")

    health_url = f"{space_url.rstrip('/')}/health"
    deadline = time.monotonic() + timeout_seconds
    last_error = "space did not become ready"
    while time.monotonic() < deadline:
        request = Request(health_url, headers={"Accept": "application/json"}, method="GET")
        try:
            with urlopen(request, timeout=min(30, interval_seconds + 10)) as response:  # nosec B310
                if response.status == 200:
                    payload = json.loads(response.read().decode("utf-8"))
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
