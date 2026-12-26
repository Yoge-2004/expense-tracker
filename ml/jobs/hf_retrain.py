# /// script
# requires-python = ">=3.14,<3.15"
# dependencies = []
#
# [tool.hf-jobs]
# name = "expense-tracker-ml-retrain"
# flavor = "cpu-basic"
# timeout = "30m"
# secrets = ["HF_TOKEN", "EXPENSE_ML_FEEDBACK_TOKEN"]
# env = { EXPENSE_ML_SCHEDULED = "1", EXPENSE_ML_NO_TRANSFORMER = "1", HF_MODEL_REPO = "Yoge-2004/expense-intelligence-model", HF_SPACE_REPO = "Yoge-2004/expense-tracker-backend", HF_SPACE_URL = "https://yoge-2004-expense-tracker-backend.hf.space", EXPENSE_ML_FEEDBACK_URL = "https://yoge-2004-expense-tracker-backend.hf.space" }
# ///

"""Stable Hugging Face Job wrapper that always trains the current repository revision."""

from __future__ import annotations

import os
import re
import shutil
import stat
import subprocess
import tempfile
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

REPOSITORY = "Yoge-2004/expense-tracker"
DEFAULT_BRANCH = "main"
_SAFE_REF_RE = re.compile(r"^[A-Za-z0-9._/-]{1,128}$")
MAX_ARCHIVE_BYTES = 200 * 1024 * 1024  # 200 MiB
MAX_EXTRACTED_BYTES = 500 * 1024 * 1024  # 500 MiB
MAX_ARCHIVE_MEMBERS = 20_000
DOWNLOAD_TIMEOUT_SECONDS = 60
UV_SYNC_TIMEOUT_SECONDS = 600
RETRAIN_TIMEOUT_SECONDS = 1500


def _resolve_archive_url() -> str:
    ref = os.getenv("EXPENSE_ML_REPO_REF", DEFAULT_BRANCH).strip() or DEFAULT_BRANCH
    if not _SAFE_REF_RE.fullmatch(ref) or ".." in ref or ref.startswith("/") or ref.endswith("/"):
        raise RuntimeError(f"Unsafe EXPENSE_ML_REPO_REF value: {ref!r}")
    return f"https://github.com/{REPOSITORY}/archive/refs/heads/{ref}.zip"


def _resolve_data_root() -> Path:
    configured = os.getenv("EXPENSE_ML_DATA_ROOT", "").strip()
    candidates = [Path(configured)] if configured else [Path("/data"), Path(tempfile.gettempdir()) / "expense-ml-job"]
    for candidate in candidates:
        try:
            candidate.mkdir(parents=True, exist_ok=True)
            if os.access(candidate, os.W_OK):
                return candidate
        except OSError:
            continue
    fallback = Path(tempfile.gettempdir()) / "expense-ml-job"
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def _download_archive(url: str, destination: Path) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise RuntimeError(f"Archive URL must use https: {url!r}")
    request = urllib.request.Request(url, headers={"User-Agent": "expense-tracker-ml-retrain/1.0"})
    written = 0
    with urllib.request.urlopen(request, timeout=DOWNLOAD_TIMEOUT_SECONDS) as response, destination.open("wb") as out:  # nosec B310
        while chunk := response.read(65_536):
            written += len(chunk)
            if written > MAX_ARCHIVE_BYTES:
                raise RuntimeError(f"Archive download exceeded {MAX_ARCHIVE_BYTES} bytes limit")
            out.write(chunk)


def _safe_extract_zip(archive: Path, workspace: Path) -> None:
    workspace_root = workspace.resolve()
    declared_size = 0
    extracted_size = 0
    with zipfile.ZipFile(archive) as archive_file:
        members = archive_file.infolist()
        if len(members) > MAX_ARCHIVE_MEMBERS:
            raise RuntimeError(f"Archive contains too many entries ({len(members)} > {MAX_ARCHIVE_MEMBERS})")
        for member in members:
            unix_mode = member.external_attr >> 16
            if stat.S_ISLNK(unix_mode):
                raise RuntimeError(f"Symlink entries are not permitted in archive: {member.filename}")
            if member.file_size < 0:
                raise RuntimeError(f"Invalid archive member size: {member.filename}")
            declared_size += member.file_size
            if declared_size > MAX_EXTRACTED_BYTES:
                raise RuntimeError(f"Archive uncompressed size exceeds {MAX_EXTRACTED_BYTES} bytes limit")
            target = (workspace / member.filename).resolve()
            if not target.is_relative_to(workspace_root):
                raise RuntimeError(f"Unsafe archive entry path: {member.filename}")
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive_file.open(member, "r") as src, target.open("wb") as dst:
                while chunk := src.read(65_536):
                    extracted_size += len(chunk)
                    if extracted_size > MAX_EXTRACTED_BYTES:
                        raise RuntimeError(f"Archive uncompressed size exceeds {MAX_EXTRACTED_BYTES} bytes limit")
                    dst.write(chunk)


def main() -> None:
    """CLI entrypoint parsing arguments and executing the module workflow."""
    data_root = _resolve_data_root()
    workspace = Path(tempfile.mkdtemp(prefix="expense-tracker-ml-", dir=str(data_root)))
    archive = workspace / "repo.zip"
    checkout = workspace / "repo"
    try:
        _download_archive(_resolve_archive_url(), archive)
        _safe_extract_zip(archive, workspace)
        extracted = next(workspace.glob("expense-tracker-*"), None)
        if extracted is None:
            raise RuntimeError("Downloaded archive did not contain an expense-tracker-* directory")
        extracted.rename(checkout)

        ml = checkout / "ml"
        if not (ml / "pyproject.toml").exists():
            raise RuntimeError("Downloaded repository does not contain ml/pyproject.toml")

        env = os.environ.copy()
        env.setdefault("EXPENSE_ML_NO_TRANSFORMER", "1")
        env["EXPENSE_ML_CONFIG"] = str(ml / "config" / "datasets.yaml")
        env.setdefault("EXPENSE_ML_PREPARED", str(data_root / "expense-ml-data" / "transactions.parquet"))
        env.setdefault("EXPENSE_ML_OUTPUT", str(data_root / "expense-ml-runs"))

        subprocess.run(
            ["uv", "sync", "--directory", str(ml), "--extra", "train", "--no-dev"],
            check=True,
            env=env,
            timeout=UV_SYNC_TIMEOUT_SECONDS,
        )
        subprocess.run(
            [
                "uv",
                "run",
                "--directory",
                str(ml),
                "--extra",
                "train",
                "python",
                "jobs/retrain.py",
            ],
            check=True,
            env=env,
            timeout=RETRAIN_TIMEOUT_SECONDS,
        )
    finally:
        shutil.rmtree(workspace, ignore_errors=True)


if __name__ == "__main__":
    main()
