from datetime import datetime, date, timedelta
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_
from ..database import get_db
from ..models import (Meeting, House, MeetingType, Employee, MeetingEmployee,
                      Task, Payment, ManagementCompany, ActivityLog, MeetingComment)
from ..utils import log_activity, require, parse_date, rub_to_kop
from .houses import short_address

router = APIRouter(prefix="/api/meetings", tags=["meetings"])

VALID_STATUS = {"scheduled": "Запланировано", "preparation": "Подготовка", "in_work": "В работе",
                "done": "Проведено", "completed": "Завершено", "canceled": "Отменено"}
VALID_RESULT = {"success": "Успешное", "failure": "Неуспешное"}
GZHI_STATUS = {"submitted": "Сдано", "accepted": "Принято",
               "rejected": "Отказано", "suspended": "Приостановлено"}


def _opt_int(v):
    try:
        return int(v) if v not in (None, "") else None
    except (ValueError, TypeError):
        return None


def check_time_30(time_str):
    """Время собрания должно быть кратно 30 минутам."""
    if not time_str:
        return
    try:
        parts = str(time_str).split(":")
        minutes = int(parts[0]) * 60 + int(parts[1])
    except (ValueError, IndexError):
        raise HTTPException(400, "Некорректное время: " + str(time_str))
    if minutes % 30 != 0:
        raise HTTPException(400, "Время собрания должно быть кратно 30 минутам (например 18:00 или 18:30)")


