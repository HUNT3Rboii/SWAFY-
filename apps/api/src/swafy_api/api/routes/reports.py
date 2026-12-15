from __future__ import annotations

import math
import re
from datetime import UTC, datetime
from uuid import UUID, uuid4

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from geoalchemy2 import WKTElement
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from swafy_api.api.dependencies import (
    get_current_user,
    get_db,
    get_optional_current_user,
)
from swafy_api.config import get_settings
from swafy_api.models import (
    Confirmation,
    LabelSource,
    PhotoState,
    Report,
    ReportCategory,
    ReportStatus,
    User,
    UserRole,
)
from swafy_api.schemas.report import (
    ChangeCategoryRequest,
    CreateReportRequest,
    CreateReportResponse,
    PresignedUpload,
    ReportDetail,
    ReportOut,
    ReportPage,
    StatusHistoryOut,
)
from swafy_api.services.storage import PhotoStorage, get_photo_storage

router = APIRouter(tags=["Reports"])
MAX_PHOTO_BYTES = 10 * 1024 * 1024
ALLOWED_PHOTO_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


def _error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )


def _parse_bbox(value: str | None) -> tuple[float, float, float, float] | None:
    if value is None:
        return None
    if not re.fullmatch(
        r"-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?",
        value,
    ):
        raise _error(400, "BAD_REQUEST", "bbox must contain four decimal coordinates")
    try:
        parts = tuple(float(part) for part in value.split(","))
    except ValueError:
        raise _error(400, "BAD_REQUEST", "bbox must contain four numbers") from None
    if len(parts) != 4 or not all(math.isfinite(part) for part in parts):
        raise _error(400, "BAD_REQUEST", "bbox must contain four finite numbers")
    west, south, east, north = parts
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise _error(400, "BAD_REQUEST", "bbox coordinates are outside valid bounds")
    return west, south, east, north


