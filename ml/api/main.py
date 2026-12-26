"""Compatibility ASGI entrypoint re-exporting the FastAPI ``app`` instance.

Allows Uvicorn and container entrypoints to launch the ML inference API via
``uvicorn ml.api.main:app`` while keeping the canonical application code under
:mod:`expense_ml.api.main`.

Examples:
    Run the local inference server::

        uvicorn ml.api.main:app --host 0.0.0.0 --port 8000 --reload
"""

from expense_ml.api.main import app

__all__ = ["app"]
