"""Model implementations for transaction categorization, merchant matching, and anomaly detection.

Re-exports auxiliary index/anomaly models, integrity verification helpers, and
baseline/transformer category classifiers.

Examples:
    Import the TF-IDF classifier from the package::

        from expense_ml.models.tfidf import TfidfCategoryModel
"""

from .auxiliary import (
    DuplicateSimilarityModel,
    ForecastResult,
    MerchantMatch,
    MerchantSimilarityIndex,
    SpendingForecastModel,
    TransactionAnomalyModel,
)

__all__ = [
    "MerchantSimilarityIndex",
    "MerchantMatch",
    "DuplicateSimilarityModel",
    "TransactionAnomalyModel",
    "SpendingForecastModel",
    "ForecastResult",
]
