"""Общие вспомогательные функции: журнал действий, настройки, деньги."""
from datetime import datetime

from sqlalchemy.orm import Session

from .models import ActivityLog, AppSetting, DEFAULT_SETTINGS


def log_action(db: Session, entity: str, entity_id: int | None, action: str, description: str = ""):
    db.add(ActivityLog(entity=entity, entity_id=entity_id, action=action,
                       description=description, at=datetime.utcnow()))


def get_setting(db: Session, key: str) -> str:
    row = db.get(AppSetting, key)
    return row.value if row else DEFAULT_SETTINGS.get(key, "")


def set_setting(db: Session, key: str, value: str):
    row = db.get(AppSetting, key)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=key, value=value))


def ensure_settings(db: Session):
    for k, v in DEFAULT_SETTINGS.items():
        if db.get(AppSetting, k) is None:
            db.add(AppSetting(key=k, value=v))


def to_kopecks(rubles: float | int | None) -> int:
    """Округлённо переводит рубли в копейки без накопления ошибок."""
    if rubles is None:
        return 0
    return int(round(float(rubles) * 100))


def from_kopecks(k: int | None) -> float:
    return round((k or 0) / 100.0, 2)
