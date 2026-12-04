from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import (ManagementCompany, MeetingType, AppSettings, ActivityLog, User, House, Meeting, Payment)
from ..utils import log_activity, get_settings

router = APIRouter(prefix="/api", tags=["core"])


# ---------- Управляющие компании ----------
@router.get("/companies")
def list_companies(q: str = "", db: Session = Depends(get_db)):
    query = db.query(ManagementCompany)
    if q:
        query = query.filter(ManagementCompany.name.ilike("%" + q + "%"))
    items = []
    for c in query.order_by(ManagementCompany.name).all():
        houses = db.query(House).filter(House.company_id == c.id).count()
        meetings = db.query(Meeting).filter(Meeting.company_id == c.id).count()
        accrued = sum(m.cost_kopecks for m in db.query(Meeting).filter(Meeting.company_id == c.id).all())
        received = sum(p.amount_kopecks for m in db.query(Meeting).filter(Meeting.company_id == c.id).all()
                       for p in m.payments)
        items.append({"id": c.id, "name": c.name, "contact_person": c.contact_person,
                      "phone": c.phone, "email": c.email, "comment": c.comment,
                      "houses_count": houses, "meetings_count": meetings,
                      "accrued": accrued / 100, "received": received / 100,
                      "debt": (accrued - received) / 100})
    return {"items": items}


@router.post("/companies")
def create_company(payload: dict = Body(...), db: Session = Depends(get_db)):
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "Обязательное поле не заполнено: Название УК")
    if db.query(ManagementCompany).filter(ManagementCompany.name == name).first():
        raise HTTPException(400, "Управляющая компания с таким названием уже существует")
    c = ManagementCompany(name=name, contact_person=payload.get("contact_person"),
                          phone=payload.get("phone"), email=payload.get("email"),
                          comment=payload.get("comment"))
    db.add(c)
    db.flush()
    log_activity(db, "company", c.id, "create", "Добавлена управляющая компания: " + name, payload.get("_user"))
    db.commit()
    return {"id": c.id}


@router.put("/companies/{company_id}")
def update_company(company_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    c = db.query(ManagementCompany).get(company_id)
    if not c:
        raise HTTPException(404, "УК не найдена")
    for f in ("name", "contact_person", "phone", "email", "comment"):
        if f in payload:
            setattr(c, f, payload[f])
    log_activity(db, "company", c.id, "update", "Изменена УК: " + c.name, payload.get("_user"))
    db.commit()
    return {"ok": True}


@router.delete("/companies/{company_id}")
def delete_company(company_id: int, db: Session = Depends(get_db)):
    c = db.query(ManagementCompany).get(company_id)
    if not c:
        raise HTTPException(404, "УК не найдена")
    if db.query(House).filter(House.company_id == c.id).count() > 0:
        raise HTTPException(409, "С УК связаны дома. Удаление заблокировано.")
    db.delete(c)
    log_activity(db, "company", company_id, "delete", "Удалена УК: " + c.name)
    db.commit()
    return {"ok": True}


# ---------- Типы собраний ----------
@router.get("/meeting-types")
def list_types(db: Session = Depends(get_db)):
    return {"items": [{"id": t.id, "name": t.name}
                      for t in db.query(MeetingType).order_by(MeetingType.name).all()]}


@router.post("/meeting-types")
def create_type(payload: dict = Body(...), db: Session = Depends(get_db)):
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "Обязательное поле не заполнено: Название типа")
    if db.query(MeetingType).filter(MeetingType.name == name).first():
        raise HTTPException(400, "Такой тип уже существует")
    t = MeetingType(name=name)
    db.add(t)
    db.commit()
    return {"id": t.id, "name": t.name}


@router.delete("/meeting-types/{type_id}")
def delete_type(type_id: int, db: Session = Depends(get_db)):
    t = db.query(MeetingType).get(type_id)
    if not t:
        raise HTTPException(404, "Тип не найден")
    if db.query(Meeting).filter(Meeting.type_id == type_id).count() > 0:
        raise HTTPException(409, "С типом связаны собрания. Удаление заблокировано.")
    db.delete(t)
    db.commit()
    return {"ok": True}


# ---------- Настройки ----------
@router.get("/settings")
def get_app_settings(db: Session = Depends(get_db)):
    s = get_settings(db)
    return {"tax_rate": s.tax_rate, "backup_days": s.backup_days,
            "backup_dir": s.backup_dir, "app_name": s.app_name}


@router.put("/settings")
def update_settings(payload: dict = Body(...), db: Session = Depends(get_db)):
    s = get_settings(db)
    if "tax_rate" in payload:
        try:
            s.tax_rate = float(payload["tax_rate"])
        except ValueError:
            raise HTTPException(400, "Некорректная налоговая ставка")
    if "backup_days" in payload:
        s.backup_days = max(1, int(payload["backup_days"]))
    if "backup_dir" in payload:
        s.backup_dir = payload["backup_dir"] or ""
    if "app_name" in payload and payload["app_name"]:
        s.app_name = payload["app_name"]
    log_activity(db, "settings", 1, "update", "Изменены настройки приложения", payload.get("_user"))
    db.commit()
    return {"ok": True}


# ---------- Журнал действий ----------
@router.get("/logs")
def list_logs(entity_type: str = "", entity_id: int = 0, limit: int = 100,
              db: Session = Depends(get_db)):
    query = db.query(ActivityLog)
    if entity_type:
        query = query.filter(ActivityLog.entity_type == entity_type)
    if entity_id:
        query = query.filter(ActivityLog.entity_id == entity_id)
    rows = query.order_by(ActivityLog.created_at.desc()).limit(min(limit, 500)).all()
    return {"items": [{"id": r.id, "entity": r.entity_type, "entity_id": r.entity_id,
                       "action": r.action, "description": r.description, "user": r.user_name,
                       "created": r.created_at.isoformat()} for r in rows]}


# ---------- Пользователи (отделены от сотрудников) ----------
@router.get("/users")
def list_users(db: Session = Depends(get_db)):
    return {"items": [{"id": u.id, "username": u.username, "full_name": u.full_name,
                       "is_admin": u.is_admin, "active": u.active} for u in db.query(User).all()]}


@router.post("/users")
def create_user(payload: dict = Body(...), db: Session = Depends(get_db)):
    username = str(payload.get("username") or "").strip()
    if not username:
        raise HTTPException(400, "Обязательное поле не заполнено: Логин")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(400, "Пользователь с таким логином уже существует")
    u = User(username=username, full_name=payload.get("full_name"),
             is_admin=payload.get("is_admin", True))
    db.add(u)
    db.commit()
    return {"id": u.id}
