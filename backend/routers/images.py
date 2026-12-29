"""Smartphone camera image upload and listing endpoints."""

from datetime import datetime, timezone
from pathlib import Path
from typing import List
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from backend.config import ALLOWED_IMAGE_EXTENSIONS, MAX_IMAGE_SIZE_BYTES, UPLOAD_DIR
from backend.database import get_db
from backend.models import Batch, BatchImage
from backend.schemas import BatchImageResponse

router = APIRouter(prefix="/api", tags=["Images"])


@router.post(
    "/images/{batch_id}",
    response_model=BatchImageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_batch_image(
    batch_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Upload a smartphone camera image and associate it with a batch."""
    batch = db.query(Batch).filter(Batch.batch_id == batch_id).first()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{batch_id}' not found.",
        )

    original_name = file.filename or "capture.jpg"
    ext = Path(original_name).suffix.lower() or ".jpg"
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported image extension '{ext}'. "
                f"Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}."
            ),
        )

    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(content) > MAX_IMAGE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {MAX_IMAGE_SIZE_BYTES // (1024 * 1024)} MB.",
        )

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{batch_id}_{uuid.uuid4().hex[:10]}{ext}"
    stored_path = UPLOAD_DIR / stored_filename
    stored_path.write_bytes(content)

    now = datetime.now(timezone.utc)
    record = BatchImage(
        batch_id=batch_id,
        filename=stored_filename,
        file_path=str(stored_path),
        content_type=file.content_type,
        upload_timestamp=now,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return BatchImageResponse(
        image_id=record.image_id,
        batch_id=record.batch_id,
        filename=record.filename,
        url=f"/uploads/{record.filename}",
        content_type=record.content_type,
        upload_timestamp=record.upload_timestamp,
    )


@router.get("/images/{batch_id}", response_model=List[BatchImageResponse])
def list_batch_images(batch_id: str, db: Session = Depends(get_db)):
    """List uploaded images associated with a batch."""
    batch = db.query(Batch).filter(Batch.batch_id == batch_id).first()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{batch_id}' not found.",
        )

    images = (
        db.query(BatchImage)
        .filter(BatchImage.batch_id == batch_id)
        .order_by(BatchImage.upload_timestamp.desc())
        .all()
    )
    return [
        BatchImageResponse(
            image_id=img.image_id,
            batch_id=img.batch_id,
            filename=img.filename,
            url=f"/uploads/{img.filename}",
            content_type=img.content_type,
            upload_timestamp=img.upload_timestamp,
        )
        for img in images
    ]
