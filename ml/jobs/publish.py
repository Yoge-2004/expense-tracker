"""Artifact and dataset publishing job for Hugging Face Hub repositories.

Uploads promoted model artifacts, integrity manifests, and curated training
datasets with retry handling, revision validation, and redirect protection.

Examples:
    Publish promoted model artifacts via CLI::

        python -m ml.jobs.publish --help
"""

from __future__ import annotations

import time
from pathlib import Path

try:
    from .space_health import (
        _BLOCKED_METADATA_HOSTS,
        _MAX_HEALTH_RESPONSE_BYTES,
        _NO_REDIRECT_OPENER,
        _NoRedirectHandler,
        _update_and_restart_space,
        wait_for_space_revision,
    )
except ImportError:
    try:
        from space_health import (
            _BLOCKED_METADATA_HOSTS,
            _MAX_HEALTH_RESPONSE_BYTES,
            _NO_REDIRECT_OPENER,
            _NoRedirectHandler,
            _update_and_restart_space,
            wait_for_space_revision,
        )
    except ImportError:
        from ml.jobs.space_health import (
            _BLOCKED_METADATA_HOSTS,
            _MAX_HEALTH_RESPONSE_BYTES,
            _NO_REDIRECT_OPENER,
            _NoRedirectHandler,
            _update_and_restart_space,
            wait_for_space_revision,
        )

__all__ = [
    "publish_candidate",
    "wait_for_space_revision",
    "_BLOCKED_METADATA_HOSTS",
    "_MAX_HEALTH_RESPONSE_BYTES",
    "_NO_REDIRECT_OPENER",
    "_NoRedirectHandler",
    "_update_and_restart_space",
]

_PROTECTED_REPO_FILES = frozenset({".gitattributes", "README.md"})
_REQUIRED_CANDIDATE_METADATA = ("manifest.json", "metrics.json")
_TRANSIENT_HTTP_CODES = frozenset({408, 429, 500, 502, 503, 504})


def _validate_revision(name: str, label: str) -> str:
    cleaned = name.strip()
    if not cleaned or any(ch.isspace() or ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"{label} must be a non-empty revision without whitespace or control characters")
    return cleaned


def _commit_operations(
    model_dir: Path,
    candidate_dir: Path,
    metadata_files: tuple[str, ...],
    *,
    existing_repo_files: set[str] | None = None,
):
    from huggingface_hub import CommitOperationAdd, CommitOperationDelete

    operations: list[CommitOperationAdd | CommitOperationDelete] = []
    staged_paths: set[str] = set()
    for file_path in sorted(p for p in model_dir.rglob("*") if p.is_file()):
        rel_path = file_path.relative_to(model_dir).as_posix()
        operations.append(CommitOperationAdd(path_in_repo=rel_path, path_or_fileobj=str(file_path)))
        staged_paths.add(rel_path)
    for filename in metadata_files:
        meta_path = candidate_dir / filename
        if meta_path.is_file():
            operations.append(CommitOperationAdd(path_in_repo=filename, path_or_fileobj=str(meta_path)))
            staged_paths.add(filename)
    datasets_dir = candidate_dir / "datasets"
    if datasets_dir.is_dir():
        for file_path in sorted(p for p in datasets_dir.rglob("*") if p.is_file()):
            rel_path = f"datasets/{file_path.relative_to(datasets_dir).as_posix()}"
            operations.append(CommitOperationAdd(path_in_repo=rel_path, path_or_fileobj=str(file_path)))
            staged_paths.add(rel_path)

    if existing_repo_files:
        stale_paths = sorted(existing_repo_files - staged_paths - _PROTECTED_REPO_FILES)
        operations.extend(CommitOperationDelete(path_in_repo=stale_path) for stale_path in stale_paths)
    return operations


def _list_existing_files(api, repo_id: str, revision: str) -> set[str]:
    try:
        return set(api.list_repo_files(repo_id=repo_id, repo_type="model", revision=revision))
    except Exception:  # noqa: BLE001 - new or empty branch has no files yet
        return set()


def _create_commit_with_retry(
    api, *, repo_id: str, revision: str, operations, commit_message: str, attempts: int = 3
) -> None:
    for attempt in range(1, attempts + 1):
        try:
            api.create_commit(
                repo_id=repo_id,
                repo_type="model",
                revision=revision,
                operations=operations,
                commit_message=commit_message,
            )
            return
        except Exception as exc:  # noqa: BLE001
            response = getattr(exc, "response", None)
            status_code = getattr(response, "status_code", None)
            if attempt == attempts or (status_code is not None and status_code not in _TRANSIENT_HTTP_CODES):
                raise
            time.sleep(2 * attempt)


