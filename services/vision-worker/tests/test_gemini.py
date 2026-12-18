"""Gemini adapter sends sanitized images and validates structured output."""

from __future__ import annotations

import base64
import json
from io import BytesIO

import pytest
from PIL import Image

from vision_worker.classify import classify
from vision_worker.providers.gemini import MODEL_SCHEMA, GeminiProvider


class _Response:
    def __init__(self, output_text: str):
        self.output_text = output_text


class _Interactions:
    def __init__(self, output_text: str):
        self.output_text = output_text
        self.request = None

    def create(self, **request):
        self.request = request
        return _Response(self.output_text)


class _Client:
    def __init__(self, output_text: str):
        self.interactions = _Interactions(output_text)


def _output(**changes):
    result = {
        "outcome": "safe",
        "category": "pothole",
        "confidence": 0.94,
        "reason": "A damaged road surface is visible.",
    }
    return result | changes


def test_gemini_uses_structured_schema_and_preprocessed_bytes(tmp_path):
    path = tmp_path / "street.png"
    Image.new("RGB", (24, 12), "gray").save(path)
    client = _Client(json.dumps(_output()))
    provider = GeminiProvider(api_key="local-test-key", client=client)

    result = classify(str(path), provider=provider)

    request = client.interactions.request
    image_part = request["input"][1]
    image = Image.open(BytesIO(base64.b64decode(image_part["data"])))
    assert request["model"] == "gemini-3.8-flash"
    assert request["response_format"]["mime_type"] == "application/json"
    assert request["response_format"]["schema"] == MODEL_SCHEMA
    assert image_part["mime_type"] == "image/jpeg"
    assert image.getexif() == {}
    assert result.outcome == "safe"
    assert result.provider == "gemini"
    result.validate()


def test_invalid_gemini_output_fails_closed(tmp_path):
    path = tmp_path / "street.png"
    Image.new("RGB", (8, 8), "gray").save(path)
    provider = GeminiProvider(api_key="local-test-key", client=_Client(json.dumps(_output(category="cat"))))

    result = classify(str(path), provider=provider)

    assert result.outcome == "unavailable"
    assert result.provider == "gemini"
    result.validate()


def test_gemini_provider_exception_fails_closed(tmp_path):
    path = tmp_path / "street.png"
    Image.new("RGB", (8, 8), "gray").save(path)

    class BrokenInteractions:
        def create(self, **request):
            raise RuntimeError("simulated API failure")

    class BrokenClient:
        interactions = BrokenInteractions()

    result = classify(str(path), provider=GeminiProvider(api_key="local-test-key", client=BrokenClient()))

    assert result.outcome == "unavailable"
    result.validate()


def test_gemini_rejects_unavailable_with_confidence(tmp_path):
    path = tmp_path / "street.png"
    Image.new("RGB", (8, 8), "gray").save(path)
    invalid = _output(outcome="unavailable", category="unknown", confidence=0.2)
    provider = GeminiProvider(api_key="local-test-key", client=_Client(json.dumps(invalid)))

    result = classify(str(path), provider=provider)

    assert result.outcome == "unavailable"
    result.validate()
