# Alembic migrations

The BE-2 baseline is `versions/0001_initial_be2_schema.py`. It enables PostGIS,
creates the enum types and application tables, and adds the GiST index for report
locations. The SQLAlchemy models in `src/swafy_api/models/` are the schema source
of truth; keep future revisions aligned with them and the shared contract enums.

Run from `apps/api` with `DATABASE_URL` set to a PostgreSQL database with PostGIS:

```powershell
alembic upgrade head
alembic current
alembic check
```

Do not use `Base.metadata.create_all()` outside isolated tests. For a disposable
database, `alembic downgrade base` removes the BE-2 tables and enum types. The
PostGIS extension is intentionally left installed because it may be shared by
other database objects.
