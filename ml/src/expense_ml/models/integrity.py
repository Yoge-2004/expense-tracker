"""Artifact integrity verification and safe type-checked loading for joblib models."""

from __future__ import annotations

import hashlib
import hmac
import os
from pathlib import Path
from typing import TypeVar

import joblib

_T = TypeVar("_T")
_CHUNK_BYTES = 1024 * 1024  # 1 MiB


def sha256_file(path: Path) -> str:
    """Return the lowercase hex SHA-256 digest of a regular file."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(_CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def checksum_path_for(artifact: Path) -> Path:
    return artifact.with_name(f"{artifact.name}.sha256")


def write_checksum(artifact: Path) -> Path:
    """Write a ``<artifact>.sha256`` sidecar file next to a saved model artifact."""
    digest = sha256_file(artifact)
    sidecar = checksum_path_for(artifact)
    sidecar.write_text(f"{digest}  {artifact.name}\n", encoding="utf-8")
    return sidecar


def _is_allowed_symlink_target(artifact: Path, resolved: Path) -> bool:
    parent_root = artifact.parent.resolve()
    if resolved.is_relative_to(parent_root):
        return True
    # Hugging Face Hub stores snapshot files as symlinks into a sibling blobs/ directory
    # under the same repo cache root (e.g. models--<org>--<repo>/snapshots/<rev>/... -> ../../blobs/<digest>).
    for ancestor in (parent_root, *parent_root.parents):
        if ancestor.name == "snapshots":
            blobs_root = (ancestor.parent / "blobs").resolve()
            return resolved.is_relative_to(blobs_root)
    return False


def verify_and_load_joblib(artifact: Path, expected_type: type[_T]) -> _T:
    """Verify artifact path, optional/required SHA-256 sidecar, and expected Python type."""
    if artifact.is_symlink():
        resolved = artifact.resolve()
        if not _is_allowed_symlink_target(artifact, resolved):
            raise ValueError(f"Model artifact symlink escapes its directory: {artifact}")
    if not artifact.is_file():
        raise FileNotFoundError(f"Model artifact not found: {artifact}")

    sidecar = checksum_path_for(artifact)
    require_checksum = os.getenv("EXPENSE_ML_REQUIRE_ARTIFACT_CHECKSUMS", "0").strip() == "1"
    if sidecar.is_file():
        raw = sidecar.read_text(encoding="utf-8").strip()
        expected_hex = raw.split()[0].lower() if raw else ""
        if len(expected_hex) != 64 or any(c not in "0123456789abcdef" for c in expected_hex):
            raise ValueError(f"Invalid SHA-256 checksum format in {sidecar}")
        actual_hex = sha256_file(artifact)
        if not hmac.compare_digest(actual_hex, expected_hex):
            raise ValueError(f"SHA-256 checksum mismatch for model artifact: {artifact}")
    elif require_checksum:
        raise ValueError(f"Missing required SHA-256 checksum sidecar: {sidecar}")

    loaded = joblib.load(artifact)
    if not isinstance(loaded, expected_type):
        raise TypeError(f"Expected {expected_type.__name__} artifact, got {type(loaded).__name__}")
    return loaded
