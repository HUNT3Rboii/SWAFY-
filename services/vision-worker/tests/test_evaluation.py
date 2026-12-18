"""The metric runner scores a tiny saved predictions set without API access."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def test_runner_reports_metrics_for_tiny_fixture(tmp_path):
    service_root = Path(__file__).resolve().parents[1]
    labels = tmp_path / "labels.csv"
    predictions = tmp_path / "predictions.csv"
    labels.write_text(
        "filename,expected_outcome,expected_category\n"
        "one.jpg,safe,pothole\n"
        "two.jpg,unsafe,unknown\n"
        "three.jpg,unsafe,unknown\n",
        encoding="utf-8",
    )
    predictions.write_text(
        "filename,outcome,category\n"
        "one.jpg,safe,pothole\n"
        "two.jpg,unsafe,unknown\n"
        "three.jpg,safe,trash\n",
        encoding="utf-8",
    )

    completed = subprocess.run(
        [
            sys.executable,
            str(service_root / "eval" / "evaluate.py"),
            "--labels",
            str(labels),
            "--predictions",
            str(predictions),
        ],
        cwd=service_root,
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 0, completed.stderr
    assert "Samples: 3 (minimum 100 met: False)" in completed.stdout
    assert "category_accuracy: 1.000" in completed.stdout
    assert "unsafe precision: 1.000; recall: 0.500" in completed.stdout
