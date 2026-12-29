"""Dashboard overview summary endpoint."""

from datetime import datetime, timezone
import json
from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.config import DEVICE_ONLINE_WINDOW_SECONDS
from backend.database import get_db
from backend.models import Assessment, Batch, DeviceAssignment, SensorReading
from backend.schemas import (
    AssessmentResponse,
    DashboardAlert,
    DashboardSummaryResponse,
    DeviceAssignmentResponse,
    SensorQualitySummary,
    SensorReadingResponse,
)

router = APIRouter(prefix="/api", tags=["Dashboard"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(db: Session = Depends(get_db)):
    """Return high-level counts, device status, latest reading, recent assessments, and alerts."""
    total_batches = db.query(Batch).count()
    active_batches = db.query(Batch).filter(Batch.status == "ACTIVE").count()

    now = datetime.now(timezone.utc)
    assignments = db.query(DeviceAssignment).order_by(DeviceAssignment.device_id.asc()).all()
    devices: List[DeviceAssignmentResponse] = []
    for a in assignments:
        is_online = False
        if a.last_seen_at is not None:
            elapsed = (now - _ensure_utc(a.last_seen_at)).total_seconds()
            is_online = elapsed <= DEVICE_ONLINE_WINDOW_SECONDS
        devices.append(
            DeviceAssignmentResponse(
                device_id=a.device_id,
                active_batch_id=a.active_batch_id,
                assigned_at=a.assigned_at,
                last_seen_at=a.last_seen_at,
                last_sensor_status=a.last_sensor_status,
                is_online=is_online,
            )
        )

    latest_reading_row = (
        db.query(SensorReading)
        .order_by(SensorReading.timestamp.desc(), SensorReading.reading_id.desc())
        .first()
    )
    latest_reading = (
        SensorReadingResponse(
            reading_id=latest_reading_row.reading_id,
            batch_id=latest_reading_row.batch_id,
            device_id=latest_reading_row.device_id,
            timestamp=latest_reading_row.timestamp,
            food_temperature=latest_reading_row.food_temperature,
            ambient_temperature=latest_reading_row.ambient_temperature,
            humidity=latest_reading_row.humidity,
            mq135_raw=latest_reading_row.mq135_raw,
            mq2_raw=latest_reading_row.mq2_raw,
            dht22_status=latest_reading_row.dht22_status,
            ds18b20_status=latest_reading_row.ds18b20_status,
            mq135_status=latest_reading_row.mq135_status,
            mq2_status=latest_reading_row.mq2_status,
            sensor_status=latest_reading_row.sensor_status,
        )
        if latest_reading_row
        else None
    )

    recent_assessment_rows = (
        db.query(Assessment)
        .order_by(Assessment.evaluated_at.desc(), Assessment.assessment_id.desc())
        .limit(10)
        .all()
    )
    recent_assessments: List[AssessmentResponse] = []
    for rec in recent_assessment_rows:
        recent_assessments.append(
            AssessmentResponse(
                assessment_id=rec.assessment_id,
                batch_id=rec.batch_id,
                assessment_status=rec.assessment_status,
                assessment_reasons=json.loads(rec.assessment_reasons),
                sensor_quality=SensorQualitySummary(**json.loads(rec.sensor_quality)),
                safety_gate_status=rec.safety_gate_status,
                ml_status=rec.ml_status,
                evaluated_at=rec.evaluated_at,
            )
        )

    alert_rows = (
        db.query(Assessment, Batch)
        .join(Batch, Assessment.batch_id == Batch.batch_id)
        .filter(
            Assessment.assessment_status.in_(
                ["WARNING_REVIEW_REQUIRED", "SAFETY_GATE_VIOLATION"]
            )
        )
        .order_by(Assessment.evaluated_at.desc(), Assessment.assessment_id.desc())
        .limit(10)
        .all()
    )
    recent_alerts: List[DashboardAlert] = []
    for rec, batch in alert_rows:
        reasons = json.loads(rec.assessment_reasons)
        recent_alerts.append(
            DashboardAlert(
                batch_id=batch.batch_id,
                food_type=batch.food_type,
                assessment_status=rec.assessment_status,
                message=reasons[0] if reasons else rec.assessment_status,
                evaluated_at=rec.evaluated_at,
            )
        )

    return DashboardSummaryResponse(
        total_batches=total_batches,
        active_batches=active_batches,
        devices=devices,
        latest_reading=latest_reading,
        recent_assessments=recent_assessments,
        recent_alerts=recent_alerts,
    )
