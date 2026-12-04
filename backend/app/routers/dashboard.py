from datetime import date, datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..models import (Meeting, House, Task, Employee, Payment, TaskReward,
                      ActivityLog, ManagementCompany, MeetingEmployee)
from ..utils import get_settings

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


def month_key(d):
    return d.strftime("%Y-%m")


@router.get("")
def dashboard(period: str = "all", date_from: str = "", date_to: str = "",
              db: Session = Depends(get_db)):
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

    accrued = sum(m.cost_kopecks for m in meetings)
    received = sum(p.amount_kopecks for m in meetings for p in m.payments)
    debt = accrued - received

    settings = get_settings(db)
    tax = settings.tax_rate or 0

    today = date.today()
    month_meetings = [m for m in meetings if m.meeting_date and m.meeting_date.year == today.year
                      and m.meeting_date.month == today.month]
    month_received = sum(p.amount_kopecks for m in month_meetings for p in m.payments)
    year_meetings = [m for m in meetings if m.meeting_date and m.meeting_date.year == today.year]
    year_received = sum(p.amount_kopecks for m in year_meetings for p in m.payments)

    # вознаграждения по задачам, завершённым в периоде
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

    # --- графики ---
    months = {}
    for m in meetings:
        if not m.meeting_date:
            continue
        k = m.meeting_date.strftime("%Y-%m")
        d = months.setdefault(k, {"month": k, "total": 0, "success": 0})
        d["total"] += 1
        if m.result == "success":
            d["success"] += 1
    for k in sorted(months):
        months[k]["received"] = 0
    for m in meetings:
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
    for m in meetings:
        name = (m.company.name if m.company else (m.house.company.name if m.house and m.house.company else "Без УК"))
        c = companies.setdefault(name, {"name": name, "count": 0, "accrued": 0})
        c["count"] += 1
        c["accrued"] += m.cost_kopecks / 100

    logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(12).all()

    return {
        "period": period,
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
