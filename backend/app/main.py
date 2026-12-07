import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text

from .database import Base, engine, SessionLocal
from .routers import registry
from .routers import (houses, meetings, employees, tasks, payments,
                      dashboard, core, import_xlsx, backup_router, works, reports)
from .services.seed import seed
from .services.backup import auto_backup

app = FastAPI(title="МКД ПРО — CRM собраний МКД")

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"],
                   allow_headers=["*"])

# Реестр квартир подключаем ДО общего роутера домов,
# чтобы пути /api/houses/registry/... не перехватывались /api/houses/{house_id}
app.include_router(registry.router)
app.include_router(houses.router)
app.include_router(meetings.router)
app.include_router(employees.router)
app.include_router(tasks.router)
app.include_router(payments.router)
app.include_router(dashboard.router)
app.include_router(core.router)
app.include_router(works.router)
app.include_router(reports.router)
app.include_router(import_xlsx.router)
app.include_router(backup_router.router)

MIGRATIONS = [
    "ALTER TABLE meetings ADD COLUMN gzhi_date DATE",
    "ALTER TABLE meeting_types ADD COLUMN default_price_kopecks INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE task_rewards ADD COLUMN paid BOOLEAN NOT NULL DEFAULT 0",
    "ALTER TABLE houses ADD COLUMN management_type VARCHAR(64)",
    "ALTER TABLE meetings ADD COLUMN gzhi_status VARCHAR(32)",
    "ALTER TABLE meetings ADD COLUMN gzhi_status_date DATE",
]


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(engine)
    with engine.connect() as conn:
        for sql in MIGRATIONS:
            try:
                conn.execute(text(sql))
                conn.commit()
            except Exception:
                pass
    db = SessionLocal()
    try:
        seed(db)
        auto_backup(db)
    finally:
        db.close()


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception):
    return JSONResponse(status_code=500,
                        content={"detail": "Внутренняя ошибка сервера. Действие не выполнено, "
                                           "данные не пострадали. Подробности — в консоли сервера."})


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
