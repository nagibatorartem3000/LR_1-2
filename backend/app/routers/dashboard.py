from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_
from ..database import get_db
from ..models import (Meeting, House, Task, Employee, Payment, TaskReward,
                      ActivityLog, ManagementCompany, MeetingEmployee, CalendarEvent)
from ..utils import get_settings, log_activity
from .houses import short_address

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def period_bounds(period: str, d_from: str = "", d_to: str = ""):
    today = date.today()
    if period == "year":
        return date(today.year, 1, 1), today
    if period == "month":
        return date(today.year, today.month, 1), today
    if period == "custom":
        f = datetime.strptime(d_from, "%Y-%m-%d").date() if d_from else None
        t = datetime.strptime(d_to, "%Y-%m-%d").date() if d_to else None
        return f, t
    return None, None


def next_business_day(d: date) -> date:
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def add_business_days(d: date, n: int) -> date:
    cur = d
    while n > 0:
        cur += timedelta(days=1)
        if cur.weekday() < 5:
            n -= 1
    return cur


# ---------- Пользовательские события календаря ----------

@router.get("/events")
def list_events(month: str = "", db: Session = Depends(get_db)):
    q = db.query(CalendarEvent)
    if month and len(month) == 7:
        y, m = int(month[:4]), int(month[5:7])
        first = date(y, m, 1)
        nxt = date(y + (1 if m == 12 else 0), 1 if m == 12 else m + 1, 1)
        q = q.filter(CalendarEvent.event_date >= first, CalendarEvent.event_date < nxt)
    rows = q.order_by(CalendarEvent.event_date).all()
    return {"items": [{"id": e.id, "date": e.event_date.isoformat(), "title": e.title,
                       "note": e.note, "color": e.color} for e in rows]}


