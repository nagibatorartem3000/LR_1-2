from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import House, ApartmentRegistry
from ..utils import log_activity

router = APIRouter(prefix="/api/houses", tags=["registry"])


@router.get("/{house_id}/registry")
def get_registry(house_id: int, db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    rows = (db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id)
            .order_by(ApartmentRegistry.apartment).all())
    return {"items": [{"id": r.id, "apartment": r.apartment, "area": r.area,
                       "ownership_type": r.ownership_type, "owner_number": r.owner_number}
                      for r in rows]}


@router.post("/{house_id}/registry")
def add_rows(house_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    """Добавление строк реестра: rows: [{apartment, area, ownership_type, owner_number}]."""
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    rows = payload.get("rows") or []
    if not rows:
        raise HTTPException(400, "Не переданы строки реестра")
    added = 0
    for row in rows:
        apt = str(row.get("apartment") or "").strip()
        if not apt:
            continue
        db.add(ApartmentRegistry(house_id=house_id, apartment=apt,
                                 area=row.get("area") or None,
                                 ownership_type=row.get("ownership_type") or None,
                                 owner_number=row.get("owner_number") or None))
        added += 1
    log_activity(db, "house", house_id, "update",
                 "В реестр дома добавлено квартир: " + str(added))
    db.commit()
    return {"ok": True, "added": added}


@router.put("/registry/{row_id}")
def update_row(row_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    r = db.query(ApartmentRegistry).get(row_id)
    if not r:
        raise HTTPException(404, "Строка реестра не найдена")
    for f in ("apartment", "ownership_type", "owner_number"):
        if f in payload:
            setattr(r, f, payload[f])
    if "area" in payload:
        r.area = payload["area"] or None
    db.commit()
    return {"ok": True}


@router.delete("/registry/{row_id}")
def delete_row(row_id: int, db: Session = Depends(get_db)):
    r = db.query(ApartmentRegistry).get(row_id)
    if not r:
        raise HTTPException(404, "Строка реестра не найдена")
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.delete("/{house_id}/registry")
def clear_registry(house_id: int, db: Session = Depends(get_db)):
    n = db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id).count()
    db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id).delete()
    log_activity(db, "house", house_id, "update", "Реестр дома очищен (строк: " + str(n) + ")")
    db.commit()
    return {"ok": True, "deleted": n}
