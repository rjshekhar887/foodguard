"""Sensor reading ingestion (ESP32) and historical retrieval endpoints."""

from datetime import datetime, timezone
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Assessment, Batch, DeviceAssignment, SensorReading
from backend.schemas import (
    SensorReadingCreate,
    SensorReadingIngestResponse,
    SensorReadingResponse,
)
from backend.services.decision_engine import evaluate_batch

router = APIRouter(prefix="/api", tags=["Sensor Readings"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _to_response(r: SensorReading) -> SensorReadingResponse:
    return SensorReadingResponse(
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


@router.post(
    "/readings",
    response_model=SensorReadingIngestResponse,
    status_code=status.HTTP_201_CREATED,
)
def ingest_sensor_reading(payload: SensorReadingCreate, db: Session = Depends(get_db)):
    """Ingest a sensor reading from an ESP32 device and associate it with its active batch."""
    now = datetime.now(timezone.utc)
    assignment = (
        db.query(DeviceAssignment)
        .filter(DeviceAssignment.device_id == payload.device_id)
        .first()
    )
    if assignment is None:
        assignment = DeviceAssignment(
            device_id=payload.device_id,
            active_batch_id=None,
            assigned_at=now,
            last_seen_at=now,
            last_sensor_status=payload.sensor_status,
        )
        db.add(assignment)
    else:
        assignment.last_seen_at = now
        assignment.last_sensor_status = payload.sensor_status

    # Resolve target batch explicitly; never guess or silently pick an arbitrary batch
    target_batch_id = payload.batch_id or assignment.active_batch_id
    if not target_batch_id:
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"No active batch assigned to device '{payload.device_id}'. "
                "Register a batch with this device_id or call POST /api/devices/{device_id}/assign."
            ),
        )

    batch = db.query(Batch).filter(Batch.batch_id == target_batch_id).first()
    if batch is None:
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{target_batch_id}' not found.",
        )

    # Extract gas readings from nested gas_readings object or flat fallback fields
    mq135_raw = payload.mq135_raw
    mq135_status = payload.mq135_status
    mq2_raw = payload.mq2_raw
    mq2_status = payload.mq2_status

    if payload.gas_readings is not None:
        if payload.gas_readings.MQ_135 is not None:
            if mq135_raw is None:
                mq135_raw = payload.gas_readings.MQ_135.raw
            if mq135_status is None:
                mq135_status = payload.gas_readings.MQ_135.status
        if payload.gas_readings.MQ_2 is not None:
            if mq2_raw is None:
                mq2_raw = payload.gas_readings.MQ_2.raw
            if mq2_status is None:
                mq2_status = payload.gas_readings.MQ_2.status

    reading_ts = _ensure_utc(payload.timestamp) if payload.timestamp else now
    reading = SensorReading(
        batch_id=batch.batch_id,
        device_id=payload.device_id,
        timestamp=reading_ts,
        food_temperature=payload.food_temperature,
        ambient_temperature=payload.ambient_temperature,
        humidity=payload.humidity,
        mq135_raw=mq135_raw,
        mq2_raw=mq2_raw,
        dht22_status=payload.dht22_status,
        ds18b20_status=payload.ds18b20_status,
        mq135_status=mq135_status,
        mq2_status=mq2_status,
        sensor_status=payload.sensor_status,
        raw_payload=payload.model_dump_json(),
    )
    db.add(reading)
    db.flush()

    # Re-evaluate batch screening assessment with updated reading history
    all_readings = (
        db.query(SensorReading)
        .filter(SensorReading.batch_id == batch.batch_id)
        .order_by(SensorReading.timestamp.asc(), SensorReading.reading_id.asc())
        .all()
    )
    decision = evaluate_batch(batch, all_readings)
    assessment = Assessment(
        batch_id=batch.batch_id,
        assessment_status=decision.assessment_status,
        assessment_reasons=json.dumps(decision.assessment_reasons),
        sensor_quality=decision.sensor_quality.model_dump_json(),
        safety_gate_status=decision.safety_gate_status,
        ml_status=decision.ml_status,
        evaluated_at=now,
    )
    db.add(assessment)
    db.commit()
    db.refresh(reading)

    return SensorReadingIngestResponse(
        message="Sensor reading recorded.",
        reading=_to_response(reading),
        assessment_status=decision.assessment_status,
    )


@router.get("/readings/{batch_id}", response_model=List[SensorReadingResponse])
def get_batch_readings(
    batch_id: str,
    limit: Optional[int] = Query(default=None, ge=1, le=5000),
    db: Session = Depends(get_db),
):
    """Retrieve historical sensor readings for a batch in chronological order."""
    batch = db.query(Batch).filter(Batch.batch_id == batch_id).first()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{batch_id}' not found.",
        )

    query = (
        db.query(SensorReading)
        .filter(SensorReading.batch_id == batch_id)
        .order_by(SensorReading.timestamp.asc(), SensorReading.reading_id.asc())
    )
    readings = query.all()
    if limit is not None and len(readings) > limit:
        readings = readings[-limit:]
    return [_to_response(r) for r in readings]
