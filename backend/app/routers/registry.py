import re
import io
import difflib
from fastapi import APIRouter, Depends, HTTPException, Body, UploadFile, File, Query, Form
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


@router.post("/{house_id}/registry/bulk-delete")
def bulk_delete_registry_rows(house_id: int, payload: dict = Body(...), db: Session = Depends(get_db)):
    """Удалить выбранные строки реестра: {ids: [...]}."""
    ids = []
    for i in (payload.get("ids") or []):
        try:
            ids.append(int(i))
        except (TypeError, ValueError):
            pass
    if not ids:
        raise HTTPException(400, "Не выбраны строки")
    n = (db.query(ApartmentRegistry)
         .filter(ApartmentRegistry.house_id == house_id, ApartmentRegistry.id.in_(ids))
         .delete(synchronize_session=False))
    log_activity(db, "house", house_id, "update",
                 "Из реестра дома удалено строк: " + str(n))
    db.commit()
    return {"ok": True, "deleted": n}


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


def match_best(excel_addr, norm_houses):
    """Поиск дома: кандидаты обязаны иметь пересечение по номеру дома."""
    ta = addr_tokens(excel_addr)
    if not ta:
        return None, 0.0
    candidates = [x for x in norm_houses if x["tokens"] & ta]
    if not candidates:
        return None, 0.0
    best, best_score = None, 0.0
    for x in candidates:
        sc = match_score(excel_addr, x["address"])
        if sc > best_score:
            best, best_score = x["house"], sc
    return best, best_score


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
                                  house_id: str = Form(""),
                                  fixed: str = Form(""),
                                  mapping: str = Form(""),
                                  multi: str = Form(""),
                                  db: Session = Depends(get_db)):
    """Предпросмотр импорта реестра: разбор Excel и сопоставление адресов с домами.

    mapping - JSON вида {"header_row": 0, "address": 0, "apartment": 1, "area": 2,
    "ownership_type": 3, "owner_number": 4} (индексы столбцов, null если не задан).
    Если mapping не передан, столбцы определяются автоматически.
    multi=1 - в файле реестры нескольких домов идут подряд: строка с адресом
    (без квартиры) начинает блок нового дома, строки с квартирами относятся
    к текущему дому до следующей строки с адресом."""
    import json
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

    user_map = None
    if mapping:
        try:
            user_map = json.loads(mapping)
        except Exception:
            raise HTTPException(400, "Некорректное сопоставление столбцов")

    # строка заголовков: первая, где есть адрес и квартира (или заданная пользователем)
    header_idx, cols = None, {}
    if user_map is not None and user_map.get("header_row") is not None:
        header_idx = int(user_map["header_row"])
        if header_idx < 0 or header_idx >= len(raw_rows):
            raise HTTPException(400, "Указанная строка заголовков не найдена в файле")
        cols = {"address": user_map.get("address"), "apartment": user_map.get("apartment"),
                "area": user_map.get("area"), "ownership_type": user_map.get("ownership_type"),
                "owner_number": user_map.get("owner_number")}
        if cols["apartment"] is None:
            raise HTTPException(400, "Укажите столбец с номером квартиры")
    else:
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
            # не удалось автоматически — отдаём первые строки, чтобы пользователь сопоставил вручную
            sample = [[str(c) if c is not None else "" for c in r] for r in raw_rows[:12]]
            return {"headers": [], "header_row": None, "columns": {}, "total": 0,
                    "matched": 0, "unmatched": 0, "rows": [], "needs_mapping": True,
                    "sample": sample, "max_col": max(len(r) for r in raw_rows[:50])}

    headers = [str(c).strip() if c is not None else "" for c in raw_rows[header_idx]]
    houses_db = db.query(House).filter(House.status != "archived").all()
    norm_houses = [{"house": h, "address": h.address, "tokens": addr_tokens(h.address)}
                   for h in houses_db]
    fixed_house = None
    if house_id and fixed in ("1", "true", "yes"):
        # привязывать все строки к этому дому только по явной галочке
        fixed_house = db.query(House).get(int(house_id))
    fixed_overridden = False
    if fixed_house is not None and cols.get("address") is not None:
        # если в файле больше одного адреса — ищем дома автоматически
        seen_addr = set()
        for r in raw_rows[header_idx + 1:]:
            if cols["address"] < len(r) and r[cols["address"]] is not None:
                v = str(r[cols["address"]]).strip()
                if v:
                    seen_addr.add(v)
            if len(seen_addr) > 1:
                break
        if len(seen_addr) > 1:
            fixed_house = None
            fixed_overridden = True
    is_multi = multi in ("1", "true", "yes")
    if is_multi:
        def _gci(row, ci):
            if ci is None or ci >= len(row) or row[ci] is None:
                return ""
            return str(row[ci]).strip()
        has_block_rows = any(
            _gci(r, cols["address"]) and not _gci(r, cols["apartment"])
            for r in raw_rows[header_idx + 1:])
        if not has_block_rows:
            is_multi = False  # блоки не обнаружены — обычный режим построчного сопоставления
    rows = []
    blocks = []
    matched = unmatched = 0
    cur_house, cur_score, cur_addr, cur_count = None, 0.0, "", 0

    def close_block():
        if cur_addr:
            blocks.append({"excel_address": cur_addr,
                           "house_id": cur_house.id if cur_house else None,
                           "house_address": cur_house.address if cur_house else "",
                           "score": round(cur_score, 2),
                           "status": "matched" if cur_house and cur_score >= 0.5 else "unmatched",
                           "rows": cur_count})

    row_no = header_idx
    for r in raw_rows[header_idx + 1:]:
        row_no += 1
        def gv(ci):
            if ci is None or ci >= len(r) or r[ci] is None:
                return ""
            return str(r[ci]).strip()
        addr = gv(cols["address"])
        apt = gv(cols["apartment"])
        # чистим префиксы "кв.", "квартира", "помещение"
        apt = re.sub(r"(?i)^(кв|квартира|помещение|пом)\.?\s*", "", apt).strip()

        if is_multi and addr and not apt:
            # строка-заголовок блока нового дома
            close_block()
            if fixed_house:
                cur_house, cur_score = fixed_house, 1.0
            else:
                cur_house, cur_score = match_best(addr, norm_houses)
            cur_addr, cur_count = addr, 0
            continue

        if not apt and not addr:
            continue
        if is_multi and cur_house is None and not addr:
            # квартиры до первого блока — пропускаем
            continue

        if is_multi:
            house, score = cur_house, cur_score
        else:
            house, score = None, 0.0
            if fixed_house:
                house, score = fixed_house, 1.0
            elif addr:
                house, score = match_best(addr, norm_houses)

        area = None
        av = gv(cols["area"])
        if av:
            try:
                area = float(av.replace(",", ".").replace(" ", ""))
            except ValueError:
                area = None
        own = gv(cols["ownership_type"])
        onum = gv(cols["owner_number"])
        if house and score >= 0.5:
            matched += 1
            status = "matched"
        else:
            unmatched += 1
            status = "unmatched"
        rows.append({"row": len(rows) + 1, "excel_address": addr or cur_addr, "apartment": apt,
                     "area": area, "ownership_type": own, "owner_number": onum,
                     "house_id": house.id if house else None,
                     "house_address": house.address if house else "",
                     "score": round(score, 2), "status": status})
        if is_multi:
            cur_count += 1
    close_block()
    sample_out = [[str(c) if c is not None else "" for c in r] for r in raw_rows[header_idx:header_idx + 12]] \
        if is_multi else []
    return {"headers": headers, "header_row": header_idx, "columns": cols, "total": len(rows),
            "matched": matched, "unmatched": unmatched, "rows": rows,
            "blocks": blocks, "multi": is_multi,
            "needs_mapping": False, "sample": sample_out,
            "max_col": max(len(r) for r in raw_rows[:50]),
            "fixed_overridden": fixed_overridden}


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
        apt = re.sub(r"(?i)^(кв|квартира|помещение|пом)\.?\s*", "", str(row.get("apartment") or "")).strip()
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
