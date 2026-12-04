from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
import os
from ..database import BACKUP_DIR, get_db
from ..utils import log_activity
from ..services import backup as bkp

router = APIRouter(prefix="/api/backup", tags=["backup"])


@router.post("/create")
def create(label: str = "manual", db=None):
    name = bkp.create_backup(label)
    return {"ok": True, "name": name}


@router.get("/list")
def list_all():
    return {"items": bkp.list_backups()}


@router.post("/restore")
def restore(payload: dict):
    name = payload.get("name") or ""
    try:
        bkp.restore_backup(name)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"ok": True, "message": "База восстановлена из " + name}


@router.get("/download")
def download(name: str):
    if ".." in name or "/" in name or "\\" in name:
        raise HTTPException(400, "Недопустимое имя файла")
    path = os.path.join(BACKUP_DIR, name)
    if not os.path.isfile(path):
        raise HTTPException(404, "Файл не найден")
    return FileResponse(path, filename=name)
