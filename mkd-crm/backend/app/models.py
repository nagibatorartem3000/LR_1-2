"""Модели SQLAlchemy. Деньги хранятся в целых числах (копейки)."""
from datetime import datetime, date

from sqlalchemy import (String, Integer, Float, ForeignKey, Text, Boolean,
                        DateTime, Date, UniqueConstraint, Index)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class ManagementCompany(Base):
    __tablename__ = "management_companies"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    contact_person: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(50), default="")
    email: Mapped[str] = mapped_column(String(200), default="")
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    houses: Mapped[list["House"]] = relationship(back_populates="company")


class House(Base):
    __tablename__ = "houses"
    id: Mapped[int] = mapped_column(primary_key=True)
    address: Mapped[str] = mapped_column(String(300), unique=True, nullable=False, index=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("management_companies.id", ondelete="SET NULL"))
    area: Mapped[float] = mapped_column(Float, default=0)          # м²
    apartments: Mapped[int] = mapped_column(Integer, default=0)
    entrances: Mapped[int] = mapped_column(Integer, default=0)
    floors: Mapped[int] = mapped_column(Integer, default=0)
    contact_person: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(50), default="")
    comment: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="potential")  # potential/active/archived
    archived: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    company: Mapped["ManagementCompany | None"] = relationship(back_populates="houses")
    meetings: Mapped[list["Meeting"]] = relationship(back_populates="house")
    tasks: Mapped[list["Task"]] = relationship(back_populates="house")


class MeetingType(Base):
    __tablename__ = "meeting_types"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    is_system: Mapped[int] = mapped_column(Integer, default=0)


class Employee(Base):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    phone: Mapped[str] = mapped_column(String(50), default="")
    position: Mapped[str] = mapped_column(String(100), default="")
    comment: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


meeting_employees = Base.metadata.tables.get("meeting_employees")
if meeting_employees is None:
    from sqlalchemy import Table, Column
    meeting_employees = Table(
        "meeting_employees", Base.metadata,
        Column("meeting_id", ForeignKey("meetings.id", ondelete="CASCADE"), primary_key=True),
        Column("employee_id", ForeignKey("employees.id", ondelete="CASCADE"), primary_key=True),
    )


class Meeting(Base):
    __tablename__ = "meetings"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300), default="")
    house_id: Mapped[int | None] = mapped_column(ForeignKey("houses.id", ondelete="SET NULL"), index=True)
    type_id: Mapped[int | None] = mapped_column(ForeignKey("meeting_types.id", ondelete="SET NULL"))
    company_id: Mapped[int | None] = mapped_column(ForeignKey("management_companies.id", ondelete="SET NULL"))
    meeting_date: Mapped[str] = mapped_column(String(10), default="", index=True)   # YYYY-MM-DD
    meeting_time: Mapped[str] = mapped_column(String(5), default="")
    cost_kopecks: Mapped[int] = mapped_column(Integer, default=0)
    comment: Mapped[str] = mapped_column(Text, default="")
    responsible_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(20), default="planned", index=True)
    # planned / prep / in_progress / held / completed / cancelled
    result: Mapped[str | None] = mapped_column(String(20), nullable=True)  # success / failure
    result_note: Mapped[str] = mapped_column(Text, default="")
    archived: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    house: Mapped["House | None"] = relationship(back_populates="meetings")
    type_: Mapped["MeetingType | None"] = relationship()
    company: Mapped["ManagementCompany | None"] = relationship()
    responsible: Mapped["Employee | None"] = relationship(foreign_keys=[responsible_id])
    employees: Mapped[list["Employee"]] = relationship(
        secondary=lambda: meeting_employees, lazy="selectin")
    tasks: Mapped[list["Task"]] = relationship(back_populates="meeting")
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="meeting", cascade="all, delete-orphan",
        order_by="Payment.paid_at")

    __table_args__ = (Index("ix_meetings_house_date", "house_id", "meeting_date"),)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    house_id: Mapped[int | None] = mapped_column(ForeignKey("houses.id", ondelete="CASCADE"), index=True)
    meeting_id: Mapped[int | None] = mapped_column(ForeignKey("meetings.id", ondelete="SET NULL"), index=True)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    due_date: Mapped[str] = mapped_column(String(10), default="")
    completed_at: Mapped[str] = mapped_column(String(10), default="")
    status: Mapped[str] = mapped_column(String(20), default="new", index=True)
    # new / in_progress / waiting / done / cancelled
    priority: Mapped[str] = mapped_column(String(20), default="normal")
    reward_kopecks: Mapped[int] = mapped_column(Integer, default=0)
    comment: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")

    house: Mapped["House | None"] = relationship(back_populates="tasks")
    meeting: Mapped["Meeting | None"] = relationship(back_populates="tasks")
    assignee: Mapped["Employee | None"] = relationship()
    rewards: Mapped[list["TaskReward"]] = relationship(
        back_populates="task", cascade="all, delete-orphan")


class TaskReward(Base):
    __tablename__ = "task_rewards"
    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    amount_kopecks: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    task: Mapped["Task"] = relationship(back_populates="rewards")
    employee: Mapped["Employee | None"] = relationship()


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    meeting_id: Mapped[int] = mapped_column(ForeignKey("meetings.id", ondelete="CASCADE"), index=True)
    amount_kopecks: Mapped[int] = mapped_column(Integer, nullable=False)
    paid_at: Mapped[str] = mapped_column(String(10), default="")  # YYYY-MM-DD
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    meeting: Mapped["Meeting"] = relationship(back_populates="payments")


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    entity: Mapped[str] = mapped_column(String(40), index=True)
    entity_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(40))
    description: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)


class AppSetting(Base):
    __tablename__ = "app_settings"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


DEFAULT_SETTINGS = {
    "tax_rate": "6",                       # налоговая ставка, % (справочно)
    "backup_schedule": "startup",          # startup | daily | off
    "backup_path": "",
    "current_user": "Администратор",
}
