from __future__ import annotations

from datetime import UTC, datetime, timedelta
from functools import lru_cache
from urllib.parse import quote

import boto3
from botocore.client import BaseClient

from swafy_api.config import Settings, get_settings


class PhotoStorage:
    def __init__(
        self,
        settings: Settings,
        *,
        client: BaseClient | None = None,
        signing_client: BaseClient | None = None,
    ) -> None:
        self.settings = settings
        credentials = {
            "aws_access_key_id": settings.s3_access_key.get_secret_value(),
            "aws_secret_access_key": settings.s3_secret_key.get_secret_value(),
            "region_name": "us-east-1",
        }
        self.client = client or boto3.client("s3", endpoint_url=settings.s3_endpoint, **credentials)
        self.signing_client = signing_client or boto3.client(
            "s3", endpoint_url=settings.s3_public_endpoint, **credentials
        )

    def presign_upload(
        self, *, key: str, content_type: str, size_bytes: int
    ) -> tuple[str, datetime]:
        expires_at = datetime.now(UTC) + timedelta(seconds=self.settings.s3_upload_expires_seconds)
        url = self.signing_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.settings.s3_bucket_quarantine,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": size_bytes,
            },
            ExpiresIn=self.settings.s3_upload_expires_seconds,
            HttpMethod="PUT",
        )
        return url, expires_at

    def head_quarantine_object(self, key: str) -> dict:
        return self.client.head_object(Bucket=self.settings.s3_bucket_quarantine, Key=key)

    def promote_to_public(self, *, quarantine_key: str, public_key: str) -> None:
        self.client.copy_object(
            Bucket=self.settings.s3_bucket_public,
            Key=public_key,
            CopySource={"Bucket": self.settings.s3_bucket_quarantine, "Key": quarantine_key},
        )

    def public_url(self, key: str) -> str:
        encoded_key = quote(key, safe="/")
        return (
            f"{self.settings.s3_public_endpoint.rstrip('/')}/"
            f"{self.settings.s3_bucket_public}/{encoded_key}"
        )


@lru_cache(maxsize=1)
def get_photo_storage() -> PhotoStorage:
    return PhotoStorage(get_settings())
