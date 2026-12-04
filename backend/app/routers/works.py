from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import WorkType, Meeting, Task, TaskReward, Employee
from ..utils import log_activity, rub_to_kop

router = APIRouter(prefix="/api/works", tags=["works"])


@router.get("/types")
def list_work_types(db: Session = Depends(get_db)):
    return {"items": [{"id": w.id, "name": w.name, "percent": w.percent, "comment": w.comment}
                      for w in db.query(WorkType).order_by(WorkType.name).all()]}


@router.post("/types")
def create_work_type(payload: dict = Body(...), db: Session = Depends(get_db)):
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "Обязательное поле не заполнено: Название работы")
    try:
        percent = float(payload.get("percent") or 0)
    except ValueError:
        raise HTTPException(400, "Некорректный процент")
    w = WorkType(name=name, percent=percent, comment=payload.get("comment"))
    db.add(w)
    db.flush()
    log_activity(db, "work", w.id, "create", "Добавлен вид работы: " + name + " (" + str(percent) + "%)")
    db.commit()
    return {"id": w.id}


@router.put("/types/{work_id}")
def update_work_type(work_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    w = db.query(WorkType).get(work_id)
    if not w:
        raise HTTPException(404, "Вид работы не найден")
    if "name" in payload and payload["name"]:
        w.name = payload["name"]
    if "percent" in payload:
        w.percent = float(payload["percent"])
    if "comment" in payload:
        w.comment = payload["comment"]
    log_activity(db, "work", w.id, "update", "Изменён вид работы: " + w.name)
    db.commit()
    return {"ok": True}


@router.delete("/types/{work_id}")
def delete_work_type(work_id: int, db: Session = Depends(get_db)):
    w = db.query(WorkType).get(work_id)
    if not w:
        raise HTTPException(404, "Вид работы не найден")
    db.delete(w)
    log_activity(db, "work", work_id, "delete", "Удалён вид работы: " + w.name)
    db.commit()
    return {"ok": True}


@router.post("/apply")
def apply_works(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Массовое создание задач по нескольким собраниям.

    payload: work_type_ids: [..], meeting_ids: [..], employee_id (необязательно),
             override_employee: bool — назначить одного исполнителя на все задачи
    Вознаграждение задачи = процент вида работы от стоимости собрания.
    """
    work_ids = payload.get("work_type_ids") or []
    meeting_ids = payload.get("meeting_ids") or []
    if not work_ids or not meeting_ids:
        raise HTTPException(400, "Выберите хотя бы один вид работы и одно собрание")
    works = {w.id: w for w in db.query(WorkType).filter(WorkType.id.in_(work_ids)).all()}
    meetings = {m.id: m for m in db.query(Meeting).filter(Meeting.id.in_(meeting_ids)).all()}
    if not works or not meetings:
        raise HTTPException(400, "Выбранные работы или собрания не найдены")

    emp_id = int(payload["employee_id"]) if payload.get("employee_id") else None
    override = bool(payload.get("override_employee"))
    emp = db.query(Employee).get(emp_id) if emp_id else None
    if emp_id and not emp:
        raise HTTPException(400, "Сотрудник не найден")

    created = 0
    user = payload.get("_user") or "Администратор"
    for mid, m in meetings.items():
        for wid, w in works.items():
            title = w.name + " (собрание №" + str(m.id) + ")"
            dup = (db.query(Task)
                   .filter(Task.meeting_id == mid, Task.title == title, Task.status != "canceled")
                   .first())
            if dup:
                continue  # не создаём дубликаты одной и той же работы по собранию
            assignee = m.responsible_id if (m.responsible_id and not override) else None
            if override and emp:
                assignee = emp.id
            reward = int(round(m.cost_kopecks * (w.percent or 0) / 100.0))
            t = Task(title=title, house_id=m.house_id, meeting_id=mid,
                     assignee_id=assignee, reward_kopecks=reward,
                     priority="normal", created_by=user,
                     description="Массовое назначение: вид работы '" + w.name
                                 + "' (" + str(w.percent) + "% от стоимости собрания)")
            db.add(t)
            db.flush()
            created += 1
            log_activity(db, "task", t.id, "create",
                         "Массово создана задача: " + title
                         + ". Вознаграждение: " + str(reward / 100) + " руб."
                         + (", исполнитель: " + emp.full_name if emp else ""), user)
    db.commit()
    return {"created": created}
