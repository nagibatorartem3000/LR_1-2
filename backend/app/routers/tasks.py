from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from sqlalchemy import or_
from ..database import get_db
from ..models import Task, House, Meeting, Employee, TaskReward, Payment
from ..utils import log_activity, require, parse_date, rub_to_kop

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

VALID_STATUS = {"not_started": "Не начата", "in_work": "В работе", "waiting": "Ожидает",
                "completed": "Выполнена", "canceled": "Отменена"}
VALID_PRIORITY = {"low": "Низкий", "normal": "Обычный", "high": "Высокий", "urgent": "Срочный"}


def _opt_int(v: str):
    """Пустая строка или мусор -> None, иначе число."""
    try:
        return int(v) if v not in (None, "") else None
    except ValueError:
        return None


def task_dict(t: Task):
    return {"id": t.id, "title": t.title, "description": t.description,
            "house_id": t.house_id, "house_address": t.house.address if t.house else "",
            "meeting_id": t.meeting_id,
            "assignee_id": t.assignee_id,
            "assignee_name": t.assignee.full_name if t.assignee else "",
            "due_date": t.due_date.isoformat() if t.due_date else None,
            "completed_at": t.completed_at.isoformat() if t.completed_at else None,
            "status": t.status, "priority": t.priority, "reward": t.reward_kopecks / 100,
            "comment": t.comment, "created_by": t.created_by,
            "created_at": t.created_at.isoformat() if t.created_at else None}


@router.get("")
def list_tasks(q: str = "", house_id: str = "", meeting_id: str = "",
               assignee_id: str = "",
               status: str = "", priority: str = "", page: int = 1, per_page: int = 100,
               db: Session = Depends(get_db)):
    query = db.query(Task)
    if q:
        like = "%" + q + "%"
        query = query.filter(or_(Task.title.ilike(like), Task.description.ilike(like)))
    if _opt_int(house_id):
        query = query.filter(Task.house_id == _opt_int(house_id))
    if _opt_int(meeting_id):
        query = query.filter(Task.meeting_id == _opt_int(meeting_id))
    if _opt_int(assignee_id):
        query = query.filter(Task.assignee_id == _opt_int(assignee_id))
    if status:
        query = query.filter(Task.status == status)
    if priority:
        query = query.filter(Task.priority == priority)
    total = query.count()
    rows = (query.order_by(Task.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all())
    return {"total": total, "page": page, "per_page": per_page, "items": [task_dict(t) for t in rows]}


@router.post("")
def create_task(payload: dict = Body(...), db: Session = Depends(get_db)):
    t = Task(title=str(require(payload, "title", "Название задачи")),
             description=payload.get("description") or None,
             house_id=int(payload["house_id"]) if payload.get("house_id") else None,
             meeting_id=int(payload["meeting_id"]) if payload.get("meeting_id") else None,
             assignee_id=int(payload["assignee_id"]) if payload.get("assignee_id") else None,
             due_date=parse_date(payload.get("due_date")) if payload.get("due_date") else None,
             status=payload.get("status") or "not_started",
             priority=payload.get("priority") or "normal",
             reward_kopecks=rub_to_kop(payload.get("reward")),
             comment=payload.get("comment") or None,
             created_by=payload.get("_user") or "Администратор")
    db.add(t)
    db.flush()
    log_activity(db, "task", t.id, "create",
                 "Создана задача: " + t.title + (", исполнитель: " + t.assignee.full_name if t.assignee else ""),
                 payload.get("_user"))
    db.commit()
    db.refresh(t)
    return task_dict(t)


@router.get("/{task_id}")
def task_detail(task_id: int, db: Session = Depends(get_db)):
    t = db.query(Task).get(task_id)
    if not t:
        raise HTTPException(404, "Задача не найдена")
    return task_dict(t)


@router.put("/{task_id}")
def update_task(task_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    t = db.query(Task).get(task_id)
    if not t:
        raise HTTPException(404, "Задача не найдена")
    changes = []
    if "title" in payload and payload["title"]:
        t.title = payload["title"]
    for f in ("description", "comment"):
        if f in payload:
            setattr(t, f, payload[f] or None)
    if "house_id" in payload:
        t.house_id = int(payload["house_id"]) if payload["house_id"] else None
    if "meeting_id" in payload:
        t.meeting_id = int(payload["meeting_id"]) if payload["meeting_id"] else None
    if "assignee_id" in payload:
        new_a = int(payload["assignee_id"]) if payload["assignee_id"] else None
        if new_a != t.assignee_id:
            name = db.query(Employee).get(new_a).full_name if new_a else "не назначен"
            changes.append("исполнитель: " + (t.assignee.full_name if t.assignee else "не назначен") + " -> " + name)
            t.assignee_id = new_a
    if "due_date" in payload:
        t.due_date = parse_date(payload["due_date"]) if payload["due_date"] else None
    if "priority" in payload and payload["priority"]:
        t.priority = payload["priority"]
    if "reward" in payload:
        kop = rub_to_kop(payload.get("reward"))
        if kop != t.reward_kopecks:
            changes.append("вознаграждение: " + str(t.reward_kopecks / 100) + " -> " + str(kop / 100) + " руб.")
            t.reward_kopecks = kop
    if "status" in payload and payload["status"] and payload["status"] != t.status:
        old = t.status
        t.status = payload["status"]
        t.status_changed_by = payload.get("_user") or "Администратор"
        if t.status == "completed" and old != "completed":
            t.completed_at = datetime.utcnow()
            if t.assignee_id and not t.rewards:
                db.add(TaskReward(task_id=t.id, employee_id=t.assignee_id,
                                  amount_kopecks=t.reward_kopecks))
            log_activity(db, "task", t.id, "status",
                         "Задача выполнена: " + t.title + ". Вознаграждение: "
                         + str(t.reward_kopecks / 100) + " руб."
                         + (", исполнитель: " + t.assignee.full_name if t.assignee else ""),
                         payload.get("_user"))
        else:
            log_activity(db, "task", t.id, "status",
                         "Задача '" + t.title + "': статус '" + VALID_STATUS.get(old, old)
                         + "' -> '" + VALID_STATUS.get(t.status, t.status) + "'", payload.get("_user"))
    log_activity(db, "task", t.id, "update",
                 "Изменена задача: " + t.title + ("; " + "; ".join(changes) if changes else ""),
                 payload.get("_user"))
    db.commit()
    db.refresh(t)
    return task_dict(t)


@router.post("/{task_id}/complete")
def complete_task(task_id: int, payload: dict = Body(default={}), db: Session = Depends(get_db)):
    payload["status"] = "completed"
    return update_task(task_id, payload, db)


@router.delete("/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    t = db.query(Task).get(task_id)
    if not t:
        raise HTTPException(404, "Задача не найдена")
    if t.status == "completed" and t.rewards:
        raise HTTPException(409, "По выполненной задаче начислено вознаграждение. "
                                 "Удаление заблокировано для сохранности финансовых данных.")
    db.delete(t)
    log_activity(db, "task", task_id, "delete", "Удалена задача: " + t.title)
    db.commit()
    return {"ok": True}
