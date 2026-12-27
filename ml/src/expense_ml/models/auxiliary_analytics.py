"""Anomaly detection and spending forecast auxiliary ML models.

Provides :class:`TransactionAnomalyModel`, :class:`ForecastResult`, and
:class:`SpendingForecastModel` used by :mod:`expense_ml.models.auxiliary`.
"""

from __future__ import annotations

import logging
import math
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, IsolationForest
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.preprocessing import StandardScaler

from .integrity import verify_and_load_joblib, write_checksum

logger = logging.getLogger(__name__)


def _bounded_jobs() -> int:
    return max(1, min(2, os.cpu_count() or 1))


class TransactionAnomalyModel:
    """Detects statistical spending outliers relative to historical category/user distributions."""

    def __init__(self, model: IsolationForest, feature_columns: list[str], scaler: StandardScaler):
        self.model = model
        self.feature_columns = feature_columns
        self.scaler = scaler

    @classmethod
    def fit(cls, frame: pd.DataFrame, seed: int = 42) -> tuple["TransactionAnomalyModel", pd.DataFrame]:
        """Fits the model on training inputs and stores learned parameters."""
        numeric = frame.copy()
        feature_columns = []
        for candidate in ("amount", "balance", "hour", "day_of_week"):
            if candidate in numeric.columns:
                numeric[candidate] = pd.to_numeric(numeric[candidate], errors="coerce")
                if numeric[candidate].notna().any():
                    feature_columns.append(candidate)
        if "amount" not in feature_columns:
            raise ValueError("Anomaly detection requires a numeric amount column.")
        features = numeric[feature_columns].replace([np.inf, -np.inf], np.nan).fillna(0.0)
        scaler = StandardScaler().fit(features)
        X = scaler.transform(features)
        model = IsolationForest(
            n_estimators=300, contamination="auto", random_state=seed, n_jobs=_bounded_jobs()
        ).fit(X)
        output = frame.copy()
        output["anomaly_score"] = model.decision_function(X)
        output["is_anomaly"] = model.predict(X).astype(int) == -1
        logger.debug("Fitted TransactionAnomalyModel on %d rows with features=%s", len(frame), feature_columns)
        return cls(model, feature_columns, scaler), output

    def score(self, frame: pd.DataFrame) -> pd.DataFrame:
        """Executes `score` for the Expense ML pipeline."""
        numeric = frame.copy()
        for col in self.feature_columns:
            if col not in numeric.columns:
                numeric[col] = 0.0
            else:
                numeric[col] = pd.to_numeric(numeric[col], errors="coerce").fillna(0.0)
        features = numeric[self.feature_columns].replace([np.inf, -np.inf], np.nan).fillna(0.0)
        X = self.scaler.transform(features)
        output = frame.copy()
        output["anomaly_score"] = [round(float(s), 4) for s in self.model.decision_function(X)]
        output["is_anomaly"] = [bool(a) for a in (self.model.predict(X).astype(int) == -1)]
        return output

    def score_transactions(self, records: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Executes `score transactions` for the Expense ML pipeline."""
        if not records:
            return []
        frame = pd.DataFrame(records)
        scored = self.score(frame)
        scores = scored["anomaly_score"].tolist()
        flags = scored["is_anomaly"].tolist()
        results: list[dict[str, Any]] = []
        for rec, score_val, is_anom in zip(records, scores, flags):
            item = dict(rec)
            item["anomaly_score"] = round(float(score_val), 4) if math.isfinite(float(score_val)) else 0.0
            item["is_anomaly"] = bool(is_anom)
            results.append(item)
        return results

    @classmethod
    def default_baseline(cls, seed: int = 42) -> "TransactionAnomalyModel":
        """Executes `default baseline` for the Expense ML pipeline."""
        rng = np.random.default_rng(seed)
        n = 1000
        amounts = rng.exponential(scale=50.0, size=n) + rng.uniform(5.0, 500.0, size=n)
        hours = rng.integers(0, 24, size=n)
        dows = rng.integers(0, 7, size=n)
        balances = rng.uniform(500.0, 10000.0, size=n)
        synth = pd.DataFrame({
            "amount": amounts,
            "hour": hours,
            "day_of_week": dows,
            "balance": balances,
        })
        model, _ = cls.fit(synth, seed=seed)
        return model

    def save(self, path: Path) -> None:
        """Persists the trained model artifact and its integrity checksum to disk."""
        path.mkdir(parents=True, exist_ok=True)
        artifact = path / "model.joblib"
        joblib.dump(self, artifact)
        write_checksum(artifact)

    @classmethod
    def load(cls, path: Path) -> "TransactionAnomalyModel":
        """Loads and integrity-verifies a persisted model artifact from disk."""
        target = path / "model.joblib" if path.is_dir() else path
        return verify_and_load_joblib(target, cls)


@dataclass
class ForecastResult:
    """Typed output holding projected future spending totals and confidence intervals."""
    mae: float
    rmse: float
    r2: float
    actual: pd.Series
    predicted: pd.Series


class SpendingForecastModel:
    """Time-series forecaster projecting upcoming monthly expenditure trends."""

    def __init__(self, model: HistGradientBoostingRegressor, feature_columns: list[str]):
        self.model = model
        self.feature_columns = feature_columns

    @staticmethod
    def _daily_frame(frame: pd.DataFrame) -> pd.DataFrame:
        date_col = next((c for c in ("date", "transaction_date", "timestamp", "datetime") if c in frame.columns), None)
        amount_col = next((c for c in ("amount", "value", "transaction_amount") if c in frame.columns), None)
        if not date_col or not amount_col:
            raise ValueError("Spending forecast requires date/timestamp and amount columns.")
        dates = pd.to_datetime(frame[date_col], errors="coerce", utc=True).dt.tz_convert(None)
        amounts = pd.to_numeric(frame[amount_col], errors="coerce").replace([np.inf, -np.inf], np.nan)
        daily = pd.DataFrame({"date": dates.dt.floor("D"), "amount": amounts}).dropna()
        return daily.groupby("date", as_index=True)["amount"].sum().sort_index().to_frame()

    @classmethod
    def fit(cls, frame: pd.DataFrame, seed: int = 42, holdout_days: int = 28):
        """Fits the model on training inputs and stores learned parameters."""
        daily = cls._daily_frame(frame)
        if len(daily) < holdout_days + 35:
            raise ValueError("Spending forecast needs at least 63 daily observations.")
        work = daily.copy()
        work["dow"] = work.index.day_of_week
        work["day"] = work.index.day
        work["month"] = work.index.month
        work["lag_1"] = work["amount"].shift(1)
        work["lag_7"] = work["amount"].shift(7)
        work["lag_28"] = work["amount"].shift(28)
        work["roll_7"] = work["amount"].shift(1).rolling(7).mean()
        work["roll_28"] = work["amount"].shift(1).rolling(28).mean()
        work = work.dropna()
        features = ["dow", "day", "month", "lag_1", "lag_7", "lag_28", "roll_7", "roll_28"]
        split_at = len(work) - holdout_days
        train, test = work.iloc[:split_at], work.iloc[split_at:]
        model = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, random_state=seed)
        model.fit(train[features], train["amount"])
        pred = pd.Series(model.predict(test[features]), index=test.index, name="predicted")
        actual = test["amount"].rename("actual")
        logger.debug("Fitted SpendingForecastModel on %d daily observations (holdout=%d)", len(daily), holdout_days)
        return cls(model, features), ForecastResult(
            mae=float(mean_absolute_error(actual, pred)),
            rmse=float(mean_squared_error(actual, pred) ** 0.5),
            r2=float(r2_score(actual, pred)),
            actual=actual,
            predicted=pred,
        )

    def forecast(self, frame: pd.DataFrame | list[dict[str, Any]], horizon_days: int = 7) -> list[dict[str, str | float]]:
        """Executes `forecast` for the Expense ML pipeline."""
        if not 1 <= horizon_days <= 365:
            raise ValueError("horizon_days must be between 1 and 365.")
        if isinstance(frame, list):
            frame = pd.DataFrame(frame)
        daily = self._daily_frame(frame)
        if len(daily) < 28:
            raise ValueError(f"Need at least 28 days of daily spending history to forecast (received {len(daily)}).")
        history_amounts = [float(v) for v in daily["amount"].tolist()]
        forecasts: list[dict[str, str | float]] = []
        last_date = pd.to_datetime(daily.index.max())
        for i in range(1, horizon_days + 1):
            next_date = last_date + pd.DateOffset(days=int(i))
            lag_1 = history_amounts[-1]
            lag_7 = history_amounts[-7] if len(history_amounts) >= 7 else lag_1
            lag_28 = history_amounts[-28] if len(history_amounts) >= 28 else lag_7
            roll_7 = sum(history_amounts[-7:]) / min(7, len(history_amounts))
            roll_28 = sum(history_amounts[-28:]) / min(28, len(history_amounts))
            row = pd.DataFrame([{
                "dow": next_date.day_of_week,
                "day": next_date.day,
                "month": next_date.month,
                "lag_1": lag_1,
                "lag_7": lag_7,
                "lag_28": lag_28,
                "roll_7": roll_7,
                "roll_28": roll_28,
            }])[self.feature_columns]
            raw_pred = float(self.model.predict(row)[0])
            pred_amount = max(0.0, raw_pred) if math.isfinite(raw_pred) else 0.0
            forecasts.append({
                "date": next_date.strftime("%Y-%m-%d"),
                "predicted_amount": round(pred_amount, 2),
            })
            history_amounts.append(pred_amount)
        return forecasts

    @classmethod
    def default_baseline(cls, seed: int = 42) -> "SpendingForecastModel":
        """Executes `default baseline` for the Expense ML pipeline."""
        rng = np.random.default_rng(seed)
        dates = pd.date_range("2026-01-01", periods=90, freq="D")
        amounts = 30.0 + 10.0 * np.sin(np.arange(90) * 2 * np.pi / 7) + rng.normal(0, 5.0, 90)
        synth = pd.DataFrame({"date": dates, "amount": np.maximum(5.0, amounts)})
        model, _ = cls.fit(synth, seed=seed, holdout_days=14)
        return model

    def save(self, path: Path) -> None:
        """Persists the trained model artifact and its integrity checksum to disk."""
        path.mkdir(parents=True, exist_ok=True)
        artifact = path / "model.joblib"
        joblib.dump(self, artifact)
        write_checksum(artifact)

    @classmethod
    def load(cls, path: Path) -> "SpendingForecastModel":
        """Loads and integrity-verifies a persisted model artifact from disk."""
        target = path / "model.joblib" if path.is_dir() else path
        return verify_and_load_joblib(target, cls)
