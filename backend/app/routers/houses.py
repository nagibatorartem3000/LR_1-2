import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from sqlalchemy import or_
from ..database import get_db
from ..models import House, ManagementCompany, Meeting, Task, ActivityLog, ApartmentRegistry
from ..utils import log_activity, require

router = APIRouter(prefix="/api/houses", tags=["houses"])

_SKIP_TOKENS = {"обл", "область", "автономный", "автономная", "край", "респ", "республика",
                "г", "город", "г.", "р-н", "район", "с", "село", "дер", "деревня",
                "п", "пос", "поселок", "посёлок", "снт", "кт"}


def short_address(addr):
    """Короткий адрес: улица (проезд) и номер дома, без индекса, области и города."""
    s = str(addr or "").strip()
    s = re.sub(r"^\d{6}\s*,?\s*", "", s)  # почтовый индекс в начале
    parts = [p.strip() for p in s.split(",") if p.strip()]
    keep = []
    for p in parts:
        toks = re.sub(r"[^0-9a-zа-яё\-\s]", " ", p.lower().replace("ё", "е")).split()
        if toks and (toks[0] in _SKIP_TOKENS or any(t in _SKIP_TOKENS for t in toks[:2])):
            continue
        keep.append(p)
    return ", ".join(keep) if keep else s

def meeting_effective_status(m):
    """Статус собрания с учётом прошедшей даты."""
    st = m.status
    try:
        if m.meeting_date and m.meeting_date < date.today() and m.status in ("scheduled", "preparation"):
            st = "in_work"
    except Exception:
        pass
    return st


def house_dynamic_status(db: Session, h: House):
    """Статус дома по последнему собранию:
    неуспешное -> Неуспешно, успешное -> Успешно,
    есть активное/прошедшее без результата -> В работе, иначе сохранённый статус."""
    if h.status == "archived":
        return "archived"
    m = (db.query(Meeting)
         .filter(Meeting.house_id == h.id, Meeting.status != "canceled")
         .order_by(Meeting.meeting_date.desc(), Meeting.id.desc())
         .first())
    if m is None:
        return h.status
    if m.result == "failure":
        return "failed"
    if m.result == "success":
        return "done"
    return "active"


HOUSE_FIELDS = ["external_id", "address", "area", "apartments", "floors",
                "management_type", "phone", "comment", "status"]

VALID_STATUS = {"potential": "Потенциальный", "active": "В работе",
                "done": "Успешно", "failed": "Неуспешно", "archived": "Архивный"}

MANAGEMENT_TYPES = ["УК", "ТСЖ", "ЖСК", "Непосредственное управление"]


def company_from_payload(db: Session, payload: dict):
    """Находит существующего заказчика по имени; НИКОГДА не создаёт автоматически."""
    name = (payload.get("company_name") or "").strip()
    if name:
        c = db.query(ManagementCompany).filter(ManagementCompany.name == name).first()
        return c.id if c else None
    return payload.get("company_id") or None


def house_dict(h: House):
    return {
        "id": h.id, "external_id": h.external_id, "address": h.address,
        "address_short": short_address(h.address),
        "company_id": h.company_id,
        "company_name": h.company.name if h.company else "",
        "management_type": h.management_type or "",
        "area": h.area, "apartments": h.apartments,
        "floors": h.floors, "phone": h.phone,
        "comment": h.comment, "status": h.status,
        "created_at": h.created_at.isoformat() if h.created_at else None,
    }


@router.get("")
def list_houses(q: str = "", status: str = "", registry: str = "",
                page: int = 1, per_page: int = 20,
                db: Session = Depends(get_db)):
    query = db.query(House)
    if q:
        like = "%" + q + "%"
        query = query.filter(or_(House.address.ilike(like), House.phone.ilike(like)))
    dyn_filter = status in ("done", "failed")
    if status and not dyn_filter:
        query = query.filter(House.status == status)
    if registry == "yes":
        query = query.filter(db.query(ApartmentRegistry.id)
                             .filter(ApartmentRegistry.house_id == House.id).exists())
    elif registry == "no":
        query = query.filter(~db.query(ApartmentRegistry.id)
                             .filter(ApartmentRegistry.house_id == House.id).exists())
    if dyn_filter:
        # done/failed - динамические статусы: фильтруем в Python
        all_h = query.order_by(House.address).all()
        rows = [h for h in all_h if house_dynamic_status(db, h) == status]
        total = len(rows)
        rows = rows[(page - 1) * per_page: page * per_page]
    else:
        total = query.count()
        rows = (query.order_by(House.address).offset((page - 1) * per_page).limit(per_page).all())
    # сколько всего домов с реестром / без реестра (независимо от страницы)
    with_registry = (db.query(House).filter(db.query(ApartmentRegistry.id)
                     .filter(ApartmentRegistry.house_id == House.id).exists()).count())
    items = []
    for h in rows:
        d = house_dict(h)
        d["status"] = house_dynamic_status(db, h)
        d["meetings_count"] = db.query(Meeting).filter(Meeting.house_id == h.id).count()
        d["has_registry"] = db.query(ApartmentRegistry) \
            .filter(ApartmentRegistry.house_id == h.id).count() > 0
        d["registry_count"] = db.query(ApartmentRegistry) \
            .filter(ApartmentRegistry.house_id == h.id).count()
        items.append(d)
    return {"total": total, "page": page, "per_page": per_page,
            "with_registry": with_registry, "without_registry": total_houses(db) - with_registry,
            "items": items}


