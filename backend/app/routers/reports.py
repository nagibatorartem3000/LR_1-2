import io
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import (Meeting, House, Task, Payment, TaskReward, Employee,
                      ManagementCompany, MeetingEmployee, MeetingComment)

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _xlsx(sheets):
    """sheets: [(название, [[заголовки], [строка], ...]), ...] -> StreamingResponse xlsx."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    wb.remove(wb.active)
    head_fill = PatternFill("solid", fgColor="1D4ED8")
    head_font = Font(color="FFFFFF", bold=True)
    for name, rows in sheets:
        ws = wb.create_sheet(title=name[:31])
        for r_i, row in enumerate(rows, 1):
            for c_i, val in enumerate(row, 1):
                cell = ws.cell(row=r_i, column=c_i, value=val)
                if r_i == 1 and rows and r_i == 1:
                    cell.fill = head_fill
                    cell.font = head_font
                    cell.alignment = Alignment(horizontal="center")
        # ширины столбцов
        if rows:
            for c_i in range(1, len(rows[0]) + 1):
                width = max((len(str(row[c_i - 1])) if c_i - 1 < len(row) and row[c_i - 1] is not None else 0)
                            for row in rows[:200]) + 2
                ws.column_dimensions[get_column_letter(c_i)].width = min(max(width, 10), 60)
            ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": "attachment; filename=report.xlsx"})


def _mrow(m: Meeting):
    received = sum(p.amount_kopecks for p in m.payments)
    return [m.id, m.meeting_date.isoformat() if m.meeting_date else "",
            m.meeting_time or "", m.title or "",
            m.house.address if m.house else "",
            m.company.name if m.company else (m.house.company.name if m.house and m.house.company else ""),
            m.type.name if m.type else "",
            m.cost_kopecks / 100, received / 100, (m.cost_kopecks - received) / 100,
            m.gzhi_date.isoformat() if m.gzhi_date else "",
            ("успешное" if m.result == "success" else "неуспешное") if m.result else "",
            ", ".join(l.employee.full_name for l in m.employees)]


M_HEADERS = ["№", "Дата", "Время", "Название", "Дом", "Заказчик", "Тип",
             "Стоимость, ₽", "Оплачено, ₽", "Долг, ₽", "Сдача в ГЖИ", "Результат", "Сотрудники"]


def _period_meetings(db, date_from, date_to):
    q = db.query(Meeting).filter(Meeting.archived == False)
    if date_from:
        q = q.filter(Meeting.meeting_date >= datetime.strptime(date_from, "%Y-%m-%d").date())
    if date_to:
        q = q.filter(Meeting.meeting_date <= datetime.strptime(date_to, "%Y-%m-%d").date())
    return q.order_by(Meeting.meeting_date).all()


def _summary_sheet(db, meetings, title):
    fin = [m for m in meetings if m.result != "failure"]  # неуспешные в деньгах не участвуют
    accrued = sum(m.cost_kopecks for m in fin)
    received = sum(p.amount_kopecks for m in fin for p in m.payments)
    rows = [[title], [],
            ["Всего собраний", len(meetings)],
            ["Начислено, ₽", accrued / 100],
            ["Получено, ₽", received / 100],
            ["Долг, ₽", (accrued - received) / 100],
            ["Успешных", sum(1 for m in meetings if m.result == "success")],
            ["Неуспешных", sum(1 for m in meetings if m.result == "failure")], []]
    rows.append(["По заказчикам", "Собраний", "Начислено, ₽", "Получено, ₽", "Долг, ₽"])
    comp = {}
    for m in fin:
        c = m.company or (m.house.company if m.house else None)
        key = c.name if c else "Без заказчика"
        d = comp.setdefault(key, [0, 0, 0])
        d[0] += 1
        d[1] += m.cost_kopecks
        d[2] += sum(p.amount_kopecks for p in m.payments)
    for name, (cnt, acc, rec) in sorted(comp.items()):
        rows.append([name, cnt, acc / 100, rec / 100, (acc - rec) / 100])
    rows.append([])
    rows.append(["По сотрудникам", "Вознаграждение выплачено, ₽", "Ожидает выплаты, ₽"])
    emp = {}
    good_ids = [m.id for m in fin] or [0]
    for r in db.query(TaskReward).join(Task).filter(Task.meeting_id.in_(good_ids)).all():
        d = emp.setdefault(r.employee.full_name if r.employee else "?", [0, 0])
        if r.paid:
            d[0] += r.amount_kopecks
        else:
            d[1] += r.amount_kopecks
    for name, (paid, wait) in sorted(emp.items()):
        rows.append([name, paid / 100, wait / 100])
    return rows


@router.get("/period")
def report_period(date_from: str = "", date_to: str = "", db: Session = Depends(get_db)):
    meetings = _period_meetings(db, date_from, date_to)
    title = "Отчёт за период " + (date_from or "начало") + " — " + (date_to or date.today().isoformat())
    return _xlsx([
        ("Сводка", _summary_sheet(db, meetings, title)),
        ("Собрания", [M_HEADERS] + [_mrow(m) for m in meetings]),
    ])


@router.get("/meetings")
def report_selected(ids: str = "", db: Session = Depends(get_db)):
    id_list = [int(x) for x in ids.split(",") if x.strip().isdigit()]
    if not id_list:
        raise HTTPException(400, "Не выбраны собрания")
    meetings = db.query(Meeting).filter(Meeting.id.in_(id_list)).order_by(Meeting.meeting_date).all()
    return _xlsx([
        ("Сводка", _summary_sheet(db, meetings, "Отчёт по выбранным собраниям (" + str(len(meetings)) + ")")),
        ("Собрания", [M_HEADERS] + [_mrow(m) for m in meetings]),
    ])


@router.get("/meeting/{meeting_id}")
def report_meeting(meeting_id: int, db: Session = Depends(get_db)):
    m = db.query(Meeting).get(meeting_id)
    if not m:
        raise HTTPException(404, "Собрание не найдено")
    received = sum(p.amount_kopecks for p in m.payments)
    info = [
        ["Отчёт по собранию"],
        [],
        ["№", m.id],
        ["Название", m.title or ""],
        ["Дата", m.meeting_date.isoformat() if m.meeting_date else ""],
        ["Время", m.meeting_time or ""],
        ["Дом", m.house.address if m.house else ""],
        ["Заказчик", m.company.name if m.company else ""],
        ["Тип", m.type.name if m.type else ""],
        ["Статус", m.status],
        ["Результат", ("успешное" if m.result == "success" else "неуспешное") if m.result else ""],
        ["Сдача в ГЖИ", m.gzhi_date.isoformat() if m.gzhi_date else ""],
        ["Стоимость, ₽", m.cost_kopecks / 100],
        ["Оплачено, ₽", received / 100],
        ["Долг, ₽", (m.cost_kopecks - received) / 100],
        [],
        ["Сотрудники"],
    ]
    for l in m.employees:
        info.append([l.employee.full_name if l.employee else "", l.role or ""])
    info.append([])
    info.append(["Платежи"])
    info.append(["Дата", "Сумма, ₽", "Комментарий"])
    for p in m.payments:
        info.append([p.paid_at.isoformat(), p.amount_kopecks / 100, p.comment or ""])
    info.append([])
    info.append(["Задачи"])
    info.append(["Задача", "Статус", "Исполнитель", "Вознаграждение, ₽"])
    for t in db.query(Task).filter(Task.meeting_id == m.id).all():
        info.append([t.title, t.status, t.assignee.full_name if t.assignee else "",
                     t.reward_kopecks / 100])
    info.append([])
    info.append(["Комментарии"])
    info.append(["Дата", "Автор", "Текст"])
    for c in db.query(MeetingComment).filter(MeetingComment.meeting_id == m.id).order_by(MeetingComment.created_at).all():
        info.append([c.created_at.isoformat() if c.created_at else "", c.author or "", c.text])
    return _xlsx([("Собрание", info)])


@router.get("/company/{company_id}")
def report_company(company_id: int, date_from: str = "", date_to: str = "",
                   db: Session = Depends(get_db)):
    c = db.query(ManagementCompany).get(company_id)
    if not c:
        raise HTTPException(404, "Заказчик не найден")
    q = db.query(Meeting).filter(Meeting.archived == False, Meeting.company_id == c.id)
    if date_from:
        q = q.filter(Meeting.meeting_date >= datetime.strptime(date_from, "%Y-%m-%d").date())
    if date_to:
        q = q.filter(Meeting.meeting_date <= datetime.strptime(date_to, "%Y-%m-%d").date())
    meetings = q.order_by(Meeting.meeting_date).all()
    title = "Отчёт по заказчику: " + c.name
    return _xlsx([
        ("Сводка", _summary_sheet(db, meetings, title)),
        ("Собрания", [M_HEADERS] + [_mrow(m) for m in meetings]),
    ])
