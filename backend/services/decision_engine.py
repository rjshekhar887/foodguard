"""Layer 2 & 3: Transparent hybrid screening decision engine.

FoodGuard is a screening aid, NOT a food-safety certification system.
- Layer 1: Sensor and data-quality validation.
- Layer 2: Conservative, documented time-temperature danger-zone rules.
- Layer 3: Supplementary ML status (explicitly NOT_TRAINED until a real dataset exists).
"""

from dataclasses import dataclass
from typing import Any, Dict, List

from backend.models import Batch, SensorReading
from backend.schemas import SensorQualitySummary
from backend.services.feature_engineering import extract_batch_features
from backend.services.sensor_validation import evaluate_sensor_quality

# Standard food-safety temperature danger zone (5 C to 60 C) for cooked TCS foods.
DANGER_ZONE_MIN_C = 5.0
DANGER_ZONE_MAX_C = 60.0
REFRIGERATED_WARNING_C = 8.0
REFRIGERATED_VIOLATION_C = 15.0


@dataclass
class ScreeningDecision:
    assessment_status: str
    assessment_reasons: List[str]
    sensor_quality: SensorQualitySummary
    safety_gate_status: str
    ml_status: str
    features: Dict[str, Any]


def evaluate_batch(batch: Batch, readings: List[SensorReading]) -> ScreeningDecision:
    """Run the 3-layer screening assessment on a batch and its readings."""
    sensor_quality = evaluate_sensor_quality(readings)
    features = extract_batch_features(batch, readings)
    reasons: List[str] = []

    ml_status = "NOT_TRAINED"

    # Layer 1 gate: require historical readings (>= 2 valid food temperature readings)
    if sensor_quality.reading_count == 0 or sensor_quality.valid_food_temp_count < 2:
        if sensor_quality.valid_food_temp_count == 0:
            reasons.append(
                "Insufficient valid food temperature readings to evaluate time-temperature conditions."
            )
        else:
            reasons.append(
                "Only 1 valid food temperature reading is available. Historical readings over time "
                "are required; a single reading cannot establish exposure duration, food safety, or spoilage."
            )
        if sensor_quality.issues:
            reasons.extend(sensor_quality.issues)
        return ScreeningDecision(
            assessment_status="INSUFFICIENT_DATA",
            assessment_reasons=reasons,
            sensor_quality=sensor_quality,
            safety_gate_status="INDETERMINATE",
            ml_status=ml_status,
            features=features,
        )

    hours_since_cooking = features["hours_since_cooking"]
    observed_span_hours = features["observed_span_hours"]
    observed_danger_zone_hours = features["observed_danger_zone_hours"]
    if hours_since_cooking < 0:
        reasons.append(
            f"Cooking timestamp appears to be in the future ({hours_since_cooking} hours); verify batch metadata."
        )
        return ScreeningDecision(
            assessment_status="INSUFFICIENT_DATA",
            assessment_reasons=reasons,
            sensor_quality=sensor_quality,
            safety_gate_status="INDETERMINATE",
            ml_status=ml_status,
            features=features,
        )

    latest_food_temp = features["latest_food_temperature"]
    max_food_temp = features["max_food_temperature"]
    in_danger_zone_now = DANGER_ZONE_MIN_C < latest_food_temp < DANGER_ZONE_MAX_C

    # Layer 2: Documented time-temperature safety gates based on observed sensor exposure duration
    if batch.storage_condition == "Room temperature":
        if observed_danger_zone_hours >= 4.0 and in_danger_zone_now:
            reasons.append(
                f"Observed sensor history shows food held in the {DANGER_ZONE_MIN_C}-{DANGER_ZONE_MAX_C} C "
                f"danger zone for {observed_danger_zone_hours} hours "
                f"(latest: {latest_food_temp} C, max: {max_food_temp} C)."
            )
            reasons.append("Observed exposure exceeds standard 4-hour danger-zone holding limit.")
            return ScreeningDecision(
                assessment_status="SAFETY_GATE_VIOLATION",
                assessment_reasons=reasons,
                sensor_quality=sensor_quality,
                safety_gate_status="VIOLATION",
                ml_status=ml_status,
                features=features,
            )

        if hours_since_cooking >= 2.0 and in_danger_zone_now:
            reasons.append(
                f"Cooked food at room temperature ({hours_since_cooking} hours since cooking, "
                f"observed sensor span: {observed_span_hours} hours) is in the "
                f"{DANGER_ZONE_MIN_C}-{DANGER_ZONE_MAX_C} C danger zone (latest: {latest_food_temp} C)."
            )
            reasons.append(
                "Manual review required: observed sensor history does not confirm 4+ hours of danger-zone "
                "exposure, so automated violation is not declared."
            )
            return ScreeningDecision(
                assessment_status="WARNING_REVIEW_REQUIRED",
                assessment_reasons=reasons,
                sensor_quality=sensor_quality,
                safety_gate_status="WARNING",
                ml_status=ml_status,
                features=features,
            )

    elif batch.storage_condition == "Refrigerated":
        if observed_span_hours >= 4.0 and latest_food_temp > REFRIGERATED_VIOLATION_C:
            reasons.append(
                f"Batch registered as Refrigerated has observed sensor history of {observed_span_hours} hours "
                f"with latest food temperature {latest_food_temp} C, above safe refrigeration."
            )
            return ScreeningDecision(
                assessment_status="SAFETY_GATE_VIOLATION",
                assessment_reasons=reasons,
                sensor_quality=sensor_quality,
                safety_gate_status="VIOLATION",
                ml_status=ml_status,
                features=features,
            )

        if hours_since_cooking >= 2.0 and latest_food_temp > REFRIGERATED_WARNING_C:
            reasons.append(
                f"Batch registered as Refrigerated has food temperature {latest_food_temp} C "
                f"(above {REFRIGERATED_WARNING_C} C) at {hours_since_cooking} hours since cooking."
            )
            reasons.append("Verify refrigeration cooling performance and review batch manually.")
            return ScreeningDecision(
                assessment_status="WARNING_REVIEW_REQUIRED",
                assessment_reasons=reasons,
                sensor_quality=sensor_quality,
                safety_gate_status="WARNING",
                ml_status=ml_status,
                features=features,
            )

    # No safety gate violation/warning detected; return MONITORING_ONLY with transparent explanation
    reasons.append(
        f"No time-temperature danger-zone violation detected ({hours_since_cooking} hours since cooking, "
        f"latest food temperature: {latest_food_temp} C)."
    )
    if sensor_quality.overall_quality != "GOOD":
        reasons.append(
            f"Sensor quality is {sensor_quality.overall_quality}; continue monitoring and check disconnected sensors."
        )
    reasons.append(
        "FoodGuard is a screening aid only: sensor readings and images cannot independently prove microbiological safety."
    )

    return ScreeningDecision(
        assessment_status="MONITORING_ONLY",
        assessment_reasons=reasons,
        sensor_quality=sensor_quality,
        safety_gate_status="PASS",
        ml_status=ml_status,
        features=features,
    )
