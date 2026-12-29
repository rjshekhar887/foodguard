"""Screening assessment endpoint."""

from datetime import datetime, timezone
import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Assessment, Batch, SensorReading
from backend.schemas import AssessmentResponse
from backend.services.decision_engine import evaluate_batch

router = APIRouter(prefix="/api", tags=["Assessments"])


@router.get("/assessment/{batch_id}", response_model=AssessmentResponse)
def get_batch_assessment(batch_id: str, db: Session = Depends(get_db)):
    """Evaluate and return the latest transparent screening assessment for a batch."""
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
    decision = evaluate_batch(batch, readings)
    now = datetime.now(timezone.utc)

    record = Assessment(
        batch_id=batch_id,
        assessment_status=decision.assessment_status,
        assessment_reasons=json.dumps(decision.assessment_reasons),
        sensor_quality=decision.sensor_quality.model_dump_json(),
        safety_gate_status=decision.safety_gate_status,
        ml_status=decision.ml_status,
        evaluated_at=now,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return AssessmentResponse(
        assessment_id=record.assessment_id,
        batch_id=record.batch_id,
        assessment_status=decision.assessment_status,
        assessment_reasons=decision.assessment_reasons,
        sensor_quality=decision.sensor_quality,
        safety_gate_status=decision.safety_gate_status,
        ml_status=decision.ml_status,
        evaluated_at=record.evaluated_at,
        features=decision.features,
    )
