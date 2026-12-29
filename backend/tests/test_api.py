"""Automated end-to-end tests for the FoodGuard FastAPI backend."""

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import tempfile

import pytest
from fastapi.testclient import TestClient

# Point database and uploads to temporary paths before importing backend modules
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["FOODGUARD_DATABASE_URL"] = f"sqlite:///{(Path(_TMP_DIR.name) / 'test_foodguard.db').as_posix()}"
os.environ["FOODGUARD_UPLOAD_DIR"] = str(Path(_TMP_DIR.name) / "uploads")

from backend.database import Base, engine  # noqa: E402
from backend.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def cleanup_temp_dir():
    yield
    engine.dispose()
    _TMP_DIR.cleanup()


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["database"] == "ok"


def test_batch_registration_and_initial_insufficient_data():
    cooking_ts = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
    resp = client.post(
        "/api/batches",
        json={
            "food_type": "Cooked rice",
            "cooking_timestamp": cooking_ts,
            "storage_condition": "Room temperature",
            "device_id": "FOODGUARD_001",
        },
    )
    assert resp.status_code == 201
    batch = resp.json()
    assert batch["batch_id"].startswith("FG-")
    assert batch["food_type"] == "Cooked rice"

    assessment_resp = client.get(f"/api/assessment/{batch['batch_id']}")
    assert assessment_resp.status_code == 200
    assessment = assessment_resp.json()
    assert assessment["assessment_status"] == "INSUFFICIENT_DATA"
    assert assessment["ml_status"] == "NOT_TRAINED"


def test_reading_without_assigned_batch_returns_409():
    resp = client.post(
        "/api/readings",
        json={
            "device_id": "UNASSIGNED_ESP32",
            "food_temperature": 31.0,
            "sensor_status": "CONNECTED",
        },
    )
    assert resp.status_code == 409


def test_esp32_ingestion_and_time_temperature_gates():
    now = datetime.now(timezone.utc)
    # Register a batch cooked 2.5 hours ago at room temperature -> WARNING_REVIEW_REQUIRED
    cooking_ts = (now - timedelta(hours=2, minutes=30)).isoformat()
    batch_resp = client.post(
        "/api/batches",
        json={
            "food_type": "Dal/sambar",
            "cooking_timestamp": cooking_ts,
            "storage_condition": "Room temperature",
            "device_id": "FOODGUARD_001",
        },
    )
    assert batch_resp.status_code == 201
    batch_id = batch_resp.json()["batch_id"]

    # First reading -> single reading returns INSUFFICIENT_DATA (cannot establish history)
    first_resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_001",
            "timestamp": (now - timedelta(minutes=15)).isoformat(),
            "food_temperature": 33.0,
            "ambient_temperature": 29.2,
            "humidity": 65.0,
            "gas_readings": {
                "MQ_135": {"raw": 1450, "status": "OK"},
                "MQ_2": {"raw": 920, "status": "OK"},
            },
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    assert first_resp.status_code == 201
    assert first_resp.json()["assessment_status"] == "INSUFFICIENT_DATA"

    # Second reading -> now historical readings exist, 2.5h since cooking -> WARNING_REVIEW_REQUIRED
    second_resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_001",
            "timestamp": now.isoformat(),
            "food_temperature": 32.5,
            "ambient_temperature": 29.2,
            "humidity": 65.0,
            "gas_readings": {
                "MQ_135": {"raw": 1460, "status": "OK"},
                "MQ_2": {"raw": 925, "status": "OK"},
            },
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    assert second_resp.status_code == 201
    ingest_data = second_resp.json()
    assert ingest_data["reading"]["batch_id"] == batch_id
    assert ingest_data["reading"]["mq135_raw"] == 1460.0
    assert ingest_data["reading"]["mq2_raw"] == 925.0
    assert ingest_data["assessment_status"] == "WARNING_REVIEW_REQUIRED"

    # Register a batch cooked 5 hours ago with 4.5h of observed danger-zone readings -> SAFETY_GATE_VIOLATION
    old_cooking_ts = (now - timedelta(hours=5)).isoformat()
    old_batch = client.post(
        "/api/batches",
        json={
            "food_type": "Curd rice",
            "cooking_timestamp": old_cooking_ts,
            "storage_condition": "Room temperature",
            "device_id": "FOODGUARD_002",
        },
    ).json()
    client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_002",
            "timestamp": (now - timedelta(hours=4, minutes=30)).isoformat(),
            "food_temperature": 31.0,
            "ambient_temperature": 27.0,
            "humidity": 60.0,
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    viol_resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_002",
            "timestamp": now.isoformat(),
            "food_temperature": 28.0,
            "ambient_temperature": 27.0,
            "humidity": 60.0,
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    assert viol_resp.status_code == 201
    assert viol_resp.json()["assessment_status"] == "SAFETY_GATE_VIOLATION"

    # Verify batch history & dashboard summary
    batches = client.get("/api/batches").json()
    assert len(batches) == 2

    summary = client.get("/api/dashboard/summary").json()
    assert summary["total_batches"] == 2
    assert summary["active_batches"] == 2
    assert len(summary["devices"]) == 2
    assert len(summary["recent_alerts"]) >= 2

    detail = client.get(f"/api/batches/{old_batch['batch_id']}").json()
    assert len(detail["readings"]) == 2


