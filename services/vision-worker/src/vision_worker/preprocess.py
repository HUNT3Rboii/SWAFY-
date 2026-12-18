"""Validate and sanitize an uploaded image before it leaves this worker."""

from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_IMAGE_DIMENSION = 1600
JPEG_QUALITY = 85
ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})


class InvalidImageError(ValueError):
    """The upload is not an allowed, bounded image."""


@dataclass(frozen=True)
class PreprocessedImage:
    """Metadata-free JPEG bytes ready for a vision provider."""

    data: bytes
    mime_type: str
    width: int
    height: int


def preprocess(image_path: str | Path) -> PreprocessedImage:
    """Reject invalid/oversized files, strip all metadata, resize, and compress.

    Re-encoding a fresh RGB canvas intentionally drops EXIF, GPS, comments,
    and other source metadata. The filename extension is never trusted.
    """
    path = Path(image_path)
    try:
        # Read at most one byte past the cap so a huge upload cannot exhaust RAM.
        with path.open("rb") as source_file:
            raw = source_file.read(MAX_UPLOAD_BYTES + 1)
    except OSError as exc:
        raise InvalidImageError("image file cannot be read") from exc

    if not raw:
        raise InvalidImageError("image file is empty")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise InvalidImageError(f"image exceeds {MAX_UPLOAD_BYTES} byte upload limit")

    try:
        with Image.open(BytesIO(raw)) as source:
            if source.format not in ALLOWED_FORMATS:
                raise InvalidImageError("only JPEG, PNG, and WebP images are accepted")
            if getattr(source, "n_frames", 1) != 1:
                raise InvalidImageError("animated images are not accepted")
            width, height = source.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise InvalidImageError(f"image exceeds {MAX_IMAGE_PIXELS} pixel limit")
            source.load()
            oriented = ImageOps.exif_transpose(source)
            oriented.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.Resampling.LANCZOS)
            # Flatten transparency onto white so the JPEG represents the full input.
            rgba = oriented.convert("RGBA")
            clean = Image.new("RGB", rgba.size, (255, 255, 255))
            clean.paste(rgba, mask=rgba.getchannel("A"))
    except InvalidImageError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise InvalidImageError("file is not a valid, decodable image") from exc

    output = BytesIO()
    clean.save(output, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    return PreprocessedImage(
        data=output.getvalue(),
        mime_type="image/jpeg",
        width=clean.width,
        height=clean.height,
    )
