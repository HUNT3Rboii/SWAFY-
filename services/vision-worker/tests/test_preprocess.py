"""Image uploads are bounded and stripped of metadata before provider use."""

from __future__ import annotations

from io import BytesIO

import pytest
from PIL import Image

import vision_worker.preprocess as preprocess_module
from vision_worker.preprocess import InvalidImageError, preprocess


def test_strips_gps_exif_and_reencodes_jpeg(tmp_path):
    source = tmp_path / "with-gps.png"
    exif = Image.Exif()
    exif[34853] = {1: "N", 2: (1, 2, 3), 3: "E", 4: (4, 5, 6)}
    Image.new("RGB", (32, 24), "red").save(source, exif=exif)

    original = Image.open(source)
    assert 34853 in original.getexif()
    result = preprocess(source)
    clean = Image.open(BytesIO(result.data))

    assert result.mime_type == "image/jpeg"
    assert clean.format == "JPEG"
    assert clean.getexif() == {}


def test_ignores_extension_and_rejects_non_image(tmp_path):
    renamed_text = tmp_path / "not-really.jpg"
    renamed_text.write_text("not an image", encoding="utf-8")

    with pytest.raises(InvalidImageError):
        preprocess(renamed_text)


def test_rejects_upload_over_byte_limit(tmp_path, monkeypatch):
    path = tmp_path / "large.png"
    path.write_bytes(b"x" * 8)
    monkeypatch.setattr(preprocess_module, "MAX_UPLOAD_BYTES", 7)

    with pytest.raises(InvalidImageError, match="byte upload limit"):
        preprocess(path)


def test_rejects_images_over_pixel_limit(tmp_path, monkeypatch):
    path = tmp_path / "pixels.png"
    Image.new("RGB", (4, 4)).save(path)
    monkeypatch.setattr(preprocess_module, "MAX_IMAGE_PIXELS", 15)

    with pytest.raises(InvalidImageError, match="pixel limit"):
        preprocess(path)


def test_resizes_large_image(tmp_path, monkeypatch):
    path = tmp_path / "large.png"
    Image.new("RGB", (240, 120), "blue").save(path)
    monkeypatch.setattr(preprocess_module, "MAX_IMAGE_DIMENSION", 100)

    result = preprocess(path)

    assert (result.width, result.height) == (100, 50)
