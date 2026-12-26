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
_FORBIDDEN_ROOTS = tuple(Path(p) for p in ("/etc", "/sys", "/proc", "/dev", "/boot"))


def sha256_file(path: Path) -> str:
    """Return the lowercase hex SHA-256 digest of a regular file."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(_CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def checksum_path_for(artifact: Path) -> Path:
    """Returns the companion `.sha256` checksum file path for a serialized model artifact."""
    return artifact.with_name(f"{artifact.name}.sha256")


def write_checksum(artifact: Path) -> Path:
    """Write a ``<artifact>.sha256`` sidecar file next to a saved model artifact."""
    digest = sha256_file(artifact)
    sidecar = checksum_path_for(artifact)
    sidecar.write_text(f"{digest}  {artifact.name}\n", encoding="utf-8")
    return sidecar


def verify_and_load_joblib(artifact: Path, expected_type: type[_T]) -> _T:
    """Verify artifact path, optional/required SHA-256 sidecar, and expected Python type."""
    resolved = artifact.resolve()
    if any(resolved == root or root in resolved.parents for root in _FORBIDDEN_ROOTS):
        raise ValueError(f"Model artifact resolves to a forbidden system path: {artifact}")
    if not resolved.is_file():
        raise FileNotFoundError(f"Model artifact not found: {artifact}")

    sidecar = checksum_path_for(artifact)
    require_checksum = os.getenv("EXPENSE_ML_REQUIRE_ARTIFACT_CHECKSUMS", "0").strip() == "1"
    if sidecar.is_file():
        raw = sidecar.read_text(encoding="utf-8").strip()
        expected_hex = raw.split()[0].lower() if raw else ""
        if len(expected_hex) != 64 or any(c not in "0123456789abcdef" for c in expected_hex):
            raise ValueError(f"Invalid SHA-256 checksum format in {sidecar}")
        actual_hex = sha256_file(resolved)
        if not hmac.compare_digest(actual_hex, expected_hex):
            raise ValueError(f"SHA-256 checksum mismatch for model artifact: {artifact}")
    elif require_checksum:
        raise ValueError(f"Missing required SHA-256 checksum sidecar: {sidecar}")

    loaded = joblib.load(resolved)
    if not isinstance(loaded, expected_type):
        raise TypeError(f"Expected {expected_type.__name__} artifact, got {type(loaded).__name__}")
    return loaded
