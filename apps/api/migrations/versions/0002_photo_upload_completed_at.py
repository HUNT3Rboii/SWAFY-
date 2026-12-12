"""Track completed quarantine uploads before workers claim photo checks.

Revision ID: 0002_photo_upload_completed_at
Revises: 0001_initial_be2_schema
"""

import sqlalchemy as sa
from alembic import op

revision = "0002_photo_upload_completed_at"
down_revision = "0001_initial_be2_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "reports",
        sa.Column("photo_upload_completed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("reports", "photo_upload_completed_at")
