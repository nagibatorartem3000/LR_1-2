from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import (ManagementCompany, MeetingType, AppSettings, ActivityLog, User,
                      House, Meeting, Payment, TaskReward, Task)
from ..utils import log_activity, get_settings

router = APIRouter(prefix="/api", tags=["core"])


# ---------- Управляющие компании (заказчики) ----------
@router.get("/companies")
def list_companies(q: str = "", db: Session = Depends(get_db)):
    query = db.query(ManagementCompany)
    if q:
        query = query.filter(ManagementCompany.name.ilike("%" + q + "%"))
    items = []
    for c in query.order_by(ManagementCompany.name).all():
        meetings = db.query(Meeting).filter(Meeting.company_id == c.id).all()
        accrued = sum(m.cost_kopecks for m in meetings)
        received = sum(p.amount_kopecks for m in meetings for p in m.payments)
        items.append({"id": c.id, "name": c.name, "contact_person": c.contact_person,
                      "phone": c.phone, "email": c.email, "comment": c.comment,
                      "houses_count": db.query(House).filter(House.company_id == c.id).count(),
                      "meetings_count": len(meetings),
                      "accrued": accrued / 100, "received": received / 100,
                      "debt": (accrued - received) / 100})
    return {"items": items}


@router.get("/companies/{company_id}")
def company_detail(company_id: int, db: Session = Depends(get_db)):
    c = db.query(ManagementCompany).get(company_id)
    if not c:
        raise HTTPException(404, "УК не найдена")
    meetings = (db.query(Meeting).filter(Meeting.company_id == c.id)
                .order_by(Meeting.meeting_date.asc()).all())
    accrued = sum(m.cost_kopecks for m in meetings)
    received = sum(p.amount_kopecks for m in meetings for p in m.payments)
    return {
        "company": {"id": c.id, "name": c.name, "contact_person": c.contact_person,
                    "phone": c.phone, "email": c.email, "comment": c.comment},
        "finance": {"accrued": accrued / 100, "received": received / 100,
                    "debt": (accrued - received) / 100},
        "meetings": [{"id": m.id, "date": m.meeting_date.isoformat() if m.meeting_date else None,
                      "gzhi_date": m.gzhi_date.isoformat() if m.gzhi_date else None,
                      "house": m.house.address if m.house else "", "status": m.status,
                      "result": m.result, "cost": m.cost_kopecks / 100,
                      "received": sum(p.amount_kopecks for p in m.payments) / 100,
                      "debt": (m.cost_kopecks - sum(p.amount_kopecks for p in m.payments)) / 100}
                     for m in meetings],
        "unpaid": [{"id": m.id, "date": m.meeting_date.isoformat() if m.meeting_date else None,
                    "house": m.house.address if m.house else "",
                    "cost": m.cost_kopecks / 100,
                    "debt": (m.cost_kopecks - sum(p.amount_kopecks for p in m.payments)) / 100}
                   for m in meetings
                   if m.cost_kopecks - sum(p.amount_kopecks for p in m.payments) > 0],
    }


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


# ---------- Полная очистка базы (тестовые данные) ----------
@router.post("/admin/reset")
def admin_reset(payload: dict = Body(default={}), db: Session = Depends(get_db)):
    """Удаляет ВСЕ данные (дома, заказчики, собрания, платежи, задачи, сотрудники, реестры,
    события, журнал). Настройки, типы собраний и пользователи остаются.
    Перед очисткой автоматически создаётся страховочная резервная копия."""
    from ..models import Base
    from ..services.backup import create_backup
    try:
        backup_name = create_backup(db, label="before-reset")
    except Exception:
        backup_name = None
    deleted = {}
    for table in reversed(Base.metadata.sorted_tables):
        if table.name in ("app_settings", "users", "meeting_types"):
            continue
        res = db.execute(table.delete())
        deleted[table.name] = res.rowcount or 0
    log_activity(db, "settings", 1, "reset",
                 "Полная очистка базы данных" + (" (страховочная копия: " + str(backup_name) + ")" if backup_name else ""))
    db.commit()
    return {"ok": True, "deleted": deleted, "backup": backup_name}


# ---------- Типы собраний (с типовой стоимостью) ----------
@router.get("/meeting-types")
def list_types(db: Session = Depends(get_db)):
    return {"items": [{"id": t.id, "name": t.name,
                       "default_price": t.default_price_kopecks / 100}
                      for t in db.query(MeetingType).order_by(MeetingType.name).all()]}


@router.post("/meeting-types")
def create_type(payload: dict = Body(...), db: Session = Depends(get_db)):
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "Обязательное поле не заполнено: Название типа")
    if db.query(MeetingType).filter(MeetingType.name == name).first():
        raise HTTPException(400, "Такой тип уже существует")
    from ..utils import rub_to_kop
    t = MeetingType(name=name, default_price_kopecks=rub_to_kop(payload.get("default_price")))
    db.add(t)
    db.commit()
    return {"id": t.id, "name": t.name}


@router.put("/meeting-types/{type_id}")
def update_type(type_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    t = db.query(MeetingType).get(type_id)
    if not t:
        raise HTTPException(404, "Тип не найден")
    if "name" in payload and payload["name"]:
        t.name = payload["name"]
    if "default_price" in payload:
        from ..utils import rub_to_kop
        t.default_price_kopecks = rub_to_kop(payload.get("default_price"))
    db.commit()
    return {"ok": True}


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


# ---------- Пользователи ----------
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
