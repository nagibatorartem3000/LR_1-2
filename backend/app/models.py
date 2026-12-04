from datetime import datetime, date
from sqlalchemy import (Column, Integer, String, Float, DateTime, Date, Text,
                        ForeignKey, Boolean, UniqueConstraint, Index)
from sqlalchemy.orm import relationship
from .database import Base


class ManagementCompany(Base):
    __tablename__ = "management_companies"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)
    contact_person = Column(String(255))
    phone = Column(String(64))
    email = Column(String(255))
    comment = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    houses = relationship("House", back_populates="company")


class House(Base):
    __tablename__ = "houses"
    id = Column(Integer, primary_key=True)
    external_id = Column(String(64))  # устойчивый ID из реестра (для импорта)
    address = Column(String(500), nullable=False)
    company_id = Column(Integer, ForeignKey("management_companies.id"), nullable=True)
    area = Column(Float)              # общая площадь, м2
    apartments = Column(Integer)      # количество квартир
    entrances = Column(Integer)       # подъезды
    floors = Column(Integer)          # этажи
    contact_person = Column(String(255))
    phone = Column(String(64))
    comment = Column(Text)
    status = Column(String(32), nullable=False, default="potential")  # potential|active|archived
    created_at = Column(DateTime, default=datetime.utcnow)
    company = relationship("ManagementCompany", back_populates="houses")
    meetings = relationship("Meeting", back_populates="house")
    tasks = relationship("Task", back_populates="house")

    __table_args__ = (
        Index("ix_houses_address", address),
        Index("ix_houses_external", external_id),
    )


class MeetingType(Base):
    __tablename__ = "meeting_types"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)


class Employee(Base):
    __tablename__ = "employees"
    id = Column(Integer, primary_key=True)
    full_name = Column(String(255), nullable=False)
    phone = Column(String(64))
    position = Column(String(255))
    comment = Column(Text)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    meeting_links = relationship("MeetingEmployee", back_populates="employee")
    tasks = relationship("Task", back_populates="assignee")


class User(Base):
    """Пользователи приложения отделены от сотрудников (задел на многопользовательский режим)."""
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    username = Column(String(64), unique=True, nullable=False)
    full_name = Column(String(255))
    is_admin = Column(Boolean, nullable=False, default=True)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Meeting(Base):
    __tablename__ = "meetings"
    id = Column(Integer, primary_key=True)
    title = Column(String(500))
    house_id = Column(Integer, ForeignKey("houses.id"), nullable=False)
    type_id = Column(Integer, ForeignKey("meeting_types.id"), nullable=True)
    meeting_date = Column(Date, nullable=False)
    meeting_time = Column(String(8))  # "18:30"
    company_id = Column(Integer, ForeignKey("management_companies.id"), nullable=True)
    cost_kopecks = Column(Integer, nullable=False, default=0)      # стоимость собрания
    accrued_kopecks = Column(Integer, nullable=False, default=0)   # начислено
    comment = Column(Text)
    responsible_id = Column(Integer, ForeignKey("employees.id"), nullable=True)
    status = Column(String(32), nullable=False, default="scheduled")
    # scheduled|preparation|in_work|done|completed|canceled
    result = Column(String(16))     # success|failure|null
    result_note = Column(Text)
    archived = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    house = relationship("House", back_populates="meetings")
    type = relationship("MeetingType")
    company = relationship("ManagementCompany")
    responsible = relationship("Employee", foreign_keys=[responsible_id])
    employees = relationship("MeetingEmployee", back_populates="meeting",
                             cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="meeting",
                            cascade="all, delete-orphan")

    __table_args__ = (Index("ix_meetings_date", meeting_date),)


class MeetingEmployee(Base):
    __tablename__ = "meeting_employees"
    id = Column(Integer, primary_key=True)
    meeting_id = Column(Integer, ForeignKey("meetings.id"), nullable=False)
    employee_id = Column(Integer, ForeignKey("employees.id"), nullable=False)
    role = Column(String(255))

    meeting = relationship("Meeting", back_populates="employees")
    employee = relationship("Employee", back_populates="meeting_links")

    __table_args__ = (UniqueConstraint("meeting_id", "employee_id", name="uq_meeting_employee"),)


class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True)
    title = Column(String(500), nullable=False)
    description = Column(Text)
    house_id = Column(Integer, ForeignKey("houses.id"), nullable=True)
    meeting_id = Column(Integer, ForeignKey("meetings.id"), nullable=True)
    assignee_id = Column(Integer, ForeignKey("employees.id"), nullable=True)
    due_date = Column(Date)
    completed_at = Column(DateTime)
    status = Column(String(32), nullable=False, default="not_started")
    # not_started|in_work|waiting|completed|canceled
    priority = Column(String(16), nullable=False, default="normal")
    # low|normal|high|urgent
    reward_kopecks = Column(Integer, nullable=False, default=0)
    comment = Column(Text)
    created_by = Column(String(255))
    status_changed_by = Column(String(255))
    created_at = Column(DateTime, default=datetime.utcnow)

    house = relationship("House", back_populates="tasks")
    meeting = relationship("Meeting")
    assignee = relationship("Employee", back_populates="tasks")
    rewards = relationship("TaskReward", back_populates="task", cascade="all, delete-orphan")


class TaskReward(Base):
    __tablename__ = "task_rewards"
    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=False)
    employee_id = Column(Integer, ForeignKey("employees.id"), nullable=False)
    amount_kopecks = Column(Integer, nullable=False, default=0)
    awarded_at = Column(DateTime, default=datetime.utcnow)

    task = relationship("Task", back_populates="rewards")
    employee = relationship("Employee")


class Payment(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    meeting_id = Column(Integer, ForeignKey("meetings.id"), nullable=False)
    amount_kopecks = Column(Integer, nullable=False)
    paid_at = Column(Date, nullable=False)
    comment = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    meeting = relationship("Meeting", back_populates="payments")


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    id = Column(Integer, primary_key=True)
    entity_type = Column(String(32), nullable=False)  # house|meeting|task|payment|employee|company|settings
    entity_id = Column(Integer)
    action = Column(String(64), nullable=False)       # create|update|delete|status|payment|result|import
    description = Column(Text, nullable=False)
    user_name = Column(String(255))
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (Index("ix_logs_created", created_at),)


class AppSettings(Base):
    __tablename__ = "app_settings"
    id = Column(Integer, primary_key=True, default=1)
    tax_rate = Column(Float, nullable=False, default=6.0)
    backup_days = Column(Integer, nullable=False, default=7)
    backup_dir = Column(String(1000), default="")
    app_name = Column(String(255), default="МКД ПРО")
