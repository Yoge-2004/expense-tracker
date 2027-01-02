"""Quality-gate evaluation and atomic promotion of candidate ML artifacts."""
from __future__ import annotations

import json
import shutil
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class PromotionDecision:
    """Structured gate verdict recording whether a candidate model beat the active production model."""
    promote: bool
    reason: str
    checks: dict[str, bool]

    def to_dict(self) -> dict:
        """Serializes the dataclass instance into a JSON-compatible dictionary."""
        return asdict(self)


def evaluate_candidate(
    candidate: dict,
    current: dict | None,
    *,
    minimum_accuracy: float,
    minimum_macro_f1: float,
    macro_f1_tolerance: float = 0.0,
) -> PromotionDecision:
    """Apply non-regression and absolute quality gates to a candidate model."""
    candidate_accuracy = float(candidate.get("test_accuracy", 0.0))
    candidate_macro_f1 = float(candidate.get("test_macro_f1", 0.0))
    tolerance = max(0.0, float(macro_f1_tolerance))
    checks = {
        "minimum_accuracy": candidate_accuracy >= minimum_accuracy,
        "minimum_macro_f1": candidate_macro_f1 >= minimum_macro_f1,
    }
    if current is not None:
        current_accuracy = float(current.get("test_accuracy", 0.0))
        current_macro_f1 = float(current.get("test_macro_f1", 0.0))
        checks["non_regression_accuracy"] = candidate_accuracy >= current_accuracy
        checks["non_regression_macro_f1"] = candidate_macro_f1 >= (current_macro_f1 - tolerance)
        metrics_summary = (
            f"acc={candidate_accuracy:.4f} vs prod={current_accuracy:.4f}, "
            f"macro_f1={candidate_macro_f1:.4f} vs prod={current_macro_f1:.4f}"
        )
    else:
        metrics_summary = f"acc={candidate_accuracy:.4f}, macro_f1={candidate_macro_f1:.4f}, prod=none"

    failed = [name for name, passed in checks.items() if not passed]
    if failed:
        return PromotionDecision(
            False,
            f"Promotion gates failed: {', '.join(failed)} ({metrics_summary})",
            checks,
        )
    return PromotionDecision(True, f"Candidate passed all promotion gates ({metrics_summary})", checks)


def write_promotion_decision(decision: PromotionDecision, output: Path) -> None:
    """Writes a `PromotionDecision` manifest to JSON for CI and governance auditing."""
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(decision.to_dict(), indent=2), encoding="utf-8")


def promote_candidate(
    candidate_dir: Path,
    production_dir: Path,
    *,
    decision: PromotionDecision,
) -> Path | None:
    """Promote a validated candidate by creating a new immutable revision directory."""
    if not decision.promote:
        return None
    model_dir = candidate_dir / "model"
    if not model_dir.exists():
        raise ValueError(f"Candidate model directory does not exist: {model_dir}")

    production_dir.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((candidate_dir / "manifest.json").read_text(encoding="utf-8"))
    revision = str(manifest["model_revision"]).strip()
    if not revision or revision in {".", ".."} or Path(revision).name != revision or "/" in revision or "\\" in revision:
        raise ValueError(f"Invalid model_revision path segment: {revision!r}")
    target = (production_dir / revision).resolve()
    if production_dir.resolve() not in target.parents:
        raise ValueError(f"Model revision escapes production directory: {revision!r}")
    if target.exists():
        raise FileExistsError(f"Production model revision already exists: {target}")
    target.mkdir(parents=True)
    for source in model_dir.rglob("*"):
        relative = source.relative_to(model_dir)
        destination = target / relative
        if source.is_dir():
            destination.mkdir(parents=True, exist_ok=True)
        else:
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
    return target
