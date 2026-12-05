import io
from datetime import datetime
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from sqlalchemy.orm import Session
from openpyxl import load_workbook
from ..database import get_db
from ..models import House, ManagementCompany
from ..utils import log_activity

router = APIRouter(prefix="/api/import", tags=["import"])

# Возможные сопоставления: поле приложения -> список вариантов заголовков Excel
FIELD_ALIASES = {
    "external_id": ["id", "код", "№", "номер", "external_id", "унн", "идентификатор"],
    "address": ["адрес", "адрес дома", "объект", "наименование объекта", "дом"],
    "company_name": ["ук", "заказчик", "управляющая компания", "уо", "организация", "управляющая организация"],
    "area": ["площадь", "общая площадь", "площадь м2", "s"],
    "apartments": ["квартир", "кол-во квартир", "количество квартир", "квартиры"],
    "floors": ["этажей", "кол-во этажей", "количество этажей", "этажи", "этажность"],
    "management_type": ["способ управления", "тип управления", "форма управления"],
    "phone": ["телефон", "тел", "номер телефона", "контактный телефон"],
    "comment": ["комментарий", "примечание", "заметки", "дополнительно"],
}
REQUIRED_FIELDS = ["address"]
INT_FIELDS = {"apartments", "floors"}
FLOAT_FIELDS = {"area"}


HOUSE_FIELDS_OK = {"external_id", "address", "area", "apartments", "floors",
                   "management_type", "phone", "comment"}


def _norm(s):
    return str(s or "").strip().lower().replace("\n", " ").replace("  ", " ")


@router.post("/preview")
async def preview(file: UploadFile = File(...)):
    try:
        data = await file.read()
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:
        raise HTTPException(400, "Не удалось прочитать файл. Поддерживаются .xlsx и .xlsm")
    sheets = []
    for name in wb.sheetnames:
        ws = wb[name]
        rows = []
        for i, row in enumerate(ws.iter_rows(values_only=True)):
            rows.append(["" if v is None else str(v) for v in row])
            if i >= 9:
                break
        sheets.append({"name": name, "preview": rows,
                       "max_row": ws.max_row, "max_col": ws.max_column})
    return {"file_name": file.filename, "sheets": sheets}


@router.post("/map")
async def auto_map(file: UploadFile = File(...), sheet: str = Form(...)):
    """Автоматически сопоставляет заголовки листа полям приложения."""
    data = await file.read()
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    if sheet not in wb.sheetnames:
        raise HTTPException(400, "Лист не найден: " + sheet)
    ws = wb[sheet]
    header = next(ws.iter_rows(values_only=True))
    mapping = {}
    for col_idx, title in enumerate(header):
        t = _norm(title)
        if not t:
            continue
        for field, aliases in FIELD_ALIASES.items():
            if field in mapping:
                continue
            if t in aliases or any(a in t for a in aliases if len(a) > 3):
                mapping[field] = col_idx
                break
    missing = [f for f in REQUIRED_FIELDS if f not in mapping]
    return {"mapping": mapping, "header": ["" if v is None else str(v) for v in header],
            "missing_required": missing}


@router.post("/run")
async def run_import(file: UploadFile = File(...), sheet: str = Form(...),
                     mapping: str = Form(...), mode: str = Form("add"),
                     dry_run: bool = Form(False), db: Session = Depends(get_db)):
    """mode: add - только новые; update - обновить существующие; skip - пропускать дубликаты.
    dry_run=True - только проверка без записи."""
    import json
    from ..utils import parse_date
    try:
        m = {k: int(v) for k, v in json.loads(mapping).items()}
    except Exception:
        raise HTTPException(400, "Некорректное сопоставление столбцов")
    if "address" not in m:
        raise HTTPException(400, "Столбец с адресом обязателен")

    data = await file.read()
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    if sheet not in wb.sheetnames:
        raise HTTPException(400, "Лист не найден: " + sheet)
    ws = wb[sheet]
    it = ws.iter_rows(values_only=True)
    next(it, None)  # пропустить заголовок

    created, updated, skipped, errors = 0, 0, 0, []
    seen_addresses = set()
    row_num = 1
    for row in it:
        row_num += 1
        def cell(field):
            idx = m.get(field)
            if idx is None or idx >= len(row):
                return None
            v = row[idx]
            return None if v is None else str(v).strip()
        address = cell("address")
        if not address:
            errors.append({"row": row_num, "error": "Пустой адрес — строка пропущена"})
            continue
        if address in seen_addresses:
            skipped += 1
            errors.append({"row": row_num, "error": "Дубликат адреса внутри файла: " + address})
            continue
        seen_addresses.add(address)
        existing = None
        ext = cell("external_id")
        if ext:
            existing = db.query(House).filter(House.external_id == ext).first()
        if not existing:
            existing = db.query(House).filter(House.address == address).first()
        values = {"external_id": ext, "address": address,
                  "phone": cell("phone"), "comment": cell("comment")}
        mt = cell("management_type")
        if mt:
            values["management_type"] = mt
        for f in INT_FIELDS:
            v = cell(f)
            if v:
                try:
                    values[f] = int(float(v.replace(",", ".")))
                except ValueError:
                    errors.append({"row": row_num, "error": "Некорректное число в поле " + f + ": " + v})
        for f in FLOAT_FIELDS:
            v = cell(f)
            if v:
                try:
                    values[f] = float(v.replace(",", ".").replace(" ", ""))
                except ValueError:
                    errors.append({"row": row_num, "error": "Некорректное число в поле " + f + ": " + v})
        company_name = cell("company_name")
        if existing:
            if mode == "add":
                skipped += 1
            elif mode == "skip":
                skipped += 1
            elif mode == "update":
                if not dry_run:
                    for k, v in values.items():
                        if v not in (None, "") and k in HOUSE_FIELDS_OK:
                            setattr(existing, k, v)
                    if company_name:
                        c = db.query(ManagementCompany).filter(ManagementCompany.name == company_name).first()
                        if not c:
                            c = ManagementCompany(name=company_name); db.add(c); db.flush()
                        existing.company_id = c.id
                updated += 1
        else:
            if mode == "update":
                skipped += 1
                continue
            if not dry_run:
                h = House(status="potential", **{k: v for k, v in values.items()
                                                 if k in HOUSE_FIELDS_OK})
                if company_name:
                    c = db.query(ManagementCompany).filter(ManagementCompany.name == company_name).first()
                    if not c:
                        c = ManagementCompany(name=company_name); db.add(c); db.flush()
                    h.company_id = c.id
                db.add(h)
            created += 1
    if not dry_run:
        db.commit()
        log_activity(db, "house", None, "import",
                     "Импорт Excel: файл " + (file.filename or "?") + ", добавлено " + str(created)
                     + ", обновлено " + str(updated) + ", пропущено " + str(skipped)
                     + ", ошибок " + str(len(errors)))
        db.commit()
    return {"created": created, "updated": updated, "skipped": skipped,
            "errors": errors[:100], "errors_total": len(errors), "dry_run": dry_run}
