import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse

from .database import Base, engine, SessionLocal
from .routers import (houses, meetings, employees, tasks, payments,
                      dashboard, core, import_xlsx, backup_router)
from .services.seed import seed
from .services.backup import auto_backup

app = FastAPI(title="МКД ПРО — CRM собраний МКД")

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"],
                   allow_headers=["*"])

app.include_router(houses.router)
app.include_router(meetings.router)
app.include_router(employees.router)
app.include_router(tasks.router)
app.include_router(payments.router)
app.include_router(dashboard.router)
app.include_router(core.router)
app.include_router(import_xlsx.router)
app.include_router(backup_router.router)


@app.on_event("startup")
def on_startup():
    # Миграции: создаем таблицы; новые колонки добавляются мягко (SQLite)
    Base.metadata.create_all(engine)
    from sqlalchemy import text
    with engine.connect() as conn:
        pass
    db = SessionLocal()
    try:
        seed(db)
        auto_backup(db)
    finally:
        db.close()


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception):
    # Пользователю не показываем технические трассировки
    return JSONResponse(status_code=500,
                        content={"detail": "Внутренняя ошибка сервера. Действие не выполнено, "
                                           "данные не пострадали. Подробности — в консоли сервера."})


# Раздача собранного фронтенда, если он есть
FRONTEND_DIST = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                             "frontend", "dist")
if os.path.isdir(FRONTEND_DIST):
    if os.path.isdir(os.path.join(FRONTEND_DIST, "assets")):
        app.mount("/assets", StaticFiles(directory=os.path.join(FRONTEND_DIST, "assets")), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        fp = os.path.join(FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(fp):
            return FileResponse(fp)
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
