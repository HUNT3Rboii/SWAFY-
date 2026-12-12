from __future__ import annotations

from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from swafy_api.api.routes import reports as report_routes
from swafy_api.main import app
from swafy_api.models import PhotoState, Report, ReportCategory
from swafy_api.scripts import seed_reports as seed_script
from swafy_api.services.storage import get_photo_storage


class FakePhotoStorage:
    def __init__(self) -> None:
        self.uploaded: dict | None = None
        self.promoted: list[tuple[str, str]] = []

    def presign_upload(self, *, key: str, content_type: str, size_bytes: int):
        self.key = key
        self.expected_content_type = content_type
        self.expected_size = size_bytes
        from datetime import UTC, datetime, timedelta

        return "https://storage.example.test/upload", datetime.now(UTC) + timedelta(minutes=15)

    def head_quarantine_object(self, key: str) -> dict:
        assert key == self.key
        if self.uploaded is None:
            from botocore.exceptions import ClientError

            raise ClientError(
                {"Error": {"Code": "NoSuchKey"}, "ResponseMetadata": {"HTTPStatusCode": 404}},
                "HeadObject",
            )
        return self.uploaded

    def promote_to_public(self, *, quarantine_key: str, public_key: str) -> None:
        self.promoted.append((quarantine_key, public_key))

    def public_url(self, key: str) -> str:
        return f"https://storage.example.test/public/{key}"


@pytest.fixture
def api_client(client: TestClient):
    storage = FakePhotoStorage()
    app.dependency_overrides[get_photo_storage] = lambda: storage
    yield client, storage
    app.dependency_overrides.pop(get_photo_storage, None)


def register_citizen(client: TestClient, email: str = "citizen@example.com") -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "display_name": "Test Citizen",
            "email": email,
            "password": "test-password-123",
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['tokens']['access_token']}"}


def create_report(client: TestClient, headers: dict) -> dict:
    response = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "description": "A test pothole",
            "category": "pothole",
            "latitude": 36.8,
            "longitude": 10.18,
            "photo": {
                "filename": "photo.jpg",
                "content_type": "image/jpeg",
                "size_bytes": 2048,
            },
        },
    )
    assert response.status_code == 201
    return response.json()


def test_pending_report_is_private_and_map_uses_geojson(api_client, monkeypatch, db_session):
    client, storage = api_client
    headers = register_citizen(client)
    created = create_report(client, headers)
    report_id = created["report"]["id"]

    assert created["report"]["photo_state"] == "pending_check"
    assert created["report"]["label_source"] == "manual"
    assert created["upload"]["method"] == "PUT"
    assert created["upload"]["headers"]["Content-Length"] == "2048"
    assert client.get("/api/v1/reports").json()["items"] == []
    assert (
        client.get("/api/v1/map/reports", params={"bbox": "10.0,36.0,11.0,37.0"}).json()["features"]
        == []
    )
    mine = client.get("/api/v1/reports/mine", headers=headers)
    assert mine.json()["items"][0]["id"] == report_id

    storage.uploaded = {"ContentLength": 2048, "ContentType": "image/jpeg"}
    monkeypatch.setattr(
        report_routes, "get_settings", lambda: SimpleNamespace(auto_approve_photos=True)
    )
    complete = client.post(f"/api/v1/reports/{report_id}/photo/complete", headers=headers)
    assert complete.status_code == 202
    assert complete.json()["photo_state"] == "approved"
    assert storage.promoted == [(storage.key, storage.key)]

    collection = client.get("/api/v1/map/reports", params={"bbox": "10.0,36.0,11.0,37.0"}).json()
    assert len(collection["features"]) == 1
    feature = collection["features"][0]
    assert feature["geometry"]["coordinates"] == [10.18, 36.8]
    assert feature["properties"]["id"] == report_id
    assert client.get("/api/v1/reports").json()["items"][0]["photo_state"] == "approved"


def test_owner_can_accept_and_correct_ai_category(api_client, monkeypatch, db_session):
    client, storage = api_client
    headers = register_citizen(client)
    created = create_report(client, headers)
    report_id = UUID(created["report"]["id"])
    storage.uploaded = {"ContentLength": 2048, "ContentType": "image/jpeg"}
    monkeypatch.setattr(
        report_routes, "get_settings", lambda: SimpleNamespace(auto_approve_photos=True)
    )
    assert (
        client.post(f"/api/v1/reports/{report_id}/photo/complete", headers=headers).status_code
        == 202
    )

    report = db_session.get(Report, report_id)
    report.suggested_category = ReportCategory.TRASH
    report.ai_confidence = 0.9
    db_session.commit()

    accepted = client.post(f"/api/v1/reports/{report_id}/category/confirm", headers=headers)
    assert accepted.status_code == 200
    assert accepted.json()["category"] == "trash"
    assert accepted.json()["label_source"] == "ai"

    corrected = client.patch(
        f"/api/v1/reports/{report_id}/category",
        headers=headers,
        json={"category": "graffiti"},
    )
    assert corrected.status_code == 200
    assert corrected.json()["category"] == "graffiti"
    assert corrected.json()["label_source"] == "ai_corrected"


def test_public_report_list_rejects_invalid_bbox(client: TestClient):
    response = client.get("/api/v1/reports", params={"bbox": "bad"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "BAD_REQUEST"


def test_seed_reports_creates_approved_pins_at_center(db_session, monkeypatch):
    monkeypatch.setattr(
        seed_script, "get_settings", lambda: SimpleNamespace(environment="development")
    )

    def create_session() -> Session:
        return Session(
            bind=db_session.connection(),
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )

    monkeypatch.setattr(seed_script, "get_session_factory", lambda: create_session)
    assert (
        seed_script.seed_reports(
            latitude=36.8,
            longitude=10.18,
            count=3,
            password="test-password-123",
        )
        == 3
    )
    rows = db_session.execute(
        select(
            func.ST_Y(Report.location),
            func.ST_X(Report.location),
            Report.photo_state,
        ).where(Report.description.in_(seed_script.DESCRIPTIONS))
    ).all()
    assert len(rows) == 3
    assert all(row.photo_state == PhotoState.APPROVED for row in rows)
    assert all(abs(row[0] - 36.8) < 0.03 and abs(row[1] - 10.18) < 0.03 for row in rows)
    assert (
        seed_script.seed_reports(
            latitude=36.8,
            longitude=10.18,
            count=3,
            password="test-password-123",
        )
        == 0
    )
