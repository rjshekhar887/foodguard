"""SQLAlchemy ORM models for FoodGuard."""

from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from backend.database import Base


def utc_now() -> datetime:
    """Return current UTC datetime."""
    return datetime.now(timezone.utc)


class Batch(Base):
    """Registered cooked-food batch being monitored."""

    __tablename__ = "batches"

    batch_id = Column(String(64), primary_key=True, index=True)
    food_type = Column(String(64), nullable=False)
    cooking_timestamp = Column(DateTime(timezone=True), nullable=False)
    storage_condition = Column(String(64), nullable=False)
    device_id = Column(String(64), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    status = Column(String(32), nullable=False, default="ACTIVE")

    readings = relationship(
        "SensorReading",
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="SensorReading.timestamp",
    )
    assessments = relationship(
        "Assessment",
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="Assessment.evaluated_at",
    )
    images = relationship(
        "BatchImage",
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="BatchImage.upload_timestamp",
    )


class DeviceAssignment(Base):
    """Maps an ESP32 device_id to its currently active batch and tracks heartbeat."""

    __tablename__ = "device_assignments"

    device_id = Column(String(64), primary_key=True, index=True)
    active_batch_id = Column(
        String(64),
        ForeignKey("batches.batch_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assigned_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    last_seen_at = Column(DateTime(timezone=True), nullable=True)
    last_sensor_status = Column(String(32), nullable=True)


class SensorReading(Base):
    """Historical sensor reading associated with a batch and device."""

    __tablename__ = "sensor_readings"

    reading_id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(
        String(64),
        ForeignKey("batches.batch_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    device_id = Column(String(64), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)
    food_temperature = Column(Float, nullable=True)
    ambient_temperature = Column(Float, nullable=True)
    humidity = Column(Float, nullable=True)
    mq135_raw = Column(Float, nullable=True)
    mq2_raw = Column(Float, nullable=True)
    dht22_status = Column(String(32), nullable=True)
    ds18b20_status = Column(String(32), nullable=True)
    mq135_status = Column(String(32), nullable=True)
    mq2_status = Column(String(32), nullable=True)
    sensor_status = Column(String(32), nullable=False, default="UNKNOWN")
    raw_payload = Column(Text, nullable=False)

    batch = relationship("Batch", back_populates="readings")


class Assessment(Base):
    """Transparent screening assessment generated for a batch."""

    __tablename__ = "assessments"

    assessment_id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(
        String(64),
        ForeignKey("batches.batch_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assessment_status = Column(String(64), nullable=False)
    assessment_reasons = Column(Text, nullable=False)  # JSON list of strings
    sensor_quality = Column(Text, nullable=False)  # JSON object
    safety_gate_status = Column(String(32), nullable=False)
    ml_status = Column(String(32), nullable=False, default="NOT_TRAINED")
    evaluated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    batch = relationship("Batch", back_populates="assessments")


class BatchImage(Base):
    """Smartphone camera image uploaded for a batch."""

    __tablename__ = "images"

    image_id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(
        String(64),
        ForeignKey("batches.batch_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    filename = Column(String(255), nullable=False)
    file_path = Column(String(512), nullable=False)
    content_type = Column(String(128), nullable=True)
    upload_timestamp = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    batch = relationship("Batch", back_populates="images")
