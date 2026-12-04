from datetime import datetime, date
from fastapi import HTTPException
from .models import ActivityLog, AppSettings


def rub_to_kop(value) -> int:
    """Рубли (float/str) -> копейки (int)."""
    if value in (None, "", 0):
        return 0
    try:
        return int(round(float(str(value).replace(",", ".").replace(" ", "")) * 100))
    except ValueError:
        raise HTTPException(400, "Некорректное денежное значение: " + str(value))


def fmt_money(kop: int) -> int:
    return round((kop or 0) / 100)


def parse_date(value, field: str = "дата"):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d.%m.%y"):
        try:
            return datetime.strptime(str(value).strip(), fmt).date()
        except ValueError:
            continue
    raise HTTPException(400, "Некорректная " + field + ": " + str(value) + " (ожидается ГГГГ-ММ-ДД или ДД.ММ.ГГГГ)")


def log_activity(db, entity_type: str, entity_id, action: str, description: str, user_name=None):
    db.add(ActivityLog(entity_type=entity_type, entity_id=entity_id, action=action,
                       description=description, user_name=user_name,
                       created_at=datetime.utcnow()))


def get_settings(db) -> AppSettings:
    s = db.query(AppSettings).filter(AppSettings.id == 1).first()
    if not s:
        s = AppSettings(id=1)
        db.add(s)
        db.commit()
        db.refresh(s)
    return s


def require(payload: dict, field: str, label: str):
    v = payload.get(field)
    if v is None or str(v).strip() == "":
        raise HTTPException(400, "Обязательное поле не заполнено: " + label)
    return v
