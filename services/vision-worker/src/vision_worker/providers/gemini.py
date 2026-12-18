"""Gemini Flash image classifier using schema-constrained JSON output."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

from ..preprocess import preprocess
from ..result import validate_dict
from . import Provider

MODEL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["outcome", "category", "confidence", "reason"],
    "additionalProperties": False,
    "properties": {
        "outcome": {"type": "string", "enum": ["safe", "unsafe", "unavailable"]},
        "category": {
            "type": "string",
            "enum": ["pothole", "trash", "graffiti", "broken_light", "other", "unknown"],
        },
        "confidence": {"type": ["number", "null"]},
        "reason": {"type": "string"},
    },
}

_PROMPT_PATH = Path(__file__).resolve().parents[3] / "prompts" / "classify.txt"


class GeminiProvider(Provider):
    """Calls Gemini with sanitized image bytes and validates its response."""

    name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-3.8-flash", client=None) -> None:
        if not api_key and client is None:
            raise ValueError("Gemini API key is required")
        self.model = model
        if client is None:
            from google import genai

            client = genai.Client(api_key=api_key)
        self.client = client
        self.prompt = _PROMPT_PATH.read_text(encoding="utf-8")

    def classify(self, image_path: str) -> dict[str, Any]:
        image = preprocess(image_path)
        image_b64 = base64.b64encode(image.data).decode("ascii")
        response = self.client.interactions.create(
            model=self.model,
            input=[
                {"type": "text", "text": self.prompt},
                {"type": "image", "data": image_b64, "mime_type": image.mime_type},
            ],
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": MODEL_SCHEMA,
            },
        )
        if not response.output_text:
            raise ValueError("Gemini returned an empty structured response")
        payload = json.loads(response.output_text)
        # Validate against the full worker contract, including cross-field rules.
        result = validate_dict({**payload, "provider": self.name})
        return result.as_dict()