def test_unvalidated_exposure_duration_does_not_declare_unsafe():
    """Cooking 5h ago with only 10 minutes of observed sensor history must not declare SAFETY_GATE_VIOLATION."""
    now = datetime.now(timezone.utc)
    batch_id = client.post(
        "/api/batches",
        json={
            "food_type": "Cooked rice",
            "cooking_timestamp": (now - timedelta(hours=5)).isoformat(),
            "storage_condition": "Room temperature",
            "device_id": "FOODGUARD_004",
        },
    ).json()["batch_id"]

    client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_004",
            "timestamp": (now - timedelta(minutes=10)).isoformat(),
            "food_temperature": 29.0,
            "ambient_temperature": 26.0,
            "humidity": 55.0,
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_004",
            "timestamp": now.isoformat(),
            "food_temperature": 28.5,
            "ambient_temperature": 26.0,
            "humidity": 55.0,
            "dht22_status": "OK",
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["assessment_status"] == "WARNING_REVIEW_REQUIRED"

    assessment = client.get(f"/api/assessment/{batch_id}").json()
    assert assessment["ml_status"] == "NOT_TRAINED"
    assert assessment["safety_gate_status"] == "WARNING"


def test_device_reassignment_routes_readings_to_new_batch():
    now = datetime.now(timezone.utc)
    batch_a = client.post(
        "/api/batches",
        json={
            "food_type": "Cooked rice",
            "cooking_timestamp": now.isoformat(),
            "storage_condition": "Refrigerated",
            "device_id": "FOODGUARD_005",
        },
    ).json()["batch_id"]
    batch_b = client.post(
        "/api/batches",
        json={
            "food_type": "Dal/sambar",
            "cooking_timestamp": now.isoformat(),
            "storage_condition": "Refrigerated",
        },
    ).json()["batch_id"]

    assign_resp = client.post(
        "/api/devices/FOODGUARD_005/assign",
        json={"batch_id": batch_b},
    )
    assert assign_resp.status_code == 200
    assert assign_resp.json()["active_batch_id"] == batch_b

    reading_resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_005",
            "food_temperature": 4.2,
            "ds18b20_status": "OK",
            "sensor_status": "CONNECTED",
        },
    )
    assert reading_resp.status_code == 201
    assert reading_resp.json()["reading"]["batch_id"] == batch_b
    assert len(client.get(f"/api/readings/{batch_a}").json()) == 0
    assert len(client.get(f"/api/readings/{batch_b}").json()) == 1


def test_disconnected_sensor_reading_handling():
    cooking_ts = (datetime.now(timezone.utc) - timedelta(minutes=20)).isoformat()
    batch_id = client.post(
        "/api/batches",
        json={
            "food_type": "Dry vegetable curry",
            "cooking_timestamp": cooking_ts,
            "storage_condition": "Refrigerated",
            "device_id": "FOODGUARD_003",
        },
    ).json()["batch_id"]

    # DS18B20 disconnected (-127.0)
    resp = client.post(
        "/api/readings",
        json={
            "device_id": "FOODGUARD_003",
            "food_temperature": -127.0,
            "ambient_temperature": 25.0,
            "humidity": 55.0,
            "ds18b20_status": "DISCONNECTED",
            "dht22_status": "OK",
            "sensor_status": "PARTIAL",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["assessment_status"] == "INSUFFICIENT_DATA"

    assessment = client.get(f"/api/assessment/{batch_id}").json()
    assert assessment["sensor_quality"]["overall_quality"] == "POOR"
    assert assessment["sensor_quality"]["valid_food_temp_count"] == 0


def test_image_upload_and_listing():
    cooking_ts = datetime.now(timezone.utc).isoformat()
    batch_id = client.post(
        "/api/batches",
        json={
            "food_type": "Cooked rice",
            "cooking_timestamp": cooking_ts,
            "storage_condition": "Refrigerated",
        },
    ).json()["batch_id"]

    upload_resp = client.post(
        f"/api/images/{batch_id}",
        files={"file": ("sample.jpg", b"\xff\xd8\xff\xe0fake-jpeg-bytes", "image/jpeg")},
    )
    assert upload_resp.status_code == 201
    img_data = upload_resp.json()
    assert img_data["batch_id"] == batch_id
    assert img_data["url"].startswith("/uploads/")

    bad_resp = client.post(
        f"/api/images/{batch_id}",
        files={"file": ("script.exe", b"not-an-image", "application/octet-stream")},
    )
    assert bad_resp.status_code == 400

    list_resp = client.get(f"/api/images/{batch_id}")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1
