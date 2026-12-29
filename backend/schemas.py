"""Pydantic schemas for request validation and API responses."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


FoodTypeLiteral = Literal[
    "Cooked rice",
    "Dal/sambar",
    "Dry vegetable curry",
    "Curd rice",
]

StorageConditionLiteral = Literal[
    "Room temperature",
    "Refrigerated",
]

AssessmentStatusLiteral = Literal[
    "INSUFFICIENT_DATA",
    "MONITORING_ONLY",
    "WARNING_REVIEW_REQUIRED",
    "SAFETY_GATE_VIOLATION",
    "SAFE_SCREENING_RESULT",
]


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------


class HealthResponse(BaseModel):
    status: str
    service: str
    database: str
    timestamp: datetime


# ---------------------------------------------------------------------------
# Batches & Device Assignment
# ---------------------------------------------------------------------------


class BatchCreate(BaseModel):
    food_type: FoodTypeLiteral
    cooking_timestamp: datetime
    storage_condition: StorageConditionLiteral
    device_id: Optional[str] = Field(default=None, max_length=64)

    @field_validator("device_id")
    @classmethod
    def _strip_device_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DeviceAssignmentRequest(BaseModel):
    batch_id: str = Field(..., min_length=1, max_length=64)


class DeviceAssignmentResponse(BaseModel):
    device_id: str
    active_batch_id: Optional[str] = None
    assigned_at: datetime
    last_seen_at: Optional[datetime] = None
    last_sensor_status: Optional[str] = None
    is_online: bool = False


class BatchResponse(BaseModel):
    batch_id: str
    food_type: str
    cooking_timestamp: datetime
    storage_condition: str
    device_id: Optional[str] = None
    created_at: datetime
    status: str


class BatchSummaryItem(BatchResponse):
    reading_count: int = 0
    latest_assessment_status: Optional[str] = None
    latest_evaluated_at: Optional[datetime] = None
    image_count: int = 0


# ---------------------------------------------------------------------------
# Sensor Readings (ESP32 Ingestion)
# ---------------------------------------------------------------------------


class GasSensorReading(BaseModel):
    raw: Optional[float] = Field(default=None, ge=0)
    status: Optional[str] = Field(default="UNKNOWN", max_length=32)


class GasReadingsPayload(BaseModel):
    MQ_135: Optional[GasSensorReading] = None
    MQ_2: Optional[GasSensorReading] = None


class SensorReadingCreate(BaseModel):
    """Modular ESP32 ingestion payload supporting nested or flat gas fields."""

    device_id: str = Field(..., min_length=1, max_length=64)
    batch_id: Optional[str] = Field(default=None, max_length=64)
    timestamp: Optional[datetime] = None
    food_temperature: Optional[float] = None
    ambient_temperature: Optional[float] = None
    humidity: Optional[float] = Field(default=None, ge=0, le=100)
    gas_readings: Optional[GasReadingsPayload] = None
    mq135_raw: Optional[float] = Field(default=None, ge=0)
    mq2_raw: Optional[float] = Field(default=None, ge=0)
    dht22_status: Optional[str] = Field(default=None, max_length=32)
    ds18b20_status: Optional[str] = Field(default=None, max_length=32)
    mq135_status: Optional[str] = Field(default=None, max_length=32)
    mq2_status: Optional[str] = Field(default=None, max_length=32)
    sensor_status: str = Field(default="CONNECTED", max_length=32)

    @field_validator("device_id")
    @classmethod
    def _clean_device_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("device_id cannot be blank")
        return cleaned


class SensorReadingResponse(BaseModel):
    reading_id: int
    batch_id: str
    device_id: str
    timestamp: datetime
    food_temperature: Optional[float] = None
    ambient_temperature: Optional[float] = None
    humidity: Optional[float] = None
    mq135_raw: Optional[float] = None
    mq2_raw: Optional[float] = None
    dht22_status: Optional[str] = None
    ds18b20_status: Optional[str] = None
    mq135_status: Optional[str] = None
    mq2_status: Optional[str] = None
    sensor_status: str


class SensorReadingIngestResponse(BaseModel):
    message: str
    reading: SensorReadingResponse
    assessment_status: str


# ---------------------------------------------------------------------------
# Assessments
# ---------------------------------------------------------------------------


class SensorQualitySummary(BaseModel):
    overall_quality: str
    reading_count: int
    valid_food_temp_count: int
    valid_ambient_temp_count: int
    valid_humidity_count: int
    valid_mq135_count: int
    valid_mq2_count: int
    issues: List[str] = Field(default_factory=list)


class AssessmentResponse(BaseModel):
    assessment_id: int
    batch_id: str
    assessment_status: AssessmentStatusLiteral
    assessment_reasons: List[str]
    sensor_quality: SensorQualitySummary
    safety_gate_status: str
    ml_status: str
    evaluated_at: datetime
    features: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# Images
# ---------------------------------------------------------------------------


class BatchImageResponse(BaseModel):
    image_id: int
    batch_id: str
    filename: str
    url: str
    content_type: Optional[str] = None
    upload_timestamp: datetime
    disclaimer: str = (
        "Visual appearance cannot establish microbiological safety; "
        "image is stored for screening documentation only."
    )


class BatchDetailResponse(BaseModel):
    batch: BatchResponse
    readings: List[SensorReadingResponse]
    latest_assessment: Optional[AssessmentResponse] = None
    images: List[BatchImageResponse]


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------


class DashboardAlert(BaseModel):
    batch_id: str
    food_type: str
    assessment_status: str
    message: str
    evaluated_at: datetime


class DashboardSummaryResponse(BaseModel):
    total_batches: int
    active_batches: int
    devices: List[DeviceAssignmentResponse]
    latest_reading: Optional[SensorReadingResponse] = None
    recent_assessments: List[AssessmentResponse]
    recent_alerts: List[DashboardAlert]
