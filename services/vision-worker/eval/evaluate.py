"""Run a private image evaluation or score saved predictions against labels."""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path
from typing import Iterable

# This file is runnable directly from the service folder without installing the package.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from vision_worker.classify import classify
from vision_worker.config import Config


def _read_csv(path: Path, required: set[str]) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8-sig") as stream:
        reader = csv.DictReader(stream)
        missing = required - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"{path} is missing columns: {', '.join(sorted(missing))}")
        return list(reader)


def _ratio(numerator: int, denominator: int) -> float | None:
    return numerator / denominator if denominator else None


def _binary_metrics(rows: Iterable[dict[str, str]], expected: str, predicted: str) -> dict[str, float | int | None]:
    rows = list(rows)
    true_positive = sum(row["expected_outcome"] == expected and row["outcome"] == predicted for row in rows)
    false_positive = sum(row["expected_outcome"] != expected and row["outcome"] == predicted for row in rows)
    false_negative = sum(row["expected_outcome"] == expected and row["outcome"] != predicted for row in rows)
    precision = _ratio(true_positive, true_positive + false_positive)
    recall = _ratio(true_positive, true_positive + false_negative)
    return {
        "precision": precision,
        "recall": recall,
        "tp": true_positive,
        "fp": false_positive,
        "fn": false_negative,
    }


def score(labels: list[dict[str, str]], predictions: list[dict[str, str]]) -> dict[str, object]:
    by_name = {row["filename"]: row for row in predictions}
    if len(by_name) != len(predictions):
        raise ValueError("predictions contain duplicate filenames")
    expected_names = {row["filename"] for row in labels}
    if len(expected_names) != len(labels):
        raise ValueError("labels contain duplicate filenames")
    if expected_names != set(by_name):
        missing = sorted(expected_names - set(by_name))
        extra = sorted(set(by_name) - expected_names)
        raise ValueError(f"prediction filenames do not match labels (missing={missing}, extra={extra})")

    joined = [{**label, **by_name[label["filename"]]} for label in labels]
    safe_rows = [row for row in joined if row["expected_outcome"] == "safe"]
    category_correct = sum(row["category"] == row["expected_category"] for row in safe_rows)
    outcome_correct = sum(row["outcome"] == row["expected_outcome"] for row in joined)
    return {
        "samples": len(joined),
        "minimum_100_met": len(joined) >= 100,
        "outcome_accuracy": _ratio(outcome_correct, len(joined)),
        "category_accuracy": _ratio(category_correct, len(safe_rows)),
        "category_samples": len(safe_rows),
        "safe": _binary_metrics(joined, "safe", "safe"),
        "unsafe": _binary_metrics(joined, "unsafe", "unsafe"),
    }


def _write_predictions(labels: list[dict[str, str]], photos: Path, output: Path) -> list[dict[str, str]]:
    fields = ["filename", "outcome", "category", "confidence", "reason", "provider"]
    expected_names = {row["filename"] for row in labels}
    saved = _read_csv(output, set(fields)) if output.exists() else []
    by_name = {row["filename"]: row for row in saved}
    if len(by_name) != len(saved):
        raise ValueError(f"{output} contains duplicate filenames")
    extra_names = set(by_name) - expected_names
    if extra_names:
        raise ValueError(f"{output} contains filenames not present in labels: {', '.join(sorted(extra_names))}")

    output.parent.mkdir(parents=True, exist_ok=True)
    mode = "a" if saved else "w"
    with output.open(mode, newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        if not saved:
            writer.writeheader()
            stream.flush()
        print(f"Resuming evaluation: {len(saved)}/{len(labels)} predictions already saved")
        for row in labels:
            filename = row["filename"]
            if filename in by_name:
                continue
            # Guard against a labels file reaching outside the private photo folder.
            image_path = (photos / filename).resolve()
            if not image_path.is_relative_to(photos.resolve()):
                raise ValueError(f"photo filename escapes the photos directory: {filename!r}")
            result = classify(str(image_path)).as_dict()
            if result["outcome"] == "unavailable" and result["reason"] == "provider failed":
                raise ValueError(f"Gemini request failed for {filename}; stopping instead of scoring a partial run")
            prediction = {"filename": filename, **{key: str(value if value is not None else "") for key, value in result.items()}}
            writer.writerow(prediction)
            stream.flush()
            by_name[filename] = prediction
            print(f"Saved prediction {len(by_name)}/{len(labels)}")

    return [by_name[row["filename"]] for row in labels]


def main(argv: list[str] | None = None) -> int:
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--labels", type=Path, default=root / "labels.csv", help="CSV: filename,expected_outcome,expected_category")
    parser.add_argument("--photos", type=Path, default=root / "photos", help="Private evaluation photo directory")
    parser.add_argument("--predictions", type=Path, help="Score this existing predictions CSV without calling Gemini")
    parser.add_argument("--output", type=Path, default=root / "predictions.csv", help="Where to save newly generated predictions")
    args = parser.parse_args(argv)

    try:
        labels = _read_csv(args.labels, {"filename", "expected_outcome", "expected_category"})
        if not labels:
            raise ValueError("labels file has no samples")
        if args.predictions:
            predictions = _read_csv(args.predictions, {"filename", "outcome", "category"})
        else:
            config = Config.from_env()
            if config.provider != "gemini" or not config.gemini_api_key:
                raise ValueError("set VISION_PROVIDER=gemini and GEMINI_API_KEY to run a model evaluation")
            predictions = _write_predictions(labels, args.photos, args.output)
        metrics = score(labels, predictions)
    except (OSError, ValueError) as exc:
        print(f"evaluation failed: {exc}", file=sys.stderr)
        return 2

    print(f"Samples: {metrics['samples']} (minimum 100 met: {metrics['minimum_100_met']})")
    for name in ("outcome_accuracy", "category_accuracy"):
        value = metrics[name]
        display = "n/a" if value is None else f"{value:.3f}"
        print(f"{name}: {display}")
    for outcome in ("safe", "unsafe"):
        values = metrics[outcome]
        precision = "n/a" if values["precision"] is None else format(values["precision"], ".3f")
        recall = "n/a" if values["recall"] is None else format(values["recall"], ".3f")
        print(f"{outcome} precision: {precision}; recall: {recall} " f"(tp={values['tp']}, fp={values['fp']}, fn={values['fn']})")
    if metrics["samples"] < 100:
        print("WARNING: add at least 100 labelled photos before treating these metrics as representative.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
