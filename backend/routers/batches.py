"""Batch management and device-to-active-batch assignment endpoints."""

from datetime import datetime, timezone
import json
from typing import List
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.config import DEVICE_ONLINE_WINDOW_SECONDS
from backend.database import get_db
from backend.models import Assessment, Batch, BatchImage, DeviceAssignment, SensorReading
from backend.schemas import (
    AssessmentResponse,
    BatchCreate,
    BatchDetailResponse,
    BatchImageResponse,
    BatchResponse,
    BatchSummaryItem,
    DeviceAssignmentRequest,
    DeviceAssignmentResponse,
    SensorQualitySummary,
    SensorReadingResponse,
)
from backend.services.decision_engine import evaluate_batch

router = APIRouter(prefix="/api", tags=["Batches & Devices"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _generate_batch_id() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    suffix = uuid.uuid4().hex[:6].upper()
    return f"FG-{date_part}-{suffix}"


def _serialize_device(assignment: DeviceAssignment) -> DeviceAssignmentResponse:
    is_online = False
    if assignment.last_seen_at is not None:
        elapsed = (datetime.now(timezone.utc) - _ensure_utc(assignment.last_seen_at)).total_seconds()
        is_online = elapsed <= DEVICE_ONLINE_WINDOW_SECONDS
    return DeviceAssignmentResponse(
        device_id=assignment.device_id,
        active_batch_id=assignment.active_batch_id,
        assigned_at=assignment.assigned_at,
        last_seen_at=assignment.last_seen_at,
        last_sensor_status=assignment.last_sensor_status,
        is_online=is_online,
    )


def _serialize_assessment(record: Assessment) -> AssessmentResponse:
    return AssessmentResponse(
        assessment_id=record.assessment_id,
        batch_id=record.batch_id,
        assessment_status=record.assessment_status,
        assessment_reasons=json.loads(record.assessment_reasons),
        sensor_quality=SensorQualitySummary(**json.loads(record.sensor_quality)),
        safety_gate_status=record.safety_gate_status,
        ml_status=record.ml_status,
        evaluated_at=record.evaluated_at,
    )


def _assign_device_to_batch(db: Session, device_id: str, batch_id: str) -> DeviceAssignment:
    now = datetime.now(timezone.utc)
    assignment = db.query(DeviceAssignment).filter(DeviceAssignment.device_id == device_id).first()
    if assignment is None:
        assignment = DeviceAssignment(
            device_id=device_id,
            active_batch_id=batch_id,
            assigned_at=now,
        )
        db.add(assignment)
    else:
        assignment.active_batch_id = batch_id
        assignment.assigned_at = now
    return assignment


@router.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def create_batch(payload: BatchCreate, db: Session = Depends(get_db)):
    """Register a new cooked-food batch and optionally assign an ESP32 device to it."""
    batch_id = _generate_batch_id()
    now = datetime.now(timezone.utc)

    batch = Batch(
        batch_id=batch_id,
        food_type=payload.food_type,
        cooking_timestamp=_ensure_utc(payload.cooking_timestamp),
        storage_condition=payload.storage_condition,
        device_id=payload.device_id,
        created_at=now,
        status="ACTIVE",
    )
    db.add(batch)
    db.flush()

    if payload.device_id:
        _assign_device_to_batch(db, payload.device_id, batch_id)

    decision = evaluate_batch(batch, [])
    initial_assessment = Assessment(
        batch_id=batch_id,
        assessment_status=decision.assessment_status,
        assessment_reasons=json.dumps(decision.assessment_reasons),
        sensor_quality=decision.sensor_quality.model_dump_json(),
        safety_gate_status=decision.safety_gate_status,
        ml_status=decision.ml_status,
        evaluated_at=now,
    )
    db.add(initial_assessment)
    db.commit()
    db.refresh(batch)

    return BatchResponse(
        batch_id=batch.batch_id,
        food_type=batch.food_type,
        cooking_timestamp=batch.cooking_timestamp,
        storage_condition=batch.storage_condition,
        device_id=batch.device_id,
        created_at=batch.created_at,
        status=batch.status,
    )


@router.get("/batches", response_model=List[BatchSummaryItem])
def list_batches(db: Session = Depends(get_db)):
    """List all registered batches with reading counts, image counts, and latest assessment."""
    batches = db.query(Batch).order_by(Batch.created_at.desc()).all()

    reading_counts = dict(
        db.query(SensorReading.batch_id, func.count(SensorReading.reading_id))
        .group_by(SensorReading.batch_id)
        .all()
    )
    image_counts = dict(
        db.query(BatchImage.batch_id, func.count(BatchImage.image_id))
        .group_by(BatchImage.batch_id)
        .all()
    )

    results: List[BatchSummaryItem] = []
    for b in batches:
        latest_assessment = (
            db.query(Assessment)
            .filter(Assessment.batch_id == b.batch_id)
            .order_by(Assessment.evaluated_at.desc(), Assessment.assessment_id.desc())
            .first()
        )
        results.append(
            BatchSummaryItem(
                batch_id=b.batch_id,
                food_type=b.food_type,
                cooking_timestamp=b.cooking_timestamp,
                storage_condition=b.storage_condition,
                device_id=b.device_id,
                created_at=b.created_at,
                status=b.status,
                reading_count=reading_counts.get(b.batch_id, 0),
                latest_assessment_status=(
                    latest_assessment.assessment_status if latest_assessment else None
                ),
                latest_evaluated_at=(
                    latest_assessment.evaluated_at if latest_assessment else None
                ),
                image_count=image_counts.get(b.batch_id, 0),
            )
        )
    return results


@router.get("/batches/{batch_id}", response_model=BatchDetailResponse)
def get_batch_detail(batch_id: str, db: Session = Depends(get_db)):
    """Retrieve full batch details including sensor history, latest assessment, and images."""
    batch = db.query(Batch).filter(Batch.batch_id == batch_id).first()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{batch_id}' not found.",
        )

    readings = (
        db.query(SensorReading)
        .filter(SensorReading.batch_id == batch_id)
        .order_by(SensorReading.timestamp.asc(), SensorReading.reading_id.asc())
        .all()
    )
    latest_assessment = (
        db.query(Assessment)
        .filter(Assessment.batch_id == batch_id)
        .order_by(Assessment.evaluated_at.desc(), Assessment.assessment_id.desc())
        .first()
    )
    images = (
        db.query(BatchImage)
        .filter(BatchImage.batch_id == batch_id)
        .order_by(BatchImage.upload_timestamp.desc())
        .all()
    )

    return BatchDetailResponse(
        batch=BatchResponse(
            batch_id=batch.batch_id,
            food_type=batch.food_type,
            cooking_timestamp=batch.cooking_timestamp,
            storage_condition=batch.storage_condition,
            device_id=batch.device_id,
            created_at=batch.created_at,
            status=batch.status,
        ),
        readings=[
            SensorReadingResponse(
                reading_id=r.reading_id,
                batch_id=r.batch_id,
                device_id=r.device_id,
                timestamp=r.timestamp,
                food_temperature=r.food_temperature,
                ambient_temperature=r.ambient_temperature,
                humidity=r.humidity,
                mq135_raw=r.mq135_raw,
                mq2_raw=r.mq2_raw,
                dht22_status=r.dht22_status,
                ds18b20_status=r.ds18b20_status,
                mq135_status=r.mq135_status,
                mq2_status=r.mq2_status,
                sensor_status=r.sensor_status,
            )
            for r in readings
        ],
        latest_assessment=_serialize_assessment(latest_assessment) if latest_assessment else None,
        images=[
            BatchImageResponse(
                image_id=img.image_id,
                batch_id=img.batch_id,
                filename=img.filename,
                url=f"/uploads/{img.filename}",
                content_type=img.content_type,
                upload_timestamp=img.upload_timestamp,
            )
            for img in images
        ],
    )


@router.post("/devices/{device_id}/assign", response_model=DeviceAssignmentResponse)
def assign_device_to_batch(
    device_id: str,
    payload: DeviceAssignmentRequest,
    db: Session = Depends(get_db),
):
    """Assign an ESP32 device_id to an active batch so incoming readings associate cleanly."""
    batch = db.query(Batch).filter(Batch.batch_id == payload.batch_id).first()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{payload.batch_id}' not found.",
        )

    batch.device_id = device_id
    assignment = _assign_device_to_batch(db, device_id, payload.batch_id)
    db.commit()
    db.refresh(assignment)
    return _serialize_device(assignment)


@router.get("/devices", response_model=List[DeviceAssignmentResponse])
def list_devices(db: Session = Depends(get_db)):
    """List all known ESP32 devices and their active batch assignments."""
    assignments = db.query(DeviceAssignment).order_by(DeviceAssignment.device_id.asc()).all()
    return [_serialize_device(a) for a in assignments]
