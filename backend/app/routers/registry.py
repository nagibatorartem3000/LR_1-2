import re
import io
import difflib
from fastapi import APIRouter, Depends, HTTPException, Body, UploadFile, File, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import House, ApartmentRegistry
from ..utils import log_activity

router = APIRouter(prefix="/api/houses", tags=["registry"])


# ---------- Реестр квартир (ручной ввод) ----------

@router.get("/{house_id}/registry")
def get_registry(house_id: int, db: Session = Depends(get_db)):
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    rows = (db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id)
            .order_by(ApartmentRegistry.apartment).all())
    return {"items": [{"id": r.id, "apartment": r.apartment, "area": r.area,
                       "ownership_type": r.ownership_type, "owner_number": r.owner_number}
                      for r in rows]}


@router.post("/{house_id}/registry")
def add_rows(house_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    """Добавление строк реестра: rows: [{apartment, area, ownership_type, owner_number}]."""
    h = db.query(House).get(house_id)
    if not h:
        raise HTTPException(404, "Дом не найден")
    rows = payload.get("rows") or []
    if not rows:
        raise HTTPException(400, "Не переданы строки реестра")
    added = 0
    for row in rows:
        apt = str(row.get("apartment") or "").strip()
        if not apt:
            continue
        db.add(ApartmentRegistry(house_id=house_id, apartment=apt,
                                 area=row.get("area") or None,
                                 ownership_type=row.get("ownership_type") or None,
                                 owner_number=row.get("owner_number") or None))
        added += 1
    log_activity(db, "house", house_id, "update",
                 "В реестр дома добавлено квартир: " + str(added))
    db.commit()
    return {"ok": True, "added": added}


@router.put("/registry/{row_id}")
def update_row(row_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    r = db.query(ApartmentRegistry).get(row_id)
    if not r:
        raise HTTPException(404, "Строка реестра не найдена")
    for f in ("apartment", "ownership_type", "owner_number"):
        if f in payload:
            setattr(r, f, payload[f])
    if "area" in payload:
        r.area = payload["area"] or None
    db.commit()
    return {"ok": True}


@router.delete("/registry/{row_id}")
def delete_row(row_id: int, db: Session = Depends(get_db)):
    r = db.query(ApartmentRegistry).get(row_id)
    if not r:
        raise HTTPException(404, "Строка реестра не найдена")
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.delete("/{house_id}/registry")
def clear_registry(house_id: int, db: Session = Depends(get_db)):
    n = db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id).count()
    db.query(ApartmentRegistry).filter(ApartmentRegistry.house_id == house_id).delete()
    log_activity(db, "house", house_id, "update", "Реестр дома очищен (строк: " + str(n) + ")")
    db.commit()
    return {"ok": True, "deleted": n}


# ---------- Импорт реестра из Excel с сопоставлением адресов ----------

STREET_WORDS = {"улица", "ул", "проспект", "просп", "пр", "пр-кт", "пр-т", "шоссе", "ш",
                "переулок", "пер", "бульвар", "бул", "б-р", "микрорайон", "мкр", "мкрн",
                "проезд", "набережная", "наб", "площадь", "пл", "дом", "д", "корпус",
                "корп", "к", "строение", "стр", "лит", "литера", "владение", "вл"}

TOKEN_RE = re.compile(r"[0-9]+(?:[а-яё])?")


def norm_addr(s):
    s = str(s or "").lower().replace("ё", "е")
    s = re.sub(r"[^a-z0-9а-я\s]", " ", s)
    words = [w for w in s.split() if w and w not in STREET_WORDS]
    return " ".join(words)


def addr_tokens(s):
    return set(TOKEN_RE.findall(norm_addr(s)))


def match_score(excel_addr, house_addr):
    a, b = norm_addr(excel_addr), norm_addr(house_addr)
    if not a or not b:
        return 0.0
    ratio = difflib.SequenceMatcher(None, a, b).ratio()
    ta, tb = addr_tokens(excel_addr), addr_tokens(house_addr)
    boost = 0.0
    if ta and tb:
        inter = len(ta & tb)
        if inter == len(ta) == len(tb):
            boost = 0.25  # номер дома совпал полностью
        elif inter:
            boost = 0.10
    return min(1.0, ratio + boost)


HEADER_MAP = {
    "address": ["адрес", "адрес объекта", "адрес мкд", "объект", "местоположение", "дом", "адрес дома"],
    "apartment": ["квартира", "кв", "номер квартиры", "помещение", "номер помещения"],
    "area": ["площадь", "общая площадь", "площадь помещения", "площадь кв м", "площадь, кв.м", "площадь кв.м"],
    "ownership_type": ["вид собственности", "собственность", "форма собственности", "тип собственности"],
    "owner_number": ["номер свидетельства", "свидетельство", "номер собственности",
                     "номер документа", "номер регистрации", "кадастровый номер"],
}


def find_col(headers, names):
    norm_headers = [(i, norm_addr(h)) for i, h in enumerate(headers)]
    for name in names:
        n = norm_addr(name)
        for i, nh in norm_headers:
            if nh and (nh == n or n in nh or nh in n):
                return i
    return None


def parse_xlsx(content: bytes):
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
    ws = wb.active
    rows = [[("" if c is None else c) for c in row] for row in ws.iter_rows(values_only=True)]
    wb.close()
    return rows


@router.post("/registry/import/preview")
async def registry_import_preview(file: UploadFile = File(...),
                                  house_id: str = Query(""),
                                  db: Session = Depends(get_db)):
    """Предпросмотр импорта реестра: разбор Excel и сопоставление адресов с домами."""
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(400, "Поддерживаются только файлы .xlsx")
    content = await file.read()
    try:
        raw_rows = parse_xlsx(content)
    except Exception:
        raise HTTPException(400, "Не удалось прочитать Excel-файл. Проверьте, что это .xlsx без пароля.")
    raw_rows = [r for r in raw_rows if any(str(c).strip() for c in r)]
    if not raw_rows:
        raise HTTPException(400, "Файл пустой")
    # ищем строку заголовков: первую, где есть колонка адреса и квартира
    header_idx, cols = None, {}
    for i, r in enumerate(raw_rows[:20]):
        headers = [str(c).strip() if c is not None else "" for c in r]
        c_addr = find_col(headers, HEADER_MAP["address"])
        c_apt = find_col(headers, HEADER_MAP["apartment"])
        if c_addr is not None and c_apt is not None:
            header_idx = i
            cols = {"address": c_addr, "apartment": c_apt,
                    "area": find_col(headers, HEADER_MAP["area"]),
                    "ownership_type": find_col(headers, HEADER_MAP["ownership_type"]),
                    "owner_number": find_col(headers, HEADER_MAP["owner_number"])}
            break
    if header_idx is None:
        raise HTTPException(400, "Не найдены заголовки: нужны колонки адреса и квартиры")
    headers = [str(c).strip() if c is not None else "" for c in raw_rows[header_idx]]
    houses = db.query(House).filter(House.status != "archived").all()
    fixed_house = None
    if house_id:
        fixed_house = db.query(House).get(int(house_id))
    rows = []
    matched = unmatched = 0
    for r in raw_rows[header_idx + 1:]:
        addr = str(r[cols["address"]]).strip() if cols["address"] < len(r) and r[cols["address"]] else ""
        apt = str(r[cols["apartment"]]).strip() if cols["apartment"] < len(r) and r[cols["apartment"]] else ""
        if not addr and not apt:
            continue
        area = None
        if cols["area"] is not None and cols["area"] < len(r):
            try:
                area = float(str(r[cols["area"]]).replace(",", ".").strip()) if str(r[cols["area"]]).strip() else None
            except ValueError:
                area = None
        own = str(r[cols["ownership_type"]]).strip() if cols["ownership_type"] is not None and cols["ownership_type"] < len(r) and r[cols["ownership_type"]] else ""
        onum = str(r[cols["owner_number"]]).strip() if cols["owner_number"] is not None and cols["owner_number"] < len(r) and r[cols["owner_number"]] else ""
        best, best_score = None, 0.0
        if fixed_house:
            best, best_score = fixed_house, 1.0
        else:
            for h in houses:
                sc = match_score(addr, h.address)
                if sc > best_score:
                    best, best_score = h, sc
        if best and best_score >= 0.5:
            matched += 1
            status = "matched"
        else:
            unmatched += 1
            status = "unmatched"
        rows.append({"row": len(rows) + 1, "excel_address": addr, "apartment": apt,
                     "area": area, "ownership_type": own, "owner_number": onum,
                     "house_id": best.id if best else None,
                     "house_address": best.address if best else "",
                     "score": round(best_score, 2), "status": status})
    return {"headers": headers, "columns": cols, "total": len(rows),
            "matched": matched, "unmatched": unmatched, "rows": rows}


@router.post("/registry/import/apply")
def registry_import_apply(payload: dict = Body(...), db: Session = Depends(get_db)):
    """Импорт подтверждённых строк: rows: [{house_id, apartment, area, ownership_type, owner_number}]."""
    rows = payload.get("rows") or []
    if not rows:
        raise HTTPException(400, "Не переданы строки для импорта")
    added = skipped = no_house = 0
    errors = []
    for i, row in enumerate(rows):
        hid = row.get("house_id")
        apt = str(row.get("apartment") or "").strip()
        if not apt:
            skipped += 1
            errors.append("Строка " + str(i + 1) + ": не заполнена квартира")
            continue
        if not hid:
            no_house += 1
            continue
        exists = (db.query(ApartmentRegistry)
                  .filter(ApartmentRegistry.house_id == int(hid),
                          ApartmentRegistry.apartment == apt).first())
        if exists:
            skipped += 1
            continue
        db.add(ApartmentRegistry(house_id=int(hid), apartment=apt,
                                 area=row.get("area") or None,
                                 ownership_type=row.get("ownership_type") or None,
                                 owner_number=row.get("owner_number") or None))
        added += 1
    log_activity(db, "house", None, "update",
                 "Импорт реестра из Excel: добавлено " + str(added) +
                 ", пропущено (дубликаты/пустые) " + str(skipped) +
                 ", без дома " + str(no_house))
    db.commit()
    return {"added": added, "skipped": skipped, "no_house": no_house, "errors": errors}
