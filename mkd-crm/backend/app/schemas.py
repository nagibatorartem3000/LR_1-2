"""Pydantic-схемы API."""
from pydantic import BaseModel, Field
from typing import Optional


class CompanyIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    contact_person: str = ""
    phone: str = ""
    email: str = ""
    comment: str = ""


class CompanyOut(CompanyIn):
    id: int
    class Config:
        from_attributes = True


class HouseIn(BaseModel):
    address: str = Field(min_length=1, max_length=300)
    company_id: Optional[int] = None
    area: float = 0
    apartments: int = 0
    entrances: int = 0
    floors: int = 0
    contact_person: str = ""
    phone: str = ""
    comment: str = ""
    status: str = "potential"


class HouseOut(HouseIn):
    id: int
    archived: int = 0
    class Config:
        from_attributes = True


class EmployeeIn(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    phone: str = ""
    position: str = ""
    comment: str = ""
    is_active: bool = True


class EmployeeOut(EmployeeIn):
    id: int
    class Config:
        from_attributes = True


class MeetingIn(BaseModel):
    title: str = ""
    house_id: Optional[int] = None
    type_id: Optional[int] = None
    company_id: Optional[int] = None
    meeting_date: str = ""
    meeting_time: str = ""
    cost: float = 0
    comment: str = ""
    responsible_id: Optional[int] = None
    employee_ids: list[int] = []
    status: str = "planned"


class MeetingUpdate(BaseModel):
    title: Optional[str] = None
    house_id: Optional[int] = None
    type_id: Optional[int] = None
    company_id: Optional[int] = None
    meeting_date: Optional[str] = None
    meeting_time: Optional[str] = None
    cost: Optional[float] = None
    comment: Optional[str] = None
    responsible_id: Optional[int] = None
    employee_ids: Optional[list[int]] = None
    status: Optional[str] = None


class MeetingResultIn(BaseModel):
    result: str  # success | failure
    result_note: str = ""


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = ""
    house_id: Optional[int] = None
    meeting_id: Optional[int] = None
    assignee_id: Optional[int] = None
    due_date: str = ""
    priority: str = "normal"
    status: str = "new"
    reward: float = 0
    comment: str = ""
    created_by: str = ""


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    house_id: Optional[int] = None
    meeting_id: Optional[int] = None
    assignee_id: Optional[int] = None
    due_date: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    reward: Optional[float] = None
    comment: Optional[str] = None


class PaymentIn(BaseModel):
    amount: float = Field(gt=0)
    paid_at: str = ""
    comment: str = ""


class MeetingTypeIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class SettingsIn(BaseModel):
    tax_rate: Optional[str] = None
    backup_schedule: Optional[str] = None
    backup_path: Optional[str] = None
    current_user: Optional[str] = None


class ImportMapIn(BaseModel):
    sheet: str
    header_row: int = 0
    mapping: dict[str, Optional[str]] = {}   # поле приложения -> столбец Excel
    mode: str = "add"                        # add | update | skip
    dry_run: bool = False
