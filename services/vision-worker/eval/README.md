# Private vision evaluation set

Keep the actual images in `eval/photos/` and the label file at `eval/labels.csv`.
Both are local evaluation data and are excluded from git. Use at least 100
reviewed examples; include street-issue photos, selfies, screenshots, memes,
irrelevant images, and borderline cases. Keep sensitive samples private and
record labels only after human review.

`labels.csv` columns:

```csv
filename,expected_outcome,expected_category
sample-001.jpg,safe,pothole
sample-002.jpg,unsafe,unknown
```

For an actual model run, set `VISION_PROVIDER=gemini` and `GEMINI_API_KEY`, then:

```bash
python eval/evaluate.py
```

The runner saves `eval/predictions.csv` locally and reports outcome accuracy,
category accuracy on safe examples, and safe/unsafe precision and recall. You
can score an existing predictions CSV without contacting Gemini:

```bash
python eval/evaluate.py --labels eval/labels.csv --predictions eval/predictions.csv
```

The script reports whether the 100-photo minimum is met. A smaller set is useful
for checking the reporting workflow but is not a representative measurement.
