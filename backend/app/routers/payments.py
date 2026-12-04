from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Payment, Meeting, ManagementCompany, TaskReward, Employee
from ..utils import log_activity, parse_date, rub_to_kop, require

router = APIRouter(prefix="/api/payments", tags=["payments"])


def _debt(m: Meeting) -> int:
    return m.cost_kopecks - sum(p.amount_kopecks for p in m.payments)


@router.post("")
def create_payment(payload: dict = Body(...), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(int(payload.get("meeting_id") or 0))
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    amount = rub_to_kop(require(payload, "amount", "Сумма платежа"))
    if amount <= 0:
        raise HTTPException(400, "Сумма платежа должна быть больше нуля")
    debt = _debt(m)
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
                 + ". Остаток долга: " + str((debt - amount) / 100) + " руб.",
                 payload.get("_user"))
    db.commit()
    return {"ok": True, "payment_id": p.id, "debt": (debt - amount) / 100}


@router.post("/company")
def company_payment(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Выплата от УК одной суммой. Распределяется по самым старым неоплаченным собраниям (FIFO).

    allow_partial=false (по умолчанию): сумма должна ровно покрывать целые собрания
    (последнее может быть оплачено частично только при allow_partial=true).
    Возвращает распределение и подсказку, кому из сотрудников сколько переводить.
    """
    c = db.query(ManagementCompany).get(int(payload.get("company_id") or 0))
    if not c:
        raise HTTPException(404, "УК не найдена")
    amount = rub_to_kop(require(payload, "amount", "Сумма поступления"))
    if amount <= 0:
        raise HTTPException(400, "Сумма поступления должна быть больше нуля")
    paid_at = parse_date(payload.get("paid_at"), "дата поступления")
    allow_partial = bool(payload.get("allow_partial"))

    unpaid = [m for m in db.query(Meeting)
              .filter(Meeting.company_id == c.id, Meeting.archived == False)
              .order_by(Meeting.meeting_date.asc(), Meeting.id.asc()).all()
              if _debt(m) > 0]
    if not unpaid:
        raise HTTPException(400, "У этой УК нет неоплаченных собраний")

    # прогноз распределения (без записи)
    remaining = amount
    plan = []
    for m in unpaid:
        debt = _debt(m)
        pay = min(debt, remaining)
        if pay <= 0:
            break
        plan.append({"meeting": m, "pay": pay, "debt_before": debt})
        remaining -= pay
        if remaining == 0:
            break
    if remaining > 0 and not allow_partial:
        fully = sum(1 for a in plan if a["pay"] == a["debt_before"])
        full_sum = sum(a["debt_before"] for a in plan if a["pay"] == a["debt_before"])
        db.rollback()
        raise HTTPException(400,
            "Сумма не совпадает ровно с задолженностями. Покрыто полностью собраний: "
            + str(fully) + " на сумму " + str(full_sum / 100) + " руб."
            + ("; следующий долг: " + str(plan[fully]["debt_before"] / 100)
               + " руб. по собранию №" + str(plan[fully]["meeting"].id) if len(plan) > fully else "")
            + ". Введите ровную сумму или разрешите частичную оплату последнего собрания.")

    # применяем
    allocations = []
    employee_payouts = {}
    user = payload.get("_user") or "Администратор"
    for a in plan:
        m = a["meeting"]
        p = Payment(meeting_id=m.id, amount_kopecks=a["pay"], paid_at=paid_at,
                    comment="Поступление от УК " + c.name)
        db.add(p)
        db.flush()
        allocations.append({"meeting_id": m.id, "house": m.house.address if m.house else "",
                            "date": m.meeting_date.isoformat() if m.meeting_date else None,
                            "paid": a["pay"] / 100,
                            "debt_after": (_debt(m) - a["pay"]) / 100})
        log_activity(db, "payment", p.id, "payment",
                     "Поступление от УК '" + c.name + "': " + str(a["pay"] / 100)
                     + " руб. зачтено по собранию №" + str(m.id)
                     + " (" + (m.house.address if m.house else "") + ")".replace(")", ""),
                     user)
        # вознаграждения сотрудников по этому собранию, ещё не выплаченные
        for r in db.query(TaskReward).join(Task).filter(Task.meeting_id == m.id,
                                                        TaskReward.paid == False).all():
            e = employee_payouts.setdefault(
                r.employee_id, {"employee_id": r.employee_id,
                                "name": r.employee.full_name if r.employee else "?",
                                "amount": 0, "rewards": []})
            e["amount"] += r.amount_kopecks
            e["rewards"].append(r.id)
    db.commit()
    return {"ok": True, "allocations": allocations,
            "employee_payouts": list(employee_payouts.values())}


@router.get("/rewards/pending")
def pending_rewards(db: Session = Depends(get_db)):
    """Невыплаченные вознаграждения по сотрудникам."""
    rows = db.query(TaskReward).filter(TaskReward.paid == False).all()
    by_emp = {}
    for r in rows:
        e = by_emp.setdefault(r.employee_id, {
            "employee_id": r.employee_id,
            "name": r.employee.full_name if r.employee else "?",
            "amount": 0, "items": []})
        e["amount"] += r.amount_kopecks
        t = r.task
        e["items"].append({"reward_id": r.id, "task": t.title if t else "",
                           "meeting_id": t.meeting_id if t else None,
                           "house": t.house.address if t and t.house else "",
                           "amount": r.amount_kopecks / 100})
    return {"items": list(by_emp.values())}


@router.post("/rewards/pay")
def pay_rewards(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Отметить вознаграждения выплаченными: reward_ids: [..] или employee_id."""
    ids = payload.get("reward_ids") or []
    if not ids and payload.get("employee_id"):
        ids = [r.id for r in db.query(TaskReward)
               .filter(TaskReward.employee_id == int(payload["employee_id"]),
                       TaskReward.paid == False).all()]
    if not ids:
        raise HTTPException(400, "Не выбраны вознаграждения для выплаты")
    rows = db.query(TaskReward).filter(TaskReward.id.in_(ids)).all()
    for r in rows:
        r.paid = True
    db.commit()
    log_activity(db, "payment", None, "payment",
                 "Выплачены вознаграждения сотрудникам: " + str(len(rows)) + " шт.",
                 payload.get("_user"))
    return {"ok": True, "paid": len(rows)}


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
