"""Layer 1: Sensor and data-quality validation."""

from typing import List, Optional, Tuple
from backend.models import SensorReading
from backend.schemas import SensorQualitySummary

# DS18B20 returns -127.0 C when disconnected / CRC error on OneWire bus
DS18B20_DISCONNECTED_VALUE = -127.0


def is_valid_food_temperature(reading: SensorReading) -> Tuple[bool, Optional[str]]:
    """Validate food temperature reading from DS18B20."""
    if reading.ds18b20_status and reading.ds18b20_status.upper() not in {"OK", "CONNECTED"}:
        return False, f"DS18B20 reported status '{reading.ds18b20_status}'"
    temp = reading.food_temperature
    if temp is None:
        return False, "Food temperature is missing"
    if abs(temp - DS18B20_DISCONNECTED_VALUE) < 0.01:
        return False, "DS18B20 reported -127.0 C (disconnected)"
    if temp < -55.0 or temp > 125.0:
        return False, f"Food temperature {temp} C is outside DS18B20 physical range"
    return True, None


def is_valid_ambient_temperature(reading: SensorReading) -> Tuple[bool, Optional[str]]:
    """Validate ambient temperature reading from DHT22."""
    if reading.dht22_status and reading.dht22_status.upper() not in {"OK", "CONNECTED"}:
        return False, f"DHT22 reported status '{reading.dht22_status}'"
    temp = reading.ambient_temperature
    if temp is None:
        return False, "Ambient temperature is missing"
    if temp < -40.0 or temp > 80.0:
        return False, f"Ambient temperature {temp} C is outside DHT22 physical range"
    return True, None


def is_valid_humidity(reading: SensorReading) -> Tuple[bool, Optional[str]]:
    """Validate relative humidity reading from DHT22."""
    if reading.dht22_status and reading.dht22_status.upper() not in {"OK", "CONNECTED"}:
        return False, f"DHT22 reported status '{reading.dht22_status}'"
    hum = reading.humidity
    if hum is None:
        return False, "Humidity is missing"
    if hum < 0.0 or hum > 100.0:
        return False, f"Humidity {hum}% is outside 0-100% range"
    return True, None


def is_valid_gas_reading(
    raw_value: Optional[float],
    status: Optional[str],
    sensor_name: str,
) -> Tuple[bool, Optional[str]]:
    """Validate raw ADC reading from MQ gas sensor (not calibrated ppm)."""
    if status and status.upper() not in {"OK", "CONNECTED", "UNKNOWN"}:
        return False, f"{sensor_name} reported status '{status}'"
    if raw_value is None:
        return False, f"{sensor_name} raw reading is missing"
    if raw_value < 0:
        return False, f"{sensor_name} raw reading {raw_value} is negative"
    return True, None


def evaluate_sensor_quality(readings: List[SensorReading]) -> SensorQualitySummary:
    """Assess overall sensor and data quality across a batch's reading history."""
    if not readings:
        return SensorQualitySummary(
            overall_quality="NO_DATA",
            reading_count=0,
            valid_food_temp_count=0,
            valid_ambient_temp_count=0,
            valid_humidity_count=0,
            valid_mq135_count=0,
            valid_mq2_count=0,
            issues=["No sensor readings recorded for this batch yet."],
        )

    valid_food = 0
    valid_ambient = 0
    valid_humidity = 0
    valid_mq135 = 0
    valid_mq2 = 0
    issues_set = set()

    for r in readings:
        if r.sensor_status and r.sensor_status.upper() in {"DISCONNECTED", "ERROR", "OFFLINE"}:
            issues_set.add(f"Device reported overall sensor_status '{r.sensor_status}'.")

        ok_ft, err_ft = is_valid_food_temperature(r)
        if ok_ft:
            valid_food += 1
        elif err_ft:
            issues_set.add(err_ft)

        ok_at, err_at = is_valid_ambient_temperature(r)
        if ok_at:
            valid_ambient += 1
        elif err_at:
            issues_set.add(err_at)

        ok_hm, err_hm = is_valid_humidity(r)
        if ok_hm:
            valid_humidity += 1
        elif err_hm:
            issues_set.add(err_hm)

        ok_135, err_135 = is_valid_gas_reading(r.mq135_raw, r.mq135_status, "MQ-135")
        if ok_135:
            valid_mq135 += 1
        elif err_135:
            issues_set.add(err_135)

        ok_2, err_2 = is_valid_gas_reading(r.mq2_raw, r.mq2_status, "MQ-2")
        if ok_2:
            valid_mq2 += 1
        elif err_2:
            issues_set.add(err_2)

    total = len(readings)
    if valid_food == 0:
        overall = "POOR"
    elif (
        valid_food == total
        and valid_ambient == total
        and valid_humidity == total
        and (valid_mq135 == total or valid_mq2 == total)
    ):
        overall = "GOOD"
    else:
        overall = "PARTIAL"

    return SensorQualitySummary(
        overall_quality=overall,
        reading_count=total,
        valid_food_temp_count=valid_food,
        valid_ambient_temp_count=valid_ambient,
        valid_humidity_count=valid_humidity,
        valid_mq135_count=valid_mq135,
        valid_mq2_count=valid_mq2,
        issues=sorted(issues_set),
    )
