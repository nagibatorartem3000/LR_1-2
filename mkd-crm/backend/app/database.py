"""Подключение к базе данных SQLite и инициализация схемы."""
import os
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # корень проекта
DB_DIR = BASE_DIR / "database"
BACKUP_DIR = BASE_DIR / "backups"
UPLOAD_DIR = BASE_DIR / "uploads"
for d in (DB_DIR, BACKUP_DIR, UPLOAD_DIR):
    d.mkdir(parents=True, exist_ok=True)

DB_PATH = DB_DIR / "mkd.db"
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Простые миграции: добавление отсутствующих колонок при обновлении версии.
_COLUMN_MIGRATIONS: dict[str, list[tuple[str, str]]] = {
    "meetings": [
        ("result_note", "TEXT DEFAULT ''"),
        ("archived", "INTEGER DEFAULT 0"),
    ],
    "houses": [
        ("archived", "INTEGER DEFAULT 0"),
    ],
    "tasks": [
        ("created_by", "TEXT DEFAULT ''"),
    ],
}


def run_migrations() -> None:
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, cols in _COLUMN_MIGRATIONS.items():
            if table not in inspector.get_table_names():
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for col, ddl in cols:
                if col not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))


def init_db() -> None:
    from . import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    run_migrations()