def total_houses(db: Session):
    return db.query(House).count()


@router.get("/meta/management-types")
def management_types():
    return {"items": MANAGEMENT_TYPES}


@router.post("")
def create_house(payload: dict = Body(...), db: Session = Depends(get_db)):
    address = str(require(payload, "address", "Адрес")).strip()
    dup = db.query(House).filter(House.address == address).first()
    if dup:
        raise HTTPException(400, "Дом с таким адресом уже существует (ID " + str(dup.id) + ")")
    h = House(address=address,
              company_id=company_from_payload(db, payload),
              status=payload.get("status") or "potential")
    for f in HOUSE_FIELDS:
        if f in payload and payload[f] not in (None, ""):
            setattr(h, f, payload[f])
    db.add(h)
    db.flush()
    log_activity(db, "house", h.id, "create", "Добавлен дом: " + address,
                 payload.get("_user"))
    db.commit()
    db.refresh(h)
    return house_dict(h)


@router.get("/{house_id}")
def house_detail(house_id: int, db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    meetings = db.query(Meeting).filter(Meeting.house_id == h.id).order_by(Meeting.meeting_date.desc()).all()
    tasks = db.query(Task).filter(Task.house_id == h.id).order_by(Task.created_at.desc()).all()
    logs = (db.query(ActivityLog).filter(ActivityLog.entity_type == "house",
                                         ActivityLog.entity_id == h.id)
            .order_by(ActivityLog.created_at.desc()).limit(50).all())
    fin_meetings = [m for m in meetings if m.result != "failure"]
    accrued = sum(m.cost_kopecks for m in fin_meetings)
    received = sum(p.amount_kopecks for m in fin_meetings for p in m.payments)
    h_dyn = dict(house_dict(h))
    h_dyn["status"] = house_dynamic_status(db, h)
    return {
        "house": h_dyn,
        "meetings": [{"id": m.id, "title": m.title, "date": m.meeting_date.isoformat(),
                      "status": meeting_effective_status(m), "result": m.result,
                      "cost": m.cost_kopecks / 100} for m in meetings],
        "tasks": [{"id": t.id, "title": t.title, "status": t.status,
                   "priority": t.priority, "due_date": t.due_date.isoformat() if t.due_date else None,
                   "reward": t.reward_kopecks / 100} for t in tasks],
        "finance": {"accrued": accrued / 100, "received": received / 100,
                    "debt": (accrued - received) / 100},
        "logs": [{"id": l.id, "action": l.action, "description": l.description,
                  "user": l.user_name, "created": l.created_at.isoformat()} for l in logs],
    }


@router.put("/{house_id}")
def update_house(house_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    changes = []
    if "address" in payload and payload["address"] and payload["address"] != h.address:
        changes.append("адрес: " + h.address + " -> " + payload["address"])
        h.address = payload["address"]
    if "company_name" in payload:
        new_cid = company_from_payload(db, payload)
        if new_cid != h.company_id:
            changes.append("заказчик (УК) изменён")
            h.company_id = new_cid
    if "management_type" in payload:
        new_mt = payload["management_type"] or None
        if new_mt != h.management_type:
            changes.append("способ управления: " + str(h.management_type) + " -> " + str(new_mt))
            h.management_type = new_mt
    for f in HOUSE_FIELDS:
        if f == "management_type":
            continue
        if f in payload:
            old = getattr(h, f, None)
            new = payload[f]
            if old != new and new not in (None, ""):
                changes.append(f + ": " + str(old) + " -> " + str(new))
                setattr(h, f, new)
    log_activity(db, "house", h.id, "update",
                 "Изменён дом " + h.address + ("; " + "; ".join(changes) if changes else ""),
                 payload.get("_user"))
    db.commit()
    db.refresh(h)
    return house_dict(h)


@router.post("/{house_id}/archive")
def archive_house(house_id: int, payload: dict = Body(default={}), db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    h.status = "archived"
    log_activity(db, "house", h.id, "update", "Дом перемещён в архив: " + h.address,
                 payload.get("_user"))
    db.commit()
    return {"ok": True}


@router.delete("/{house_id}")
def delete_house(house_id: int, db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    has_meetings = db.query(Meeting).filter(Meeting.house_id == h.id).count() > 0
    has_tasks = db.query(Task).filter(Task.house_id == h.id).count() > 0
    if has_meetings or has_tasks:
        raise HTTPException(409, "У дома есть собрания или задачи. Удаление заблокировано, "
                                 "чтобы не потерять финансовые данные. Используйте архивирование.")
    log_activity(db, "house", h.id, "delete", "Удалён дом: " + h.address)
    db.delete(h)
    db.commit()
    return {"ok": True}
