"""TF-IDF + calibrated linear classifier for fast, low-memory expense categorization.

Implements :class:`TfidfCategoryModel` and :class:`PredictionBatch` for CPU-friendly
training, deterministic serialization, and sub-millisecond batch inference.

Examples:
    Predict categories for a batch of descriptions::

        from expense_ml.models.tfidf import TfidfCategoryModel
        # batch = model.predict(["Starbucks Coffee", "Netflix Subscription"])
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
from scipy.sparse import hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from .integrity import verify_and_load_joblib, write_checksum

logger = logging.getLogger(__name__)


@dataclass
class PredictionBatch:
    """Predicted category labels, confidence scores, and top-N probability distributions."""
    labels: list[str]
    confidence: list[float]
    top_k: list[list[tuple[str, float]]]


class TfidfCategoryModel:
    """Calibrated linear classifier over character/word TF-IDF n-grams for fast CPU inference."""
    def __init__(
        self,
        word_vectorizer: TfidfVectorizer,
        char_vectorizer: TfidfVectorizer,
        classifier: LogisticRegression,
        labels: list[str],
    ):
        self.word_vectorizer = word_vectorizer
        self.char_vectorizer = char_vectorizer
        self.classifier = classifier
        self.labels = labels

    @classmethod
    def fit(cls, texts, labels, seed: int = 42) -> TfidfCategoryModel:
        """Fits the model on training inputs and stores learned parameters."""
        word = TfidfVectorizer(
            ngram_range=(1, 2),
            min_df=2,
            max_features=120_000,
            sublinear_tf=True,
        )
        char = TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(3, 5),
            min_df=2,
            max_features=80_000,
            sublinear_tf=True,
        )
        n_rows = len(texts)
        logger.info("TF-IDF fit: vectorizing word n-grams on %d rows...", n_rows)
        x_word = word.fit_transform(texts)
        logger.info("TF-IDF fit: vectorizing char n-grams on %d rows...", n_rows)
        x_char = char.fit_transform(texts)
        X = hstack([x_word, x_char], format="csr")
        classes = sorted(set(labels))
        if len(classes) < 2:
            raise ValueError("TfidfCategoryModel.fit requires at least two distinct labels.")
        logger.info(
            "TF-IDF fit: training LogisticRegression (saga) on %d rows x %d features (%d classes).",
            n_rows,
            X.shape[1],
            len(classes),
        )
        clf = LogisticRegression(
            C=1.5,
            solver="saga",
            max_iter=400,
            tol=1e-4,
            class_weight="balanced",
            random_state=seed,
        )
        clf.fit(X, labels)
        logger.info("TF-IDF fit: converged in %s iterations.", getattr(clf, "n_iter_", "done"))
        return cls(word, char, clf, classes)

    def predict(self, texts, top_n: int = 3) -> PredictionBatch:
        """Runs inference over input records and returns structured predictions."""
        if top_n < 1:
            raise ValueError("top_n must be >= 1")
        values = list(texts)
        if not values:
            return PredictionBatch([], [], [])
        effective_top_n = min(top_n, len(self.labels))
        if effective_top_n < 1:
            raise ValueError("The model has no learned labels")
        X = hstack(
            [
                self.word_vectorizer.transform(values),
                self.char_vectorizer.transform(values),
            ],
            format="csr",
        )
        probs = self.classifier.predict_proba(X)
        order = np.argsort(-probs, axis=1)[:, :effective_top_n]
        labels = [str(self.classifier.classes_[row[0]]) for row in order]
        confidence = [float(probs[i, row[0]]) for i, row in enumerate(order)]
        top_k = [
            [(str(self.classifier.classes_[j]), float(probs[i, j])) for j in row]
            for i, row in enumerate(order)
        ]
        return PredictionBatch(labels, confidence, top_k)

    def save(self, path: Path) -> None:
        """Persists the trained model artifact and its integrity checksum to disk."""
        path.mkdir(parents=True, exist_ok=True)
        artifact = path / "model.joblib"
        joblib.dump(self, artifact)
        write_checksum(artifact)
        metadata = {
            "model_type": "tfidf_logistic_regression",
            "labels": self.labels,
            "word_features": "word 1-2 grams, max_features=120000",
            "character_features": "char_wb 3-5 grams, max_features=80000",
            "solver": "saga",
        }
        (path / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> TfidfCategoryModel:
        """Loads and integrity-verifies a persisted model artifact from disk."""
        artifact = path / "model.joblib"
        if not artifact.is_file():
            raise FileNotFoundError(f"TF-IDF model artifact not found: {artifact}")
        return verify_and_load_joblib(artifact, cls)
