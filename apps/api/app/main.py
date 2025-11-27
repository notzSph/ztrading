from fastapi import Depends, FastAPI
from sqlalchemy.orm import Session

from app.deps import get_db
from app.models import User

app = FastAPI(title="zTrading API")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/test-db")
def create_test_user(db: Session = Depends(get_db)):
    email = "test@example.com"

    # Check if user already exists
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        user = User(email=email, full_name="Test User")
        db.add(user)
        db.commit()
        db.refresh(user)

    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "created_at": user.created_at,
    }