def _publish_dataset_repo(
    api,
    datasets_dir: Path,
    dataset_repo_id: str | None,
    revision: str,
    *,
    private: bool,
) -> bool:
    cleaned_dataset_repo = (dataset_repo_id or "").strip() or None
    if not (cleaned_dataset_repo and datasets_dir.is_dir()):
        return False
    api.create_repo(repo_id=cleaned_dataset_repo, repo_type="dataset", private=private, exist_ok=True)
    from huggingface_hub import CommitOperationAdd

    ds_ops = [
        CommitOperationAdd(
            path_in_repo=file_path.relative_to(datasets_dir).as_posix(),
            path_or_fileobj=str(file_path),
        )
        for file_path in sorted(p for p in datasets_dir.rglob("*") if p.is_file())
    ]
    if not ds_ops:
        return False
    api.create_commit(
        repo_id=cleaned_dataset_repo,
        repo_type="dataset",
        revision="main",
        operations=ds_ops,
        commit_message=f"Publish cumulative training-ready dataset for {revision}",
    )
    return True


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
    dataset_repo_id: str | None = None,
    skip_space_restart: bool = False,
) -> dict:
    """Publish a versioned candidate atomically, prune stale production files, and optionally restart the Space."""
    if not candidate_dir.exists():
        raise FileNotFoundError(f"Candidate directory does not exist: {candidate_dir}")
    model_dir = candidate_dir / "model"
    if not model_dir.exists():
        raise FileNotFoundError(f"Candidate model directory does not exist: {model_dir}")
    for required_meta in _REQUIRED_CANDIDATE_METADATA:
        if not (candidate_dir / required_meta).is_file():
            raise FileNotFoundError(f"Candidate metadata file missing: {candidate_dir / required_meta}")
    if not token.strip():
        raise ValueError("Hugging Face token must be non-empty")
    revision = _validate_revision(revision, "revision")
    production_revision = _validate_revision(production_revision, "production_revision")

    from huggingface_hub import HfApi

    api = HfApi(token=token)
    api.create_repo(repo_id=repo_id, repo_type="model", private=private, exist_ok=True)

    for target_revision in dict.fromkeys((revision, production_revision)):
        if target_revision != "main":
            api.create_branch(
                repo_id=repo_id,
                repo_type="model",
                branch=target_revision,
                revision="main",
                exist_ok=True,
            )

    existing_candidate_files = _list_existing_files(api, repo_id, revision)
    candidate_ops = _commit_operations(
        model_dir,
        candidate_dir,
        ("manifest.json", "metrics.json", "promotion.json"),
        existing_repo_files=existing_candidate_files,
    )
    _create_commit_with_retry(
        api,
        repo_id=repo_id,
        revision=revision,
        operations=candidate_ops,
        commit_message=f"Publish Expense Tracker candidate {revision}",
    )

    existing_production_files = _list_existing_files(api, repo_id, production_revision)
    production_ops = _commit_operations(
        model_dir,
        candidate_dir,
        ("manifest.json", "metrics.json"),
        existing_repo_files=existing_production_files,
    )
    _create_commit_with_retry(
        api,
        repo_id=repo_id,
        revision=production_revision,
        operations=production_ops,
        commit_message=f"Promote Expense Tracker candidate {revision} to {production_revision}",
    )

    datasets_dir = candidate_dir / "datasets"
    dataset_published = _publish_dataset_repo(
        api,
        datasets_dir,
        dataset_repo_id,
        revision,
        private=private,
    )
    cleaned_space_repo = (space_repo_id or "").strip() or None
    restarted = False if skip_space_restart else _update_and_restart_space(
        api,
        cleaned_space_repo,
        repo_id=repo_id,
        production_revision=production_revision,
        model_type=model_type,
        token=token,
    )

    return {
        "repo_id": repo_id,
        "revision": revision,
        "production_revision": production_revision,
        "model_ref": f"hf://{repo_id}@{production_revision}",
        "space_repo_id": cleaned_space_repo,
        "space_url": space_url,
        "space_restarted": restarted,
        "training_dataset_published": (datasets_dir / "training-ready.parquet").is_file(),
        "dataset_repo_published": dataset_published,
    }