@router.post("/events")
def create_event(payload: dict = Body(...), db: Session = Depends(get_db)):
    d = payload.get("date")
    title = (payload.get("title") or "").strip()
    if not d:
        raise HTTPException(400, "Укажите дату события")
    try:
        event_date = datetime.strptime(d, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Некорректная дата")
    if not title:
        raise HTTPException(400, "Укажите название события")
    e = CalendarEvent(event_date=event_date, title=title,
                      note=(payload.get("note") or "").strip() or None,
                      color=payload.get("color") or "amber")
    db.add(e)
    db.flush()
    log_activity(db, "calendar_event", e.id, "create",
                 "Добавлено событие календаря: " + title + " (" + d + ")",
                 payload.get("_user"))
    db.commit()
    return {"id": e.id, "date": e.event_date.isoformat(), "title": e.title,
            "note": e.note, "color": e.color}


@router.delete("/events/{event_id}")
def delete_event(event_id: int, db: Session = Depends(get_db)):
    e = db.query(CalendarEvent).get(event_id)
    if not e:
        raise HTTPException(404, "Событие не найдено")
    log_activity(db, "calendar_event", e.id, "delete",
                 "Удалено событие календаря: " + e.title)
    db.delete(e)
    db.commit()
    return {"ok": True}


# ---------- Календарь ----------

@router.get("/calendar")
def calendar(month: str = "", db: Session = Depends(get_db)):
    """Календарь: собрания (красный), сдача в ГЖИ (синий),
    'можно звонить' — через 10 рабочих дней включая дату сдачи (зелёный),
    свои события (оранжевый)."""
    today = date.today()
    if month and len(month) == 7:
        y, m = int(month[:4]), int(month[5:7])
    else:
        y, m = today.year, today.month
    first = date(y, m, 1)
    nxt = date(y + (1 if m == 12 else 0), 1 if m == 12 else m + 1, 1)
    last = nxt - timedelta(days=1)
    window_from = first - timedelta(days=7)
    window_to = last + timedelta(days=7)

    events = {}
    def add(d, kind, label, ref):
        if not d:
            return
        k = d.isoformat()
        events.setdefault(k, {"meeting": [], "gzhi": [], "call": [], "custom": []})[kind].append(
            {"label": label, "ref": ref})

    ms = (db.query(Meeting).filter(Meeting.archived == False,
                                   Meeting.meeting_date >= window_from,
                                   Meeting.meeting_date <= window_to).all())
    gzhi_meetings = (db.query(Meeting).filter(Meeting.archived == False,
                                              Meeting.gzhi_date != None,
                                              Meeting.gzhi_date >= window_from,
                                              Meeting.gzhi_date <= window_to).all())

    for m in ms:
        label = (short_address(m.house.address) if m.house else "") + (": " + m.title if m.title else "")
        add(m.meeting_date, "meeting", label, m.id)
    seen_call = set()
    for m in gzhi_meetings:
        label = "Сдача в ГЖИ: " + (short_address(m.house.address) if m.house else "собрание №" + str(m.id))
        add(m.gzhi_date, "gzhi", label, m.id)
        call = add_business_days(next_business_day(m.gzhi_date), 9)
        if call not in seen_call:
            seen_call.add(call)
            add(call, "call", "Можно звонить (10 р.д. после ГЖИ)", m.id)

    customs = (db.query(CalendarEvent).filter(CalendarEvent.event_date >= window_from,
                                              CalendarEvent.event_date <= window_to).all())
    for e in customs:
        add(e.event_date, "custom", e.title, e.id)

    upcoming = (db.query(Meeting).filter(Meeting.archived == False,
                                         Meeting.status.in_(["scheduled", "preparation"]),
                                         Meeting.meeting_date >= today - timedelta(days=1))
                .order_by(Meeting.meeting_date.asc()).limit(8).all())
    # "в работе": статус in_work, а также все прошедшие собрания без результата
    in_work = (db.query(Meeting).filter(Meeting.archived == False)
               .filter(or_(Meeting.status == "in_work",
                           and_(Meeting.meeting_date < today,
                                Meeting.result == None,
                                Meeting.status.notin_(["canceled", "done", "completed"]))))
               .order_by(Meeting.meeting_date.desc()).limit(8).all())

    def msum(m):
        return {"id": m.id, "date": m.meeting_date.isoformat() if m.meeting_date else None,
                "gzhi_date": m.gzhi_date.isoformat() if m.gzhi_date else None,
                "house": short_address(m.house.address) if m.house else "", "title": m.title,
                "status": m.status, "cost": m.cost_kopecks / 100}

    return {"month": first.isoformat()[:7], "events": events,
            "upcoming": [msum(m) for m in upcoming],
            "in_work": [msum(m) for m in in_work]}


# ---------- Аналитика по заказчикам и сотрудникам ----------

@router.get("/companies-debts")
def companies_debts(db: Session = Depends(get_db)):
    """По каждому заказчику (УК): начислено, получено, долг."""
    companies = {}
    meetings = db.query(Meeting).filter(Meeting.archived == False).all()
    for m in meetings:
        if m.result != "success":
            continue  # в финансах только успешные собрания
        c = m.company or (m.house.company if m.house else None)
        key = c.id if c else 0
        row = companies.setdefault(key, {
            "id": c.id if c else None,
            "name": c.name if c else "Без заказчика",
            "meetings": 0, "accrued": 0, "received": 0})
        row["meetings"] += 1
        row["accrued"] += m.cost_kopecks
        row["received"] += sum(p.amount_kopecks for p in m.payments)
    items = [{"id": r["id"], "name": r["name"], "meetings": r["meetings"],
              "accrued": round(r["accrued"] / 100, 2),
              "received": round(r["received"] / 100, 2),
              "debt": round((r["accrued"] - r["received"]) / 100, 2)}
             for r in companies.values()]
    items.sort(key=lambda x: -x["debt"])
    return {"items": items}


@router.get("/employees-earnings")
def employees_earnings(db: Session = Depends(get_db)):
    """По каждому сотруднику: выплачено, ожидает оплаты, потенциальный заработок
    (если все задачи выполнят и всё оплатят)."""
    employees = {}
    for e in db.query(Employee).all():
        employees[e.id] = {"id": e.id, "name": e.full_name,
                           "paid": 0, "waiting": 0, "potential": 0, "tasks_open": 0}
    for r in db.query(TaskReward).all():
        row = employees.get(r.employee_id)
        if not row:
            continue
        if r.paid:
            row["paid"] += r.amount_kopecks
        else:
            row["potential"] += r.amount_kopecks
            # "ожидает оплаты" только когда в собрании отмечено "принято" в ГЖИ
            if r.task and r.task.status in ("done", "completed") \
                    and r.task.meeting is not None \
                    and r.task.meeting.gzhi_status == "accepted":
                row["waiting"] += r.amount_kopecks
    for t in db.query(Task).filter(Task.status.in_(["not_started", "in_work", "waiting"])).all():
        if t.assignee_id and t.assignee_id in employees:
            employees[t.assignee_id]["tasks_open"] += 1
    items = []
    for row in employees.values():
        row["paid"] = round(row["paid"] / 100, 2)
        row["waiting"] = round(row["waiting"] / 100, 2)
        row["potential"] = round(row["potential"] / 100, 2)
        row["total"] = round(row["paid"] + row["potential"], 2)
        items.append(row)
    items.sort(key=lambda x: -x["total"])
    return {"items": items}


@router.get("")
def dashboard(period: str = "all", date_from: str = "", date_to: str = "",
              limit: int = 10, db: Session = Depends(get_db)):
    limit = max(5, min(int(limit or 10), 100))
    pf, pt = period_bounds(period, date_from, date_to)

    mq = db.query(Meeting).filter(Meeting.archived == False)
    if pf:
        mq = mq.filter(Meeting.meeting_date >= pf)
    if pt:
        mq = mq.filter(Meeting.meeting_date <= pt)
    meetings = mq.all()

    completed = [m for m in meetings if m.result in ("success", "failure")]
    success = [m for m in completed if m.result == "success"]
    failure = [m for m in completed if m.result == "failure"]
    conversion = round(len(success) / len(completed) * 100, 1) if completed else 0

    # финансы: считаем только успешные собрания
    fin = [m for m in meetings if m.result == "success"]
    # потенциально: собрания без отметки (ни успешно, ни неуспешно)
    potential = sum(m.cost_kopecks for m in meetings if m.result is None)
    accrued = sum(m.cost_kopecks for m in fin)
    received = sum(p.amount_kopecks for m in fin for p in m.payments)
    debt = accrued - received

    settings = get_settings(db)
    tax = settings.tax_rate or 0

    today = date.today()
    month_meetings = [m for m in fin if m.meeting_date and m.meeting_date.year == today.year
                      and m.meeting_date.month == today.month]
    month_received = sum(p.amount_kopecks for m in month_meetings for p in m.payments)
    year_meetings = [m for m in fin if m.meeting_date and m.meeting_date.year == today.year]
    year_received = sum(p.amount_kopecks for m in year_meetings for p in m.payments)

    rq = db.query(TaskReward)
    if pf:
        rq = rq.filter(TaskReward.awarded_at >= pf)
    if pt:
        rq = rq.filter(TaskReward.awarded_at <= pt)
    rewards = sum(r.amount_kopecks for r in rq.all())

    houses_total = db.query(House).count()
    houses_active = db.query(House).filter(House.status == "active").count()
    meetings_active = db.query(Meeting).filter(Meeting.archived == False,
                                               Meeting.status.in_(["scheduled", "preparation", "in_work"])).count()
    tasks_open = db.query(Task).filter(Task.status.in_(["not_started", "in_work", "waiting"])).count()

    months = {}
    for m in fin:
        if not m.meeting_date:
            continue
        k = m.meeting_date.strftime("%Y-%m")
        d = months.setdefault(k, {"month": k, "total": 0, "success": 0})
        d["total"] += 1
        if m.result == "success":
            d["success"] += 1
    for k in sorted(months):
        months[k]["received"] = 0
    for m in fin:
        if m.meeting_date:
            k = m.meeting_date.strftime("%Y-%m")
            if k in months:
                months[k]["received"] += sum(p.amount_kopecks for p in m.payments) / 100
    meetings_by_month = [months[k] for k in sorted(months)]

    types = {}
    for m in meetings:
        name = m.type.name if m.type else "Без типа"
        t = types.setdefault(name, {"name": name, "count": 0, "success": 0})
        t["count"] += 1
        if m.result == "success":
            t["success"] += 1

    employees = {}
    for l in db.query(MeetingEmployee).join(Meeting).filter(Meeting.archived == False).all():
        m = l.meeting
        if pf and m.meeting_date and m.meeting_date < pf:
            continue
        if pt and m.meeting_date and m.meeting_date > pt:
            continue
        e = employees.setdefault(l.employee_id, {"id": l.employee_id,
                                                 "name": l.employee.full_name if l.employee else "?",
                                                 "meetings": 0, "success": 0})
        e["meetings"] += 1
        if m.result == "success":
            e["success"] += 1
    employee_stats = sorted(employees.values(), key=lambda x: -x["meetings"])

    companies = {}
    for m in fin:
        name = (m.company.name if m.company else (m.house.company.name if m.house and m.house.company else "Без УК"))
        c = companies.setdefault(name, {"name": name, "count": 0, "accrued": 0})
        c["count"] += 1
        c["accrued"] += m.cost_kopecks / 100

    logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(limit).all()

    return {
        "period": period,
        "recent_limit": limit,
        "stats": {
            "meetings_total": len(meetings),
            "meetings_success": len(success),
            "meetings_failure": len(failure),
            "conversion": conversion,
            "houses_total": houses_total,
            "houses_active": houses_active,
            "meetings_active": meetings_active,
            "tasks_open": tasks_open,
            "accrued": accrued / 100,
            "received": received / 100,
            "debt": debt / 100,
            "month_earnings": month_received / 100,
            "year_earnings": year_received / 100,
            "rewards": rewards / 100,
            "potential": potential / 100,
            "net": (received - rewards) / 100,
            "tax_rate": tax,
        },
        "charts": {
            "meetings_by_month": meetings_by_month,
            "meeting_types": list(types.values()),
            "employees": employee_stats,
            "companies": list(companies.values()),
        },
        "recent": [{"id": l.id, "entity": l.entity_type, "action": l.action,
                    "description": l.description, "user": l.user_name,
                    "created": l.created_at.isoformat()} for l in logs],
    }