def time_str(minutes):
    return "%02d:%02d" % (minutes // 60, minutes % 60)


def fail_meeting_tasks(db: Session, m: Meeting):
    """Неуспешное собрание: открытые задачи закрываются как неуспешные."""
    from ..models import Task as TaskModel
    open_tasks = (db.query(TaskModel)
                  .filter(TaskModel.meeting_id == m.id,
                          TaskModel.status.notin_(["canceled", "completed"]))
                  .all())
    for t in open_tasks:
        t.status = "canceled"
        t.status_changed_by = "Система"
    return len(open_tasks)


def effective_status(m: Meeting):
    """Прошедшее по дате собрание без результата автоматически "в работе"."""
    st = m.status
    try:
        if m.meeting_date and m.meeting_date < date.today() \
                and m.status in ("scheduled", "preparation"):
            st = "in_work"
    except Exception:
        pass
    return st


def meeting_dict(m: Meeting):
    received = sum(p.amount_kopecks for p in m.payments)
    return {
        "id": m.id, "title": m.title, "house_id": m.house_id,
        "house_address": short_address(m.house.address) if m.house else "",
        "type_id": m.type_id, "type_name": m.type.name if m.type else "",
        "date": m.meeting_date.isoformat() if m.meeting_date else None,
        "time": m.meeting_time,
        "gzhi_date": m.gzhi_date.isoformat() if m.gzhi_date else None,
        "gzhi_status": m.gzhi_status,
        "gzhi_status_date": m.gzhi_status_date.isoformat() if m.gzhi_status_date else None,
        "company_id": m.company_id,
        "company_name": m.company.name if m.company else (m.house.company.name if m.house and m.house.company else ""),
        "cost": m.cost_kopecks / 100, "accrued": m.accrued_kopecks / 100,
        "received": received / 100, "debt": (m.cost_kopecks - received) / 100,
        "comment": m.comment, "responsible_id": m.responsible_id,
        "responsible_name": m.responsible.full_name if m.responsible else "",
        "status": effective_status(m), "db_status": m.status,
        "result": m.result, "result_note": m.result_note,
        "archived": m.archived,
        "employees": [{"id": l.employee.id, "name": l.employee.full_name, "role": l.role}
                      for l in m.employees],
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


def apply_filters(db: Session, q="", house_id=None, type_id=None, employee_id=None,
                  status="", result="", date_from=None, date_to=None, archived=None):
    query = db.query(Meeting).options(joinedload(Meeting.house), joinedload(Meeting.type),
                                      joinedload(Meeting.responsible))
    if q:
        like = "%" + q + "%"
        query = query.join(House).filter(or_(Meeting.title.ilike(like), House.address.ilike(like)))
    if house_id:
        query = query.filter(Meeting.house_id == house_id)
    if type_id:
        query = query.filter(Meeting.type_id == type_id)
    if status:
        query = query.filter(Meeting.status == status)
    if result:
        query = query.filter(Meeting.result == result)
    if date_from:
        query = query.filter(Meeting.meeting_date >= date_from)
    if date_to:
        query = query.filter(Meeting.meeting_date <= date_to)
    if employee_id:
        query = query.join(MeetingEmployee).filter(MeetingEmployee.employee_id == employee_id)
    if archived is not None:
        query = query.filter(Meeting.archived == archived)
    return query


@router.get("")
def list_meetings(q: str = "", house_id: str = "", type_id: str = "",
                  employee_id: str = "",
                  status: str = "", result: str = "", date_from: str = "", date_to: str = "",
                  archived: str = "", page: int = 1, per_page: int = 20,
                  db: Session = Depends(get_db)):
    query = apply_filters(db, q, _opt_int(house_id), _opt_int(type_id), _opt_int(employee_id),
                          status, result, date_from or None, date_to or None,
                          None if archived == "" else (archived == "true"))
    total = query.count()
    rows = (query.order_by(Meeting.meeting_date.desc(), Meeting.id.desc())
            .offset((page - 1) * per_page).limit(per_page).all())
    return {"total": total, "page": page, "per_page": per_page,
            "items": [meeting_dict(m) for m in rows]}


@router.post("")
def create_meeting(payload: dict = Body(...), db: Session = Depends(get_db)):
    house = db.query(House).get(int(payload.get("house_id") or 0))
    if not house:
        raise HTTPException(400, "Обязательное поле не заполнено или не найдено: Дом")
    check_time_30(payload.get("time"))
    mdate = parse_date(require(payload, "date", "Дата проведения"))
    if house.status == "potential":
        house.status = "active"  # дом попал в календарь -> уже в работе
    m = Meeting(title=(payload.get("title") or "").strip() or "Собрание: " + short_address(house.address),
                house_id=house.id, meeting_date=mdate,
                meeting_time=payload.get("time") or None,
                gzhi_date=parse_date(payload.get("gzhi_date")) if payload.get("gzhi_date") else None,
                type_id=int(payload["type_id"]) if payload.get("type_id") else None,
                company_id=int(payload["company_id"]) if payload.get("company_id") else house.company_id,
                cost_kopecks=rub_to_kop(payload.get("cost")),
                accrued_kopecks=rub_to_kop(payload.get("cost")),
                comment=payload.get("comment") or None,
                responsible_id=int(payload["responsible_id"]) if payload.get("responsible_id") else None,
                status=payload.get("status") or "scheduled")
    db.add(m)
    db.flush()
    for eid in (payload.get("employee_ids") or []):
        db.add(MeetingEmployee(meeting_id=m.id, employee_id=int(eid),
                               role=(payload.get("employee_roles") or {}).get(str(eid), "")))
    log_activity(db, "meeting", m.id, "create",
                 "Создано собрание №" + str(m.id) + ": " + m.title + " (" + str(m.meeting_date) + ")",
                 payload.get("_user"))
    db.commit()
    db.refresh(m)
    return meeting_dict(m)


@router.post("/bulk")
def bulk_create(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Массовое создание типовых собраний.

    house_ids - список домов; время назначается автоматически шагом 30 минут,
    начиная с start_time (например 18:00, 18:30, 19:00...).
    Если время выходит за 23:59, остаток переносится на следующий день с того же начала.
    """
    items = payload.get("items") or []
    house_ids = payload.get("house_ids") or []
    slots = []
    if items:
        for it in items:
            try:
                hid = int(it.get("house_id") or 0)
            except (TypeError, ValueError):
                continue
            try:
                dur = int(it.get("duration") or 30)
            except (TypeError, ValueError):
                dur = 30
            if hid:
                slots.append((hid, max(30, dur)))
    else:
        slots = [(int(h), 30) for h in house_ids]
    if not slots:
        raise HTTPException(400, "Не выбран ни один дом")
    mdate = parse_date(require(payload, "date", "Дата проведения"))
    start_time = str(payload.get("start_time") or "").strip()
    check_time_30(start_time)
    try:
        parts = start_time.split(":")
        cur_minutes = int(parts[0]) * 60 + int(parts[1])
    except (ValueError, IndexError):
        raise HTTPException(400, "Некорректное время начала")
    step = 30
    cur_date = mdate
    type_id = int(payload["type_id"]) if payload.get("type_id") else None
    mtype = db.query(MeetingType).get(type_id) if type_id else None
    company_id = int(payload["company_id"]) if payload.get("company_id") else None
    employee_ids = payload.get("employee_ids") or []
    responsible_id = int(payload["responsible_id"]) if payload.get("responsible_id") else None
    cost_kop = rub_to_kop(payload.get("cost")) if payload.get("cost") not in (None, "", 0) else \
        (mtype.default_price_kopecks if mtype else 0)
    created = []
    for hid, duration in slots:
        house = db.query(House).get(int(hid))
        if not house:
            continue
        if cur_minutes >= 24 * 60:
            cur_date = cur_date + timedelta(days=1)
            cur_minutes = int(parts[0]) * 60 + int(parts[1])
        if house.status == "potential":
            house.status = "active"
        m = Meeting(title=(payload.get("title_prefix") or "Собрание") + ": " + short_address(house.address),
                    house_id=house.id, meeting_date=cur_date,
                    meeting_time=time_str(cur_minutes),
                    gzhi_date=parse_date(payload.get("gzhi_date")) if payload.get("gzhi_date") else None,
                    type_id=type_id, company_id=company_id or house.company_id,
                    cost_kopecks=cost_kop, accrued_kopecks=cost_kop,
                    comment=payload.get("comment") or None,
                    responsible_id=responsible_id,
                    status=payload.get("status") or "scheduled")
        db.add(m)
        db.flush()
        for eid in employee_ids:
            db.add(MeetingEmployee(meeting_id=m.id, employee_id=int(eid), role=""))
        log_activity(db, "meeting", m.id, "create",
                     "Массово создано собрание №" + str(m.id) + ": " + m.title +
                     " (" + str(cur_date) + " " + time_str(cur_minutes) + ")", payload.get("_user"))
        created.append({"id": m.id, "house_id": house.id, "address": house.address,
                        "date": cur_date.isoformat(), "time": time_str(cur_minutes)})
        cur_minutes += duration
    db.commit()
    return {"created": len(created), "items": created}


@router.get("/{meeting_id}/comments")
def list_comments(meeting_id: int, db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    comments = (db.query(MeetingComment).filter(MeetingComment.meeting_id == meeting_id)
                .order_by(MeetingComment.created_at.desc()).all())
    return {"items": [{"id": c.id, "text": c.text, "author": c.author,
                       "created": c.created_at.isoformat() if c.created_at else None}
                      for c in comments]}


@router.post("/{meeting_id}/comments")
def add_comment(meeting_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    text = (payload.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "Комментарий пустой")
    c = MeetingComment(meeting_id=meeting_id, text=text,
                       author=(payload.get("author") or "").strip() or None)
    db.add(c)
    db.flush()
    log_activity(db, "meeting", meeting_id, "comment",
                 "К собранию №" + str(meeting_id) + " добавлен комментарий: " + text[:200],
                 payload.get("_user"))
    db.commit()
    return {"id": c.id, "text": c.text, "author": c.author,
            "created": c.created_at.isoformat() if c.created_at else None}


@router.delete("/comments/{comment_id}")
def delete_comment(comment_id: int, db: Session = Depends(get_db)):
    c = db.query(MeetingComment).get(comment_id)
    if not c:
        raise HTTPException(404, "Комментарий не найден")
    db.delete(c)
    log_activity(db, "meeting", c.meeting_id, "comment", "Удалён комментарий к собранию №" + str(c.meeting_id))
    db.commit()
    return {"ok": True}


@router.get("/{meeting_id}")
def meeting_detail(meeting_id: int, db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    logs = (db.query(ActivityLog).filter(ActivityLog.entity_type == "meeting",
                                         ActivityLog.entity_id == m.id)
            .order_by(ActivityLog.created_at.desc()).limit(50).all())
    d = meeting_dict(m)
    d["payments"] = [{"id": p.id, "amount": p.amount_kopecks / 100,
                      "paid_at": p.paid_at.isoformat(), "comment": p.comment} for p in m.payments]
    d["tasks"] = [{"id": t.id, "title": t.title, "status": t.status, "priority": t.priority,
                   "assignee": t.assignee.full_name if t.assignee else "",
                   "due_date": t.due_date.isoformat() if t.due_date else None,
                   "reward": t.reward_kopecks / 100} for t in
                  db.query(Task).filter(Task.meeting_id == m.id).order_by(Task.created_at.desc()).all()]
    d["logs"] = [{"id": l.id, "action": l.action, "description": l.description,
                  "user": l.user_name, "created": l.created_at.isoformat()} for l in logs]
    comments = (db.query(MeetingComment).filter(MeetingComment.meeting_id == m.id)
                .order_by(MeetingComment.created_at.desc()).all())
    d["comments"] = [{"id": c.id, "text": c.text, "author": c.author,
                      "created": c.created_at.isoformat() if c.created_at else None} for c in comments]
    return d


@router.put("/{meeting_id}")
def update_meeting(meeting_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    changes = []
    if "house_id" in payload and payload["house_id"] and int(payload["house_id"]) != m.house_id:
        m.house_id = int(payload["house_id"]); changes.append("дом")
        h = db.query(House).get(m.house_id)
        if "company_id" not in payload or not payload.get("company_id"):
            m.company_id = h.company_id if h else None
    if "date" in payload and payload["date"]:
        nd = parse_date(payload["date"])
        if nd != m.meeting_date:
            changes.append("дата: " + str(m.meeting_date) + " -> " + str(nd)); m.meeting_date = nd
    if "gzhi_date" in payload:
        nd = parse_date(payload["gzhi_date"]) if payload["gzhi_date"] else None
        if nd != m.gzhi_date:
            m.gzhi_date = nd
            changes.append("дата ГЖИ: " + (nd.isoformat() if nd else "очищена"))
    if "time" in payload:
        check_time_30(payload["time"])
        m.meeting_time = payload["time"] or None
    if "title" in payload:
        m.title = payload["title"]
    if "type_id" in payload:
        m.type_id = int(payload["type_id"]) if payload["type_id"] else None
    if "company_id" in payload:
        cid = int(payload["company_id"]) if payload["company_id"] else None
        if cid != m.company_id:
            changes.append("заказчик (УК) изменён")
            m.company_id = cid
    if "cost" in payload:
        kop = rub_to_kop(payload.get("cost"))
        if kop != m.cost_kopecks:
            changes.append("стоимость: " + str(m.cost_kopecks / 100) + " -> " + str(kop / 100) + " руб.")
            m.cost_kopecks = kop
            m.accrued_kopecks = kop
    if "comment" in payload:
        m.comment = payload["comment"] or None
    if "responsible_id" in payload:
        m.responsible_id = int(payload["responsible_id"]) if payload["responsible_id"] else None
    if "status" in payload and payload["status"] and payload["status"] != m.status:
        changes.append("статус: " + VALID_STATUS.get(m.status, m.status) + " -> " + VALID_STATUS.get(payload["status"], payload["status"]))
        m.status = payload["status"]
        log_activity(db, "meeting", m.id, "status", "Собрание №" + str(m.id) + ": изменён статус на '"
                     + VALID_STATUS.get(m.status, m.status) + "'", payload.get("_user"))
    if "gzhi_status" in payload:
        gs = payload["gzhi_status"] or None
        if gs and gs not in GZHI_STATUS:
            raise HTTPException(400, "Некорректный статус ГЖИ")
        if gs != m.gzhi_status:
            m.gzhi_status = gs
            changes.append("статус ГЖИ: " + (GZHI_STATUS.get(gs) if gs else "очищен"))
            if gs == "accepted":
                m.result = "success"
                if m.status not in ("done", "completed"):
                    m.status = "done"
            elif gs == "rejected":
                m.result = "failure"
                if m.status not in ("done", "completed"):
                    m.status = "done"
                fail_meeting_tasks(db, m)
            if gs and m.house:
                m.house.status = "active" if gs == "submitted" else "done"
    if "gzhi_status_date" in payload:
        nd = parse_date(payload["gzhi_status_date"]) if payload["gzhi_status_date"] else None
        if nd != m.gzhi_status_date:
            m.gzhi_status_date = nd
            if nd:
                changes.append("приостановлено до " + nd.isoformat())
    if "employee_ids" in payload:
        db.query(MeetingEmployee).filter(MeetingEmployee.meeting_id == m.id).delete()
        for eid in (payload.get("employee_ids") or []):
            db.add(MeetingEmployee(meeting_id=m.id, employee_id=int(eid),
                                   role=(payload.get("employee_roles") or {}).get(str(eid), "")))
    log_activity(db, "meeting", m.id, "update",
                 "Изменено собрание №" + str(m.id) + ("; " + "; ".join(changes) if changes else ""),
                 payload.get("_user"))
    db.commit()
    db.refresh(m)
    return meeting_dict(m)


@router.post("/{meeting_id}/result")
def set_result(meeting_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    result = payload.get("result")
    if result not in VALID_RESULT:
        raise HTTPException(400, "Результат должен быть 'success' или 'failure'")
    m.result = result
    m.result_note = payload.get("result_note") or None
    if m.status not in ("done", "completed"):
        m.status = "completed"
    canceled = fail_meeting_tasks(db, m) if result == "failure" else 0
    if m.house and m.house.status not in ("archived",):
        m.house.status = "done"
    log_activity(db, "meeting", m.id, "result",
                 "Собрание №" + str(m.id) + ": зафиксирован результат '" + VALID_RESULT[result]
                 + "'" + ((" Пояснение: " + m.result_note) if m.result_note else "")
                 + (". Закрыто задач: " + str(canceled) if canceled else ""),
                 payload.get("_user"))
    db.commit()
    return meeting_dict(m)


@router.post("/{meeting_id}/archive")
def archive_meeting(meeting_id: int, payload: dict = Body(default={}), db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    m.archived = not m.archived
    log_activity(db, "meeting", m.id, "update",
                 ("Собрание №" + str(m.id) + " перемещено в архив") if m.archived
                 else ("Собрание №" + str(m.id) + " возвращено из архива"), payload.get("_user"))
    db.commit()
    return {"ok": True, "archived": m.archived}


@router.delete("/{meeting_id}")
def delete_meeting(meeting_id: int, db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    delete_meeting_cascade(db, m)
    log_activity(db, "meeting", meeting_id, "delete", "Удалено собрание №" + str(meeting_id) + " вместе со связанными данными")
    db.commit()
    return {"ok": True}


def delete_meeting_cascade(db: Session, m: Meeting):
    """Полное удаление собрания: платежи, участники, комментарии, задачи, вознаграждения."""
    task_ids = [t.id for t in db.query(Task.id).filter(Task.meeting_id == m.id).all()]
    if task_ids:
        from ..models import TaskReward
        db.query(TaskReward).filter(TaskReward.task_id.in_(task_ids)).delete(synchronize_session=False)
        db.query(Task).filter(Task.meeting_id == m.id).delete(synchronize_session=False)
    db.query(Payment).filter(Payment.meeting_id == m.id).delete(synchronize_session=False)
    db.query(MeetingEmployee).filter(MeetingEmployee.meeting_id == m.id).delete(synchronize_session=False)
    from ..models import MeetingComment
    db.query(MeetingComment).filter(MeetingComment.meeting_id == m.id).delete(synchronize_session=False)
    db.delete(m)


@router.post("/bulk-delete")
def bulk_delete(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Массовое удаление собраний: {ids: [...]}. Удаляются вместе с платежами и задачами."""
    ids = payload.get("ids") or []
    if not ids:
        raise HTTPException(400, "Не выбраны собрания")
    rows = db.query(Meeting).filter(Meeting.id.in_([int(i) for i in ids])).all()
    for m in rows:
        delete_meeting_cascade(db, m)
    log_activity(db, "meeting", None, "delete",
                 "Массово удалено собраний: " + str(len(rows)) + " (№" +
                 ", №".join(str(m.id) for m in rows[:20]) + ("..." if len(rows) > 20 else ")"))
    db.commit()
    return {"ok": True, "deleted": len(rows)}
