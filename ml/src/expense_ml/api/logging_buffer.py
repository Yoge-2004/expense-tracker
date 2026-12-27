"""Thread-safe ring-buffer logging handler for live ML inference and training telemetry."""
from __future__ import annotations

import contextlib
import logging
import os
import re
import threading
from collections import deque
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

LOG_BUFFER_CAPACITY = 1000
MAX_LOG_MESSAGE_CHARS = 4096
MAX_LOG_SCAN_CHARS = 8192
MAX_LOG_FILE_BYTES = 10 * 1024 * 1024  # 10 MiB

# Regex pattern for detecting tqdm progress bars
TQDM_PATTERN = re.compile(r"(?:\d+%\s*\|.*?\||\d+/\d+\s+\[.*?(?:it/s|s/it)\]|%\s*\|.*?\|\s*\d+/\d+)")
# Regex pattern for sanitizing/redacting sensitive tokens and credentials
SECRET_REDACT_PATTERNS = [
    (re.compile(r"(hf_[a-zA-Z0-9]{16,})", re.IGNORECASE), "hf_[REDACTED]"),
    (re.compile(r"((?:token|secret|password|passwd|api_?key|db_backup_key|jwt_secret)=)(['\"]?[^&'\s\"]{4,}['\"]?)", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r'("(?:token|secret|password|api_key|apiKey|trainingToken)"\s*:\s*")([^"]+)(")', re.IGNORECASE), r"\1[REDACTED]\3"),
    (re.compile(r"((?:X-ML-Training-Token|X-ML-Internal-Token|X-Sync-Token)\s*[:=]\s*)(\S+)", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(Bearer\s+)[a-zA-Z0-9_\-\.]{12,}", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"), "gh_[REDACTED]"),
    (re.compile(r"(https?://[^\s:@/]+:)([^\s@/]+)(@)", re.IGNORECASE), r"\1[REDACTED]\3"),
]


_LEVEL_SEVERITY_MAP: dict[str, int] = {
    "CRITICAL": 50,
    "FATAL": 50,
    "ERROR": 40,
    "WARNING": 30,
    "WARN": 30,
    "INFO": 20,
    "DEBUG": 10,
    "TRACE": 5,
}


def _level_severity(lvl: str) -> int:
    return _LEVEL_SEVERITY_MAP.get((lvl or "").strip().upper(), 0)


def _normalize_level(lvl: str) -> str:
    norm = (lvl or "INFO").strip().upper()
    if norm == "WARNING":
        return "WARN"
    if norm in {"CRITICAL", "FATAL"}:
        return "ERROR"
    return norm


def _clean_message(msg: str) -> tuple[str, bool]:
    """Cleans terminal control characters, handles carriage returns (\\r), redacts secrets, and detects tqdm."""
    # Normalize CRLF to LF before collapsing bare \r terminal updates so multi-line messages keep all lines.
    msg = msg.replace("\r\n", "\n").strip("\n")

    # Handle carriage return updates per line: keep only the terminal's visible state after the last \r
    if "\r" in msg:
        msg = "\n".join(line.split("\r")[-1] for line in msg.split("\n"))

    # Bound scan input before running regexes so oversized log lines cannot cause CPU stalls
    if len(msg) > MAX_LOG_SCAN_CHARS:
        msg = msg[:MAX_LOG_SCAN_CHARS] + "...[truncated]"

    # Detect tqdm progress
    is_tqdm = bool(TQDM_PATTERN.search(msg))

    # Strip trailing whitespace
    msg = msg.rstrip()

    # Redact sensitive credentials/tokens before capping length so secrets cannot survive truncation boundaries
    for pat, repl in SECRET_REDACT_PATTERNS:
        msg = pat.sub(repl, msg)

    if len(msg) > MAX_LOG_MESSAGE_CHARS:
        msg = msg[:MAX_LOG_MESSAGE_CHARS] + "...[truncated]"

    return msg, is_tqdm


def _safe_log_path(raw_path: str | None) -> Path | None:
    if not raw_path or not raw_path.strip():
        return None
    try:
        p = Path(raw_path.strip()).resolve()
        forbidden_roots = tuple(Path(prefix) for prefix in ("/etc", "/sys", "/proc", "/usr", "/bin", "/sbin", "/boot", "/dev"))
        if any(p == root or root in p.parents for root in forbidden_roots):
            return None
        return p
    except Exception:  # noqa: BLE001
        return None


