from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Employee, MeetingEmployee, Meeting, Task, TaskReward, House
from ..utils import log_activity, require

router = APIRouter(prefix="/api/employees", tags=["employees"])


def emp_dict(e: Employee):
    return {"id": e.id, "full_name": e.full_name, "phone": e.phone, "position": e.position,
            "comment": e.comment, "active": e.active,
            "created_at": e.created_at.isoformat() if e.created_at else None}


def employee_stats(db: Session, e: Employee, date_from=None, date_to=None):
    meetings_q = (db.query(Meeting).join(MeetingEmployee).filter(MeetingEmployee.employee_id == e.id))
    if date_from:
        meetings_q = meetings_q.filter(Meeting.meeting_date >= date_from)
    if date_to:
        meetings_q = meetings_q.filter(Meeting.meeting_date <= date_to)
    meetings = meetings_q.all()
    completed = [m for m in meetings if m.result in ("success", "failure")]
    success = [m for m in completed if m.result == "success"]
    tasks_q = db.query(Task).filter(Task.assignee_id == e.id)
    if date_from:
        tasks_q = tasks_q.filter(Task.created_at >= date_from)
    if date_to:
        tasks_q = tasks_q.filter(Task.created_at <= date_to)
    tasks = tasks_q.all()
    done = [t for t in tasks if t.status == "completed"]
    rewards_q = db.query(TaskReward).filter(TaskReward.employee_id == e.id)
    if date_from:
        rewards_q = rewards_q.filter(TaskReward.awarded_at >= date_from)
    if date_to:
        rewards_q = rewards_q.filter(TaskReward.awarded_at <= date_to)
    total_reward = sum(r.amount_kopecks for r in rewards_q.all())
    return {
        "meetings_count": len(meetings),
        "completed_count": len(completed),
        "success_count": len(success),
        "conversion": round(len(success) / len(completed) * 100, 1) if completed else None,
        "tasks_done": len(done),
        "tasks_open": len(tasks) - len(done),
        "rewards": total_reward / 100,
        "meetings_list": [{"id": m.id, "title": m.title, "date": m.meeting_date.isoformat(),
                           "house": m.house.address if m.house else "", "status": m.status,
                           "result": m.result, "cost": m.cost_kopecks / 100} for m in meetings],
        "tasks_list": [{"id": t.id, "title": t.title, "status": t.status,
                        "house": t.house.address if t.house else "",
                        "due_date": t.due_date.isoformat() if t.due_date else None,
                        "reward": t.reward_kopecks / 100,
                        "completed_at": t.completed_at.isoformat() if t.completed_at else None}
                       for t in tasks],
    }


@router.get("")
def list_employees(q: str = "", db: Session = Depends(get_db)):
    query = db.query(Employee)
    if q:
        query = query.filter(Employee.full_name.ilike("%" + q + "%"))
    items = []
    for e in query.order_by(Employee.full_name).all():
        d = emp_dict(e)
        st = employee_stats(db, e)
        d["meetings_count"] = st["meetings_count"]
        d["tasks_done"] = st["tasks_done"]
        d["tasks_open"] = st["tasks_open"]
        d["rewards"] = st["rewards"]
        items.append(d)
    return {"items": items}


@router.post("")
def create_employee(payload: dict = Body(...), db: Session = Depends(get_db)):
    name = str(require(payload, "full_name", "ФИО")).strip()
    dup = db.query(Employee).filter(Employee.full_name == name).first()
    if dup:
        raise HTTPException(400, "Сотрудник с таким ФИО уже существует (ID " + str(dup.id) + "). "
                                 "Дубликаты запрещены: один сотрудник участвует в нескольких собраниях.")
    e = Employee(full_name=name, phone=payload.get("phone"), position=payload.get("position"),
                 comment=payload.get("comment"), active=payload.get("active", True))
    db.add(e)
    db.flush()
    log_activity(db, "employee", e.id, "create", "Добавлен сотрудник: " + name, payload.get("_user"))
    db.commit()
    db.refresh(e)
    return emp_dict(e)


@router.get("/{employee_id}")
def employee_detail(employee_id: int, date_from: str = "", date_to: str = "",
                    db: Session = Depends(get_db)):
    e = db.query(Employee).get(employee_id)
    if not e:
        raise HTTPException(404, "Сотрудник не найден")
    from ..utils import parse_date
    d = emp_dict(e)
    d["stats"] = employee_stats(db, e, parse_date(date_from) if date_from else None,
                                parse_date(date_to) if date_to else None)
    return d


@router.put("/{employee_id}")
def update_employee(employee_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    e = db.query(Employee).get(employee_id)
    if not e:
        raise HTTPException(404, "Сотрудник не найден")
    for f in ("full_name", "phone", "position", "comment", "active"):
        if f in payload and payload[f] not in (None, ""):
            setattr(e, f, payload[f])
    log_activity(db, "employee", e.id, "update", "Изменён сотрудник: " + e.full_name, payload.get("_user"))
    db.commit()
    return emp_dict(e)


@router.delete("/{employee_id}")
def delete_employee(employee_id: int, db: Session = Depends(get_db)):
    e = db.query(Employee).get(employee_id)
    if not e:
        raise HTTPException(404, "Сотрудник не найден")
    if (db.query(MeetingEmployee).filter(MeetingEmployee.employee_id == e.id).count() > 0
            or db.query(Task).filter(Task.assignee_id == e.id).count() > 0):
        e.active = False
        log_activity(db, "employee", e.id, "update",
                     "Сотрудник деактивирован (есть история работы, удаление заблокировано): " + e.full_name)
        db.commit()
        raise HTTPException(409, "У сотрудника есть история участия и задач. Он помечен неактивным "
                                 "вместо удаления, чтобы не потерять статистику и вознаграждения.")
    db.delete(e)
    log_activity(db, "employee", employee_id, "delete", "Удалён сотрудник: " + e.full_name)
    db.commit()
    return {"ok": True}
