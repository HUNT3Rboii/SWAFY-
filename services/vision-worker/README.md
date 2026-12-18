# Vision worker

Classifies report photos with hosted vision LLMs (Gemini primary, Groq fallback).
The worker never returns a boolean: `classify(image)` returns `outcome` of
`safe`, `unsafe`, or `unavailable` (fail closed — a broken checker never
approves a photo). `category` is one of the five frozen categories from
`docs/contracts/enums.md`, or `unknown` (worker-only, never stored).

Result fields (`schema.json`) match the decision part of
`PhotoCheckResultRequest` in `docs/contracts/openapi.yaml` (BE-1):
`outcome`, `category`, `confidence` (0-1, `null` when unavailable), `reason`,
`provider`. Unsafe and unavailable results always use category `unknown`.

## Phase 1 (AI-1)

- Service config from environment variables + logging (`config.py`, `log_setup.py`).
- JSON schema of the classify result, committed here (`schema.json`); see `INTEGRATION_NOTES.md` for the `docs/contracts/` copy.
- `classify()` and result type with fail-closed behaviour.
- Stub provider with canned safe/unsafe/unavailable/error results, selectable via `STUB_MODE`.
- Dockerfile (non-root user) + local docker-compose.yml (folder only).
- Tests under `tests/`.

## Phase 2 (AI-2)

- Gemini Flash primary provider (`GEMINI_MODEL`, defaults to `gemini-3.8-flash`) using schema-constrained JSON output.
- `preprocess()` accepts JPEG, PNG, and WebP only, rejects files over 10 MiB or 40 megapixels, corrects orientation, strips metadata by re-encoding, resizes to at most 1600 pixels per side, and compresses to JPEG.
- Safety and category policy lives in `prompts/classify.txt`.
- Private evaluation data layout and metric runner are documented in `eval/README.md`. Keep reviewed images in ignored `eval/photos/` and labels in ignored `eval/labels.csv`.

Configure `VISION_PROVIDER=gemini`, `GEMINI_API_KEY`, and optionally `GEMINI_MODEL` to use the primary provider. Invalid images, provider errors, empty responses, and schema violations all become `unavailable` through `classify()`.

## Run locally

```bash
pip install -r requirements.txt -r requirements-dev.txt
pytest
```

Evaluate the private photo set (requires at least 100 reviewed images and a Gemini key):

```bash
python eval/evaluate.py
```

Docker:

```bash
docker compose up
# or, to force a stub mode:
STUB_MODE=unsafe docker compose up --build
# a real provider without its key gives "unavailable", never "safe"
```

No real API key is required: the service starts cleanly with the stub provider.