class RingBufferLogHandler(logging.Handler):
    """Thread-safe ring buffer log handler with level normalization and tqdm progress deduplication."""

    def __init__(self, capacity: int = LOG_BUFFER_CAPACITY, log_file: Path | None = None) -> None:
        super().__init__()
        self.capacity = capacity
        self.buffer: deque[dict[str, Any]] = deque(maxlen=capacity)
        self._lock = threading.Lock()
        self._file_lock = threading.Lock()
        self.log_file = log_file
        if self.log_file:
            with contextlib.suppress(Exception):
                self.log_file.parent.mkdir(parents=True, exist_ok=True)

    def emit(self, record: logging.LogRecord) -> None:
        """Appends a formatted log record into the bounded in-memory log buffer."""
        try:
            timestamp = datetime.fromtimestamp(record.created, UTC).isoformat()
            raw_msg = record.getMessage()
            if record.exc_info:
                formatter = self.formatter or logging.Formatter()
                raw_msg = f"{raw_msg}\n{formatter.formatException(record.exc_info)}"
            clean_msg, is_tqdm = _clean_message(raw_msg)
            if not clean_msg:
                return

            normalized_lvl = _normalize_level(record.levelname)
            severity = _level_severity(normalized_lvl)
            thread_name = record.threadName or "python-worker"
            logger_name = record.name

            with self._lock:
                # If this entry is a tqdm progress bar and the previous entry was also a progress bar
                # from the same logger, update the existing entry in-place to prevent buffer flooding.
                if is_tqdm and len(self.buffer) > 0 and self.buffer[-1].get("_is_tqdm") and self.buffer[-1].get("logger") == logger_name:
                    self.buffer[-1]["timestamp"] = timestamp
                    self.buffer[-1]["level"] = normalized_lvl
                    self.buffer[-1]["_severity"] = severity
                    self.buffer[-1]["message"] = clean_msg
                else:
                    entry = {
                        "timestamp": timestamp,
                        "level": normalized_lvl,
                        "_severity": severity,
                        "thread": thread_name,
                        "logger": logger_name,
                        "message": clean_msg,
                        "_is_tqdm": is_tqdm,
                    }
                    self.buffer.append(entry)

            if self.log_file:
                with contextlib.suppress(Exception):
                    formatted_line = f"[{timestamp}] [{normalized_lvl}] [{thread_name}] [{logger_name}] {clean_msg}\n"
                    self._append_log_line(formatted_line)
        except Exception:  # noqa: BLE001
            self.handleError(record)

    def get_logs(
        self,
        limit: int = 150,
        level: str | None = None,
        query: str | None = None,
    ) -> list[dict[str, Any]]:
        """Queries recent buffered API log entries filtered by limit, severity level, and substring."""
        lvl_filter = (level or "ALL").strip().upper()
        min_severity = _level_severity(lvl_filter)
        q = (query or "").strip().lower()

        with self._lock:
            snapshot = list(self.buffer)

        result: list[dict[str, Any]] = []
        for entry in snapshot:
            entry_severity = entry.get("_severity", _level_severity(entry["level"]))
            # Severity-based filter: if "WARN", returns WARN, ERROR; if "INFO", returns INFO, WARN, ERROR
            if min_severity > 0 and entry_severity < min_severity:
                continue
            if q and q not in entry["message"].lower() and q not in entry["logger"].lower():
                continue

            result.append({
                "timestamp": entry["timestamp"],
                "level": entry["level"],
                "thread": entry["thread"],
                "logger": entry["logger"],
                "message": entry["message"],
            })

        max_lines = min(max(limit, 1), self.capacity)
        if len(result) > max_lines:
            return result[-max_lines:]
        return result

    def _append_log_line(self, formatted_line: str) -> None:
        if not self.log_file:
            return
        with self._file_lock:
            if self.log_file.exists() and self.log_file.stat().st_size >= MAX_LOG_FILE_BYTES:
                rotated = self.log_file.with_name(self.log_file.name + ".1")
                self.log_file.replace(rotated)
            fd = os.open(self.log_file, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            with os.fdopen(fd, "a", encoding="utf-8") as f:
                f.write(formatted_line)


_handler_instance: RingBufferLogHandler | None = None
_init_lock = threading.Lock()


def setup_api_logging() -> RingBufferLogHandler:
    """Attaches the in-memory ring-buffer handler to the FastAPI/Uvicorn loggers."""
    global _handler_instance
    with _init_lock:
        if _handler_instance is not None:
            return _handler_instance

        log_file_env = os.getenv("EXPENSE_ML_LOG_FILE")
        log_file_path = _safe_log_path(log_file_env)

        handler = RingBufferLogHandler(capacity=LOG_BUFFER_CAPACITY, log_file=log_file_path)
        formatter = logging.Formatter(
            fmt="[%(asctime)s] [%(levelname)s] [%(threadName)s] %(name)s: %(message)s"
        )
        handler.setFormatter(formatter)

        root = logging.getLogger()
        if handler not in root.handlers:
            root.addHandler(handler)

        for name in ("uvicorn", "uvicorn.error", "uvicorn.access", "expense_ml"):
            log_obj = logging.getLogger(name)
            log_obj.setLevel(logging.INFO)
            # Only attach directly when propagation to root is disabled to avoid duplicate entries.
            if not log_obj.propagate and handler not in log_obj.handlers:
                log_obj.addHandler(handler)

        _handler_instance = handler
        logging.getLogger("expense_ml.api").info(
            "Python ML logging buffer initialized (capacity=%d, log_file=%s)",
            LOG_BUFFER_CAPACITY,
            str(log_file_path) if log_file_path else "in-memory only",
        )
        return handler


def get_log_handler() -> RingBufferLogHandler:
    """Returns the singleton in-memory ring-buffer log handler."""
    if _handler_instance is None:
        return setup_api_logging()
    return _handler_instance
