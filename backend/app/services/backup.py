import os
import sqlite3
from datetime import datetime, timedelta

from ..database import DB_PATH, BACKUP_DIR


def create_backup(label: str = "") -> str:
    os.makedirs(BACKUP_DIR, exist_ok=True)
    ts = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    name = "mkd_backup_" + ts + (("_" + label) if label else "") + ".db"
    dest = os.path.join(BACKUP_DIR, name)
    src = sqlite3.connect(DB_PATH)
    dst = sqlite3.connect(dest)
    with dst:
        src.backup(dst)
    src.close()
    dst.close()
    return name


def list_backups():
    result = []
    if os.path.isdir(BACKUP_DIR):
        for f in sorted(os.listdir(BACKUP_DIR), reverse=True):
            if f.endswith(".db"):
                p = os.path.join(BACKUP_DIR, f)
                result.append({"name": f, "size": os.path.getsize(p),
                               "created": datetime.fromtimestamp(os.path.getmtime(p)).isoformat()})
    return result


def restore_backup(name: str):
    if ".." in name or "/" in name or "\\" in name:
        raise ValueError("Недопустимое имя файла")
    path = os.path.join(BACKUP_DIR, name)
    if not os.path.isfile(path):
        raise ValueError("Файл резервной копии не найден")
    # перед восстановлением делаем страховочную копию текущей базы
    create_backup("before_restore")
    src = sqlite3.connect(path)
    dst = sqlite3.connect(DB_PATH)
    with dst:
        src.backup(dst)
    src.close()
    dst.close()


def auto_backup(db=None):
    """Делает копию не чаще одного раза в настроенное число дней (вызывается при запуске)."""
    try:
        from ..models import AppSettings
        s = db.query(AppSettings).filter(AppSettings.id == 1).first() if db else None
        days = s.backup_days if s else 7
        if not os.path.isdir(BACKUP_DIR):
            create_backup("auto")
            return
        files = [f for f in os.listdir(BACKUP_DIR) if f.endswith(".db")]
        if not files:
            create_backup("auto")
            return
        newest = max(os.path.getmtime(os.path.join(BACKUP_DIR, f)) for f in files)
        if datetime.fromtimestamp(newest) < datetime.now() - timedelta(days=days):
            create_backup("auto")
    except Exception:
        pass
