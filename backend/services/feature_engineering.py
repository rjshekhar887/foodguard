"""Feature extraction from batch metadata and historical sensor readings."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from backend.models import Batch, SensorReading
from backend.services.sensor_validation import (
    is_valid_ambient_temperature,
    is_valid_food_temperature,
    is_valid_gas_reading,
    is_valid_humidity,
)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def extract_batch_features(
    batch: Batch,
    readings: List[SensorReading],
    evaluation_time: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Compute summary features from batch metadata and valid sensor readings."""
    ref_time = _ensure_utc(evaluation_time or datetime.now(timezone.utc))
    if readings:
        latest_ts = _ensure_utc(readings[-1].timestamp)
        if latest_ts > ref_time:
            ref_time = latest_ts

    cooking_ts = _ensure_utc(batch.cooking_timestamp)
    hours_since_cooking = round((ref_time - cooking_ts).total_seconds() / 3600.0, 2)

    food_temp_readings = [r for r in readings if is_valid_food_temperature(r)[0]]
    food_temps = [r.food_temperature for r in food_temp_readings]
    ambient_temps = [r.ambient_temperature for r in readings if is_valid_ambient_temperature(r)[0]]
    humidities = [r.humidity for r in readings if is_valid_humidity(r)[0]]
    mq135_vals = [
        r.mq135_raw for r in readings if is_valid_gas_reading(r.mq135_raw, r.mq135_status, "MQ-135")[0]
    ]
    mq2_vals = [
        r.mq2_raw for r in readings if is_valid_gas_reading(r.mq2_raw, r.mq2_status, "MQ-2")[0]
    ]

    observed_span_hours = 0.0
    if len(food_temp_readings) >= 2:
        first_ts = _ensure_utc(food_temp_readings[0].timestamp)
        last_ts = _ensure_utc(food_temp_readings[-1].timestamp)
        observed_span_hours = round(max(0.0, (last_ts - first_ts).total_seconds() / 3600.0), 2)

    danger_readings = [
        r for r in food_temp_readings if 5.0 < r.food_temperature < 60.0
    ]
    observed_danger_zone_hours = 0.0
    if len(danger_readings) >= 2:
        dz_first = _ensure_utc(danger_readings[0].timestamp)
        dz_last = _ensure_utc(danger_readings[-1].timestamp)
        observed_danger_zone_hours = round(max(0.0, (dz_last - dz_first).total_seconds() / 3600.0), 2)

    return {
        "food_type": batch.food_type,
        "storage_condition": batch.storage_condition,
        "hours_since_cooking": hours_since_cooking,
        "observed_span_hours": observed_span_hours,
        "observed_danger_zone_hours": observed_danger_zone_hours,
        "reading_count": len(readings),
        "latest_food_temperature": food_temps[-1] if food_temps else None,
        "avg_food_temperature": round(sum(food_temps) / len(food_temps), 2) if food_temps else None,
        "max_food_temperature": max(food_temps) if food_temps else None,
        "min_food_temperature": min(food_temps) if food_temps else None,
        "food_temp_variation": (
            round(max(food_temps) - min(food_temps), 2) if len(food_temps) >= 2 else 0.0 if food_temps else None
        ),
        "latest_ambient_temperature": ambient_temps[-1] if ambient_temps else None,
        "avg_ambient_temperature": (
            round(sum(ambient_temps) / len(ambient_temps), 2) if ambient_temps else None
        ),
        "latest_humidity": humidities[-1] if humidities else None,
        "avg_humidity": round(sum(humidities) / len(humidities), 2) if humidities else None,
        "latest_mq135_raw": mq135_vals[-1] if mq135_vals else None,
        "avg_mq135_raw": round(sum(mq135_vals) / len(mq135_vals), 2) if mq135_vals else None,
        "mq135_trend": round(mq135_vals[-1] - mq135_vals[0], 2) if len(mq135_vals) >= 2 else None,
        "latest_mq2_raw": mq2_vals[-1] if mq2_vals else None,
        "avg_mq2_raw": round(sum(mq2_vals) / len(mq2_vals), 2) if mq2_vals else None,
        "mq2_trend": round(mq2_vals[-1] - mq2_vals[0], 2) if len(mq2_vals) >= 2 else None,
    }
