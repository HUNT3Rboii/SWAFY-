from __future__ import annotations

import argparse
import math
import os
import random
from uuid import NAMESPACE_URL, uuid5

from geoalchemy2 import WKTElement
from sqlalchemy import select

from swafy_api.config import get_settings
from swafy_api.core.security import hash_password
from swafy_api.db import get_session_factory
from swafy_api.models import (
    LabelSource,
    PhotoState,
    Report,
    ReportCategory,
    ReportStatus,
    User,
    UserRole,
)

CATEGORIES = list(ReportCategory)
DESCRIPTIONS = (
    "Pothole on a busy road.",
    "Waste collection needed near the market.",
    "Graffiti on the public wall.",
    "Street light is not working.",
    "Road damage reported by a resident.",
)


def seed_reports(
    *,
    latitude: float,
    longitude: float,
    count: int,
    password: str,
) -> int:
    if get_settings().environment != "development":
        raise RuntimeError("Demo seeding is available only in the development environment")
    if not 1 <= count <= 5000:
        raise ValueError("count must be between 1 and 5000")
    if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
        raise ValueError("center coordinates must be valid latitude/longitude values")

    session = get_session_factory()()
    try:
        demo_citizen = _get_or_create_user(
            session,
            email="demo-citizen@example.test",
            name="Demo Citizen",
            role=UserRole.CITIZEN,
            password=password,
        )
        _get_or_create_user(
            session,
            email="demo-admin@example.test",
            name="Demo Municipal Admin",
            role=UserRole.MUNICIPAL_ADMIN,
            password=password,
        )
        generator = random.Random(f"{latitude:.6f},{longitude:.6f},{count}")
        longitude_scale = max(math.cos(math.radians(latitude)), 0.2)
        inserted = 0
        for index in range(count):
            report_id = uuid5(
                NAMESPACE_URL,
                f"swafy-demo-report:{demo_citizen.id}:{latitude:.6f}:{longitude:.6f}:{index}",
            )
            if session.get(Report, report_id) is not None:
                continue
            point_latitude = max(-90, min(90, latitude + generator.uniform(-0.02, 0.02)))
            point_longitude = max(
                -180,
                min(180, longitude + generator.uniform(-0.02, 0.02) / longitude_scale),
            )
            session.add(
                Report(
                    id=report_id,
                    owner_id=demo_citizen.id,
                    description=DESCRIPTIONS[index % len(DESCRIPTIONS)],
                    category=CATEGORIES[index % len(CATEGORIES)],
                    status=ReportStatus.SUBMITTED,
                    photo_state=PhotoState.APPROVED,
                    label_source=LabelSource.MANUAL,
                    location=WKTElement(f"POINT({point_longitude} {point_latitude})", srid=4326),
                )
            )
            inserted += 1
        session.commit()
        return inserted
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _get_or_create_user(
    session,
    *,
    email: str,
    name: str,
    role: UserRole,
    password: str,
) -> User:
    user = session.scalar(select(User).where(User.email == email))
    if user is not None:
        return user
    user = User(
        email=email,
        display_name=name,
        role=role,
        password_hash=hash_password(password),
    )
    session.add(user)
    session.flush()
    return user


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed demo accounts and approved map reports.")
    parser.add_argument("--latitude", type=float, default=36.8065)
    parser.add_argument("--longitude", type=float, default=10.1815)
    parser.add_argument("--count", type=int, default=25)
    parser.add_argument(
        "--password",
        default=os.getenv("DEMO_PASSWORD", "demo-password-change-me"),
        help="Password assigned to both demo users (or set DEMO_PASSWORD).",
    )
    args = parser.parse_args()
    inserted = seed_reports(
        latitude=args.latitude,
        longitude=args.longitude,
        count=args.count,
        password=args.password,
    )
    print(
        f"Created {inserted} reports around ({args.latitude}, {args.longitude}); "
        "demo users: demo-citizen@example.test and demo-admin@example.test."
    )


if __name__ == "__main__":
    main()
