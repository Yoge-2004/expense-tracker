"""Auxiliary ML models for merchant similarity, duplicate detection, and anomaly scoring.

Provides :class:`MerchantSimilarityIndex`, :class:`DuplicateSimilarityModel`,
:class:`TransactionAnomalyModel`, and :class:`SpendingForecastModel` to enrich
category predictions with near-duplicate, outlier, and forecast signals.
"""

from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.neighbors import NearestNeighbors

from .auxiliary_analytics import (
    ForecastResult,
    SpendingForecastModel,
    TransactionAnomalyModel,
    _bounded_jobs,
)
from .integrity import verify_and_load_joblib, write_checksum

logger = logging.getLogger(__name__)

_MERCHANT_STOP_RE = re.compile(r"\b(?:upi|imps|neft|rtgs|txn|ref|rrn)\b")
_MERCHANT_DIGITS_RE = re.compile(r"\d+")
_MERCHANT_NON_ALNUM_RE = re.compile(r"[^a-z0-9& ]+")
_MERCHANT_WS_RE = re.compile(r"\s+")


def _merchant_key(text: str) -> str:
    text = str(text).lower()
    text = _MERCHANT_STOP_RE.sub(" ", text)
    text = _MERCHANT_DIGITS_RE.sub(" ", text)
    text = _MERCHANT_NON_ALNUM_RE.sub(" ", text)
    return _MERCHANT_WS_RE.sub(" ", text).strip()


@dataclass
class MerchantMatch:
    """Typed match record pairing a matched merchant description with its similarity score."""
    merchant: str
    score: float


class MerchantSimilarityIndex:
    """Vectorized TF-IDF cosine-similarity index for nearest-neighbor merchant lookup."""

    def __init__(self, vectorizer: TfidfVectorizer, index: NearestNeighbors, merchants: list[str]):
        self.vectorizer = vectorizer
        self.index = index
        self.merchants = merchants

    @classmethod
    def fit(cls, texts: list[str], max_merchants: int = 100_000) -> "MerchantSimilarityIndex":
        """Fits the model on training inputs and stores learned parameters."""
        merchants = sorted({_merchant_key(x) for x in texts if _merchant_key(x)})
        if len(merchants) > max_merchants:
            rng = np.random.default_rng(42)
            merchants = sorted(rng.choice(merchants, size=max_merchants, replace=False).tolist())
        if not merchants:
            raise ValueError("No merchant-like text was available for indexing.")
        vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=1, sublinear_tf=True)
        matrix = vectorizer.fit_transform(merchants)
        index = NearestNeighbors(metric="cosine", n_neighbors=min(5, len(merchants))).fit(matrix)
        logger.debug("Indexed %d unique normalized merchants", len(merchants))
        return cls(vectorizer, index, merchants)

    def match(self, text: str, top_k: int = 5) -> list[MerchantMatch]:
        """Executes `match` for the Expense ML pipeline."""
        key = _merchant_key(text)
        if not key or not self.merchants or top_k < 1:
            return []
        q = self.vectorizer.transform([key])
        distances, positions = self.index.kneighbors(q, n_neighbors=min(top_k, len(self.merchants)))
        matches: list[MerchantMatch] = []
        for d, p in zip(distances[0], positions[0]):
            sim = 1.0 - float(d)
            clamped = max(0.0, min(1.0, sim)) if math.isfinite(sim) else 0.0
            matches.append(MerchantMatch(self.merchants[p], clamped))
        return matches

    def save(self, path: Path) -> None:
        """Persists the trained model artifact and its integrity checksum to disk."""
        path.mkdir(parents=True, exist_ok=True)
        artifact = path / "model.joblib"
        joblib.dump(self, artifact)
        write_checksum(artifact)

    @classmethod
    def load(cls, path: Path) -> "MerchantSimilarityIndex":
        """Loads and integrity-verifies a persisted model artifact from disk."""
        target = path / "model.joblib" if path.is_dir() else path
        return verify_and_load_joblib(target, cls)


class DuplicateSimilarityModel:
    """Scores pairs of candidate transactions to flag potential duplicate entries."""

    def __init__(self, vectorizer: TfidfVectorizer, matrix):
        self.vectorizer = vectorizer
        self.matrix = matrix

    @classmethod
    def fit(cls, texts: list[str], max_rows: int = 200_000) -> "DuplicateSimilarityModel":
        """Fits the model on training inputs and stores learned parameters."""
        if len(texts) > max_rows:
            rng = np.random.default_rng(42)
            texts = rng.choice(np.asarray(texts, dtype=object), size=max_rows, replace=False).tolist()
        vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)
        matrix = vectorizer.fit_transform(texts)
        return cls(vectorizer, matrix)

    def duplicate_pairs(self, threshold: float = 0.92, max_pairs: int = 50_000) -> list[tuple[int, int, float]]:
        """Executes `duplicate pairs` for the Expense ML pipeline."""
        nn = NearestNeighbors(metric="cosine", radius=1.0 - threshold, n_jobs=_bounded_jobs()).fit(self.matrix)
        graph = nn.radius_neighbors_graph(self.matrix, mode="distance")
        rows, cols = graph.nonzero()
        pairs = []
        for i, j in zip(rows, cols):
            if i < j:
                pairs.append((int(i), int(j), float(1.0 - graph[i, j])))
                if len(pairs) >= max_pairs:
                    break
        return pairs

    def find_similar(
        self, query: str, candidates: list[str], threshold: float = 0.85, top_k: int = 5
    ) -> list[dict[str, str | float | int]]:
        """Executes `find similar` for the Expense ML pipeline."""
        if not candidates or not query or not str(query).strip() or top_k < 1:
            return []

        q_vec = self.vectorizer.transform([str(query).strip()])
        cand_mat = self.vectorizer.transform([str(c) for c in candidates])
        scores = cosine_similarity(q_vec, cand_mat)[0]
        results = []
        for idx, score in enumerate(scores):
            if float(score) >= threshold:
                results.append(
                    {
                        "text": candidates[idx],
                        "similarity": round(float(score), 4),
                        "index": idx,
                    }
                )
        results.sort(key=lambda x: x["similarity"], reverse=True)
        return results[:top_k]

    def save(self, path: Path) -> None:
        """Persists the trained model artifact and its integrity checksum to disk."""
        path.mkdir(parents=True, exist_ok=True)
        artifact = path / "model.joblib"
        joblib.dump(self, artifact)
        write_checksum(artifact)

    @classmethod
    def load(cls, path: Path) -> "DuplicateSimilarityModel":
        """Loads and integrity-verifies a persisted model artifact from disk."""
        target = path / "model.joblib" if path.is_dir() else path
        return verify_and_load_joblib(target, cls)


__all__ = [
    "DuplicateSimilarityModel",
    "ForecastResult",
    "MerchantMatch",
    "MerchantSimilarityIndex",
    "SpendingForecastModel",
    "TransactionAnomalyModel",
    "_bounded_jobs",
    "_merchant_key",
]
