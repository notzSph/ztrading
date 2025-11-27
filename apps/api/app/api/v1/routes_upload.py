from fastapi import APIRouter, File, UploadFile, HTTPException, status
from pathlib import Path
from uuid import uuid4
import os

router = APIRouter(tags=["upload"])

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads" / "profile_pics"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@router.post("/upload/profile-pic")
async def upload_profile_pic(file: UploadFile = File(...)):
    if not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only image files are allowed",
        )

    ext = os.path.splitext(file.filename)[1] or ".png"
    filename = f"{uuid4().hex}{ext}"
    dest = UPLOAD_DIR / filename

    contents = await file.read()
    with dest.open("wb") as f:
        f.write(contents)

    return {"success": True, "filename": filename}
