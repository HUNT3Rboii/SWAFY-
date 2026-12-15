from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from swafy_api.models.enums import LabelSource, PhotoState, ReportCategory, ReportStatus


class PhotoUploadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    filename: str = Field(min_length=1, max_length=255)
    content_type: Literal["image/jpeg", "image/png", "image/webp"]
    size_bytes: int = Field(ge=1)


class CreateReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str | None = Field(default=None, max_length=2000)
    category: ReportCategory
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    photo: PhotoUploadRequest


class ChangeCategoryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ReportCategory


class PresignedUpload(BaseModel):
    method: Literal["PUT"] = "PUT"
    url: str
    headers: dict[str, str]
    expires_at: datetime


class ReportOut(BaseModel):
    id: UUID
    description: str | None
    category: ReportCategory
    suggested_category: ReportCategory | None
    status: ReportStatus
    photo_state: PhotoState
    label_source: LabelSource
    ai_confidence: float | None
    ai_reason: str | None
    ai_provider: str | None
    latitude: float
    longitude: float
    photo_url: str | None
    created_at: datetime
    updated_at: datetime


class CreateReportResponse(BaseModel):
    report: ReportOut
    upload: PresignedUpload


class ReportPage(BaseModel):
    items: list[ReportOut]
    page: int
    page_size: int
    total: int


class StatusHistoryOut(BaseModel):
    from_status: ReportStatus | None
    to_status: ReportStatus
    changed_at: datetime
    note: str | None


class ReportDetail(ReportOut):
    status_history: list[StatusHistoryOut] = Field(default_factory=list)
