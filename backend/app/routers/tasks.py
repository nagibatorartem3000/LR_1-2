from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from sqlalchemy import or_
from ..database import get_db
from ..models import Task, House, Meeting, Employee, TaskReward, Payment
from ..utils import log_activity, require, parse_date, rub_to_kop
from .houses import short_address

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
            "house_id": t.house_id, "house_address": short_address(t.house.address) if t.house else "",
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


@router.post("/bulk")
def bulk_create_tasks(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Массовое создание задач по собраниям.

    payload: {title, description, due_date, priority, reward, comment,
              assignments: [{meeting_id, employee_ids: [...]}]}
    Для каждого собрания создаются задачи выбранным сотрудникам;
    вознаграждение делится между ними поровну. Если сотрудники не выбраны,
    создаётся одна задача без исполнителя.
    """
    from ..models import Meeting, WorkType
    wt_by_name = {w.name: w for w in db.query(WorkType).all()}
    title = str(require(payload, "title", "Название задачи"))
    assignments = payload.get("assignments") or []
    if not assignments:
        raise HTTPException(400, "Не выбрано ни одного собрания")
    due = parse_date(payload["due_date"]) if payload.get("due_date") else None
    try:
        reward_kop = int(round(float(payload.get("reward") or 0) * 100))
    except (TypeError, ValueError):
        reward_kop = 0
    created = 0
    for a in assignments:
        m = db.query(Meeting).get(int(a.get("meeting_id") or 0))
        if not m:
            continue
        # записи: (employee_id, название задачи). Название можно задать индивидуально.
        entries = []
        for e in (a.get("employees") or []):
            try:
                eid = int(e.get("employee_id") or 0)
            except (TypeError, ValueError):
                eid = 0
            if eid:
                pct = None
                try:
                    if e.get("percent") not in (None, ""):
                        pct = float(e.get("percent"))
                except (TypeError, ValueError):
                    pct = None
                entries.append((eid, (e.get("title") or "").strip() or title, pct))
        if not entries:
            for e in (a.get("employee_ids") or []):
                try:
                    entries.append((int(e), title, None))
                except (TypeError, ValueError):
                    pass
        if not entries:
            db.add(Task(title=title, description=payload.get("description") or None,
                        house_id=m.house_id, meeting_id=m.id,
                        due_date=due, status=payload.get("status") or "not_started",
                        priority=payload.get("priority") or "normal",
                        reward_kopecks=reward_kop,
                        comment=payload.get("comment") or None,
                        created_by=payload.get("_user") or "Администратор"))
            created += 1
            continue
        # одну и ту же задачу делают несколько человек -> вознаграждение делится между ними.
        # Если название совпадает с видом работы, вознаграждение = процент вида работы
        # от стоимости собрания; проценты можно задать вручную для каждого сотрудника.
        from collections import Counter
        counts = Counter(t for _, t, _ in entries)
        for task_title, cnt in counts.items():
            holders = [(eid, pct) for eid, tt, pct in entries if tt == task_title]
            wt = wt_by_name.get(task_title)
            amounts = []
            if wt is not None:
                base_amount = int(round(m.cost_kopecks * (wt.percent or 0) / 100))
                rest = []
                for eid, pct in holders:
                    if pct is not None:
                        amounts.append((eid, int(round(m.cost_kopecks * pct / 100))))
                    else:
                        rest.append(eid)
                if rest:
                    used = sum(a for _, a in amounts)
                    per = (base_amount - used) // len(rest)
                    for idx, eid in enumerate(rest):
                        amounts.append((eid, max(0, per) if idx < len(rest) - 1
                                        else max(0, base_amount - used - max(0, per) * (len(rest) - 1))))
            else:
                explicit = [(eid, int(round(m.cost_kopecks * pct / 100))) for eid, pct in holders if pct is not None]
                amounts.extend(explicit)
                rest = [eid for eid, pct in holders if pct is None]
                used = sum(a for _, a in explicit)
                pool = max(0, reward_kop - used)
                if rest:
                    per = pool // len(rest)
                    for idx, eid in enumerate(rest):
                        amounts.append((eid, per if idx < len(rest) - 1 else pool - per * (len(rest) - 1)))
            for eid, amount in amounts:
                db.add(Task(title=task_title, description=payload.get("description") or None,
                            house_id=m.house_id, meeting_id=m.id, assignee_id=eid,
                            due_date=due, status=payload.get("status") or "not_started",
                            priority=payload.get("priority") or "normal",
                            reward_kopecks=max(0, amount),
                            comment=payload.get("comment") or None,
                            created_by=payload.get("_user") or "Администратор"))
                created += 1
    if not created:
        raise HTTPException(400, "Не найдено ни одного выбранного собрания")
    log_activity(db, "task", None, "create",
                 "Массово создано задач: " + str(created) + " (\"" + title + "\")",
                 payload.get("_user"))
    db.commit()
    return {"ok": True, "created": created}


@router.post("/bulk-complete")
def bulk_complete_tasks(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Отметить выполненными сразу несколько задач: {ids: [...]}."""
    ids = []
    for i in (payload.get("ids") or []):
        try:
            ids.append(int(i))
        except (TypeError, ValueError):
            pass
    if not ids:
        raise HTTPException(400, "Не выбраны задачи")
    done = 0
    for tid in ids:
        t = db.query(Task).get(tid)
        if not t or t.status in ("completed", "canceled"):
            continue
        if t.meeting is not None and t.meeting.result == "failure":
            continue  # задачи неуспешных собраний не выполняются
        t.status = "completed"
        t.completed_at = datetime.utcnow()
        t.status_changed_by = payload.get("_user") or "Администратор"
        if t.assignee_id and not t.rewards:
            db.add(TaskReward(task_id=t.id, employee_id=t.assignee_id,
                              amount_kopecks=t.reward_kopecks))
        log_activity(db, "task", t.id, "status",
                     "Задача выполнена: " + t.title + ". Вознаграждение: "
                     + str(t.reward_kopecks / 100) + " руб."
                     + (", исполнитель: " + t.assignee.full_name if t.assignee else ""),
                     payload.get("_user"))
        done += 1
    db.commit()
    return {"ok": True, "completed": done}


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
    if payload.get("status") == "completed" and t.meeting is not None and t.meeting.result == "failure":
        raise HTTPException(409, "Собрание отмечено неуспешным: задачи по нему закрыты, выполнение недоступно.")
    if "status" in payload and payload["status"] and payload["status"] != t.status:
        old = t.status
        t.status = payload["status"]
        t.status_changed_by = payload.get("_user") or "Администратор"
        if t.status == "completed" and old != "completed":
            t.completed_at = datetime.utcnow()
            if t.assignee_id and not t.rewards and not (t.meeting is not None and t.meeting.result == "failure"):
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