def _filters(
    *,
    category: ReportCategory | None,
    report_status: ReportStatus | None,
    bbox: tuple[float, float, float, float] | None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list:
    filters = [Report.photo_state == PhotoState.APPROVED]
    if category is not None:
        filters.append(Report.category == category)
    if report_status is not None:
        filters.append(Report.status == report_status)
    if bbox is not None:
        west, south, east, north = bbox
        envelope = func.ST_MakeEnvelope(west, south, east, north, 4326)
        filters.append(func.ST_Intersects(Report.location, envelope))
    if start_date is not None:
        filters.append(Report.created_at >= start_date)
    if end_date is not None:
        filters.append(Report.created_at <= end_date)
    return filters


def _to_report_out(
    report: Report,
    latitude: float,
    longitude: float,
    storage: PhotoStorage,
) -> ReportOut:
    photo_url = (
        storage.public_url(report.public_photo_key)
        if report.photo_state == PhotoState.APPROVED and report.public_photo_key
        else None
    )
    return ReportOut(
        id=report.id,
        description=report.description,
        category=report.category,
        suggested_category=report.suggested_category,
        status=report.status,
        photo_state=report.photo_state,
        label_source=report.label_source,
        ai_confidence=report.ai_confidence,
        ai_reason=report.ai_reason,
        ai_provider=report.ai_provider,
        latitude=latitude,
        longitude=longitude,
        photo_url=photo_url,
        created_at=report.created_at,
        updated_at=report.updated_at,
    )


def _detail(
    db: Session,
    report: Report,
    storage: PhotoStorage,
) -> ReportDetail:
    latitude, longitude = db.execute(
        select(func.ST_Y(Report.location), func.ST_X(Report.location)).where(Report.id == report.id)
    ).one()
    base = _to_report_out(report, latitude, longitude, storage)
    return ReportDetail(
        **base.model_dump(),
        status_history=[
            StatusHistoryOut(
                from_status=entry.from_status,
                to_status=entry.to_status,
                changed_at=entry.changed_at,
                note=entry.note,
            )
            for entry in report.status_history
        ],
    )


def _report_for_owner(
    db: Session,
    report_id: UUID,
    current_user: User,
) -> Report:
    report = db.scalar(select(Report).where(Report.id == report_id).with_for_update())
    if report is None or report.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


@router.post(
    "/reports",
    response_model=CreateReportResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_report(
    payload: CreateReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> CreateReportResponse:
    photo = payload.photo
    if photo.size_bytes > MAX_PHOTO_BYTES:
        raise _error(413, "PAYLOAD_TOO_LARGE", "Photos may not exceed 10 MB")
    if photo.content_type not in ALLOWED_PHOTO_TYPES:
        raise HTTPException(status_code=422, detail="Unsupported photo content type")

    report = Report(
        owner_id=current_user.id,
        description=payload.description,
        category=payload.category,
        status=ReportStatus.SUBMITTED,
        photo_state=PhotoState.PENDING_CHECK,
        label_source=LabelSource.MANUAL,
        location=WKTElement(f"POINT({payload.longitude} {payload.latitude})", srid=4326),
        photo_content_type=photo.content_type,
        photo_size_bytes=photo.size_bytes,
    )
    db.add(report)
    db.flush()

    key = f"reports/{report.id}/{uuid4().hex}.{ALLOWED_PHOTO_TYPES[photo.content_type]}"
    report.quarantine_photo_key = key
    url, expires_at = storage.presign_upload(
        key=key,
        content_type=photo.content_type,
        size_bytes=photo.size_bytes,
    )
    db.commit()
    db.refresh(report)

    report_out = _to_report_out(report, payload.latitude, payload.longitude, storage)
    return CreateReportResponse(
        report=report_out,
        upload=PresignedUpload(
            method="PUT",
            url=url,
            headers={
                "Content-Type": photo.content_type,
                "Content-Length": str(photo.size_bytes),
            },
            expires_at=expires_at,
        ),
    )


@router.get("/reports", response_model=ReportPage, operation_id="listPublicReports")
def list_public_reports(
    category: ReportCategory | None = None,
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    bbox: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportPage:
    if start_date and start_date.tzinfo is None or end_date and end_date.tzinfo is None:
        raise _error(400, "BAD_REQUEST", "Date filters must include a timezone")
    if start_date and end_date and start_date > end_date:
        raise _error(400, "BAD_REQUEST", "start_date must be no later than end_date")
    filters = _filters(
        category=category,
        report_status=status_filter,
        bbox=_parse_bbox(bbox),
        start_date=start_date,
        end_date=end_date,
    )
    total = db.scalar(select(func.count(Report.id)).where(*filters)) or 0
    rows = db.execute(
        select(
            Report,
            func.ST_Y(Report.location).label("latitude"),
            func.ST_X(Report.location).label("longitude"),
        )
        .where(*filters)
        .order_by(Report.created_at.desc(), Report.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return ReportPage(
        items=[_to_report_out(row[0], row.latitude, row.longitude, storage) for row in rows],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.get("/reports/mine", response_model=ReportPage, operation_id="listMyReports")
def list_my_reports(
    category: ReportCategory | None = None,
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportPage:
    filters = [Report.owner_id == current_user.id]
    if category is not None:
        filters.append(Report.category == category)
    if status_filter is not None:
        filters.append(Report.status == status_filter)
    total = db.scalar(select(func.count(Report.id)).where(*filters)) or 0
    rows = db.execute(
        select(
            Report,
            func.ST_Y(Report.location).label("latitude"),
            func.ST_X(Report.location).label("longitude"),
        )
        .where(*filters)
        .order_by(Report.created_at.desc(), Report.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return ReportPage(
        items=[_to_report_out(row[0], row.latitude, row.longitude, storage) for row in rows],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.get("/map/reports", operation_id="getMapReports")
def get_map_reports(
    bbox: str,
    category: ReportCategory | None = None,
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> Response:
    filters = _filters(
        category=category,
        report_status=status_filter,
        bbox=_parse_bbox(bbox),
    )
    rows = db.execute(
        select(
            Report.id,
            Report.category,
            Report.status,
            Report.created_at,
            func.ST_X(Report.location).label("longitude"),
            func.ST_Y(Report.location).label("latitude"),
            func.count(Confirmation.id).label("confirmations_count"),
        )
        .outerjoin(Confirmation, Confirmation.report_id == Report.id)
        .where(*filters)
        .group_by(Report.id)
        .order_by(Report.created_at.desc(), Report.id)
    ).all()
    collection = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": str(row.id),
                "geometry": {
                    "type": "Point",
                    "coordinates": [row.longitude, row.latitude],
                },
                "properties": {
                    "id": str(row.id),
                    "category": row.category.value,
                    "status": row.status.value,
                    "created_at": row.created_at.isoformat(),
                    "confirmations_count": row.confirmations_count,
                },
            }
            for row in rows
        ],
    }
    return JSONResponse(content=collection, media_type="application/geo+json")


@router.get(
    "/reports/{report_id}",
    response_model=ReportDetail,
    operation_id="getReport",
)
def get_report(
    report_id: UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportDetail:
    report = db.scalar(
        select(Report).options(selectinload(Report.status_history)).where(Report.id == report_id)
    )
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    may_view_private = current_user is not None and (
        report.owner_id == current_user.id or current_user.role == UserRole.MUNICIPAL_ADMIN
    )
    if report.photo_state != PhotoState.APPROVED and not may_view_private:
        raise HTTPException(status_code=404, detail="Report not found")
    return _detail(db, report, storage)


@router.post(
    "/reports/{report_id}/photo/complete",
    response_model=ReportOut,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="completeReportPhotoUpload",
)
def complete_photo_upload(
    report_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportOut:
    report = _report_for_owner(db, report_id, current_user)
    if report.photo_upload_completed_at is not None:
        return _to_report_out(
            report,
            db.scalar(select(func.ST_Y(Report.location)).where(Report.id == report.id)),
            db.scalar(select(func.ST_X(Report.location)).where(Report.id == report.id)),
            storage,
        )
    if report.quarantine_photo_key is None:
        raise _error(409, "UPLOAD_NOT_AVAILABLE", "No quarantine upload is expected")

    try:
        uploaded = storage.head_quarantine_object(report.quarantine_photo_key)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code")
        if code in {"404", "NoSuchKey", "NotFound"}:
            raise _error(
                409, "UPLOAD_NOT_FOUND", "The quarantine photo has not been uploaded"
            ) from None
        raise
    if uploaded.get("ContentLength") != report.photo_size_bytes:
        raise _error(409, "UPLOAD_SIZE_MISMATCH", "Uploaded photo size does not match the request")
    if uploaded.get("ContentType") != report.photo_content_type:
        raise _error(
            409, "UPLOAD_CONTENT_TYPE_MISMATCH", "Uploaded photo type does not match the request"
        )

    report.photo_upload_completed_at = datetime.now(UTC)
    settings = get_settings()
    if settings.auto_approve_photos:
        report.public_photo_key = report.quarantine_photo_key
        storage.promote_to_public(
            quarantine_key=report.quarantine_photo_key,
            public_key=report.public_photo_key,
        )
        report.photo_state = PhotoState.APPROVED
    db.commit()
    db.refresh(report)
    latitude, longitude = db.execute(
        select(func.ST_Y(Report.location), func.ST_X(Report.location)).where(Report.id == report.id)
    ).one()
    return _to_report_out(report, latitude, longitude, storage)


@router.post(
    "/reports/{report_id}/category/confirm",
    response_model=ReportDetail,
    operation_id="confirmReportCategory",
)
def confirm_report_category(
    report_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportDetail:
    report = _report_for_owner(db, report_id, current_user)
    if report.photo_state != PhotoState.APPROVED or report.suggested_category is None:
        raise _error(
            409,
            "CATEGORY_SUGGESTION_NOT_AVAILABLE",
            "There is no approved AI category suggestion to confirm.",
        )
    report.category = report.suggested_category
    report.label_source = LabelSource.AI
    db.commit()
    db.refresh(report)
    report = db.scalar(
        select(Report).options(selectinload(Report.status_history)).where(Report.id == report_id)
    )
    return _detail(db, report, storage)


@router.patch(
    "/reports/{report_id}/category",
    response_model=ReportDetail,
    operation_id="changeReportCategory",
)
def change_report_category(
    report_id: UUID,
    payload: ChangeCategoryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: PhotoStorage = Depends(get_photo_storage),
) -> ReportDetail:
    report = _report_for_owner(db, report_id, current_user)
    if report.photo_state != PhotoState.APPROVED:
        raise _error(409, "PHOTO_NOT_APPROVED", "Category changes require an approved photo")
    report.category = payload.category
    if report.suggested_category is None:
        report.label_source = LabelSource.MANUAL
    elif payload.category == report.suggested_category:
        report.label_source = LabelSource.AI
    else:
        report.label_source = LabelSource.AI_CORRECTED
    db.commit()
    db.refresh(report)
    report = db.scalar(
        select(Report).options(selectinload(Report.status_history)).where(Report.id == report_id)
    )
    return _detail(db, report, storage)
