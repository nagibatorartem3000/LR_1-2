from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Payment, Meeting
from ..utils import log_activity, parse_date, rub_to_kop, require

router = APIRouter(prefix="/api/payments", tags=["payments"])


@router.post("")
def create_payment(payload: dict = Body(...), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(int(payload.get("meeting_id") or 0))
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    amount = rub_to_kop(require(payload, "amount", "Сумма платежа"))
    if amount <= 0:
        raise HTTPException(400, "Сумма платежа должна быть больше нуля")
    received = sum(p.amount_kopecks for p in m.payments)
    debt = m.cost_kopecks - received
    if amount > debt:
        raise HTTPException(400, "Сумма платежа (" + str(amount / 100) + " руб.) превышает "
                                 "остаток задолженности (" + str(debt / 100) + " руб.)")
    p = Payment(meeting_id=m.id, amount_kopecks=amount,
                paid_at=parse_date(payload.get("paid_at"), "дата платежа"),
                comment=payload.get("comment") or None)
    db.add(p)
    db.flush()
    log_activity(db, "payment", p.id, "payment",
                 "Зафиксирована оплата " + str(amount / 100) + " руб. по собранию №" + str(m.id)
                 + ". Остаток долга: " + str((m.cost_kopecks - received - amount) / 100) + " руб.",
                 payload.get("_user"))
    db.commit()
    return {"ok": True, "payment_id": p.id,
            "debt": (m.cost_kopecks - received - amount) / 100}


@router.delete("/{payment_id}")
def delete_payment(payment_id: int, db: Session = Depends(get_db)):
    p = db.query(Payment).get(payment_id)
    if not p:
        raise HTTPException(404, "Платёж не найден")
    m = db.query(Meeting).get(p.meeting_id)
    received = sum(x.amount_kopecks for x in m.payments) - p.amount_kopecks
    log_activity(db, "payment", payment_id, "delete",
                 "Удалён платёж " + str(p.amount_kopecks / 100) + " руб. по собранию №"
                 + str(m.id) + ". Остаток долга: " + str((m.cost_kopecks - received) / 100) + " руб.")
    db.delete(p)
    db.commit()
    return {"ok": True}
