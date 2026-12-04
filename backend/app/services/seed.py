DEFAULT_TYPES = [
    "Смена управляющей компании",
    "Изменение тарифа",
    "Утверждение сметы",
    "Утверждение перечня работ",
    "Капитальный ремонт",
    "Другие собрания",
]


def seed(db):
    from ..models import MeetingType, User
    from ..utils import get_settings
    for name in DEFAULT_TYPES:
        if not db.query(MeetingType).filter(MeetingType.name == name).first():
            db.add(MeetingType(name=name))
    if not db.query(User).first():
        db.add(User(username="admin", full_name="Администратор", is_admin=True))
    get_settings(db)
    db.commit()
