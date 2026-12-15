"""Create the initial BE-2 PostGIS schema.

Revision ID: 0001_initial_be2_schema
Revises:
Create Date: 2026-11-20
"""

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geometry
from sqlalchemy.dialects import postgresql

revision = "0001_initial_be2_schema"
down_revision = None
branch_labels = None
depends_on = None


user_role = postgresql.ENUM("citizen", "municipal_admin", name="user_role", create_type=False)
report_category = postgresql.ENUM(
    "pothole",
    "trash",
    "graffiti",
    "broken_light",
    "other",
    name="report_category",
    create_type=False,
)
report_status = postgresql.ENUM(
    "submitted",
    "verified",
    "in_progress",
    "resolved",
    name="report_status",
    create_type=False,
)
photo_state = postgresql.ENUM(
    "pending_check", "approved", "rejected", name="photo_state", create_type=False
)
label_source = postgresql.ENUM(
    "manual", "ai", "ai_corrected", name="label_source", create_type=False
)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    bind = op.get_bind()
    for enum in (user_role, report_category, report_status, photo_state, label_source):
        enum.create(bind, checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", user_role, server_default="citizen", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", report_category, nullable=False),
        sa.Column("suggested_category", report_category, nullable=True),
        sa.Column("status", report_status, server_default="submitted", nullable=False),
        sa.Column("photo_state", photo_state, server_default="pending_check", nullable=False),
        sa.Column("label_source", label_source, server_default="manual", nullable=False),
        sa.Column("ai_confidence", sa.Float(), nullable=True),
        sa.Column("ai_reason", sa.String(length=2000), nullable=True),
        sa.Column("ai_provider", sa.String(length=100), nullable=True),
        sa.Column(
            "location",
            Geometry(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=False,
        ),
        sa.Column("quarantine_photo_key", sa.String(length=512), nullable=True),
        sa.Column("public_photo_key", sa.String(length=512), nullable=True),
        sa.Column("thumbnail_photo_key", sa.String(length=512), nullable=True),
        sa.Column("photo_content_type", sa.String(length=100), nullable=True),
        sa.Column("photo_size_bytes", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1)",
            name="ck_reports_ai_confidence_range",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_reports_location_gist", "reports", ["location"], postgresql_using="gist")
    op.create_index("ix_reports_owner_created", "reports", ["owner_id", "created_at"])
    op.create_index("ix_reports_photo_state_status", "reports", ["photo_state", "status"])

    op.create_table(
        "status_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("from_status", report_status, nullable=True),
        sa.Column("to_status", report_status, nullable=False),
        sa.Column("changed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "changed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("note", sa.String(length=1000), nullable=True),
        sa.ForeignKeyConstraint(["changed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_status_history_report_changed", "status_history", ["report_id", "changed_at"]
    )

    op.create_table(
        "confirmations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("report_id", "user_id", name="uq_confirmations_report_user"),
    )
    op.create_index("ix_confirmations_user_created", "confirmations", ["user_id", "created_at"])

    op.create_table(
        "refresh_tokens",
        sa.Column("jti", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("jti"),
    )
    op.create_index("ix_refresh_tokens_user_expires", "refresh_tokens", ["user_id", "expires_at"])


def downgrade() -> None:
    op.drop_index("ix_refresh_tokens_user_expires", table_name="refresh_tokens")
    op.drop_table("refresh_tokens")
    op.drop_index("ix_confirmations_user_created", table_name="confirmations")
    op.drop_table("confirmations")
    op.drop_index("ix_status_history_report_changed", table_name="status_history")
    op.drop_table("status_history")
    op.drop_index("ix_reports_photo_state_status", table_name="reports")
    op.drop_index("ix_reports_owner_created", table_name="reports")
    op.drop_index("ix_reports_location_gist", table_name="reports")
    op.drop_table("reports")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")

    bind = op.get_bind()
    for enum in (label_source, photo_state, report_status, report_category, user_role):
        enum.drop(bind, checkfirst=True)
