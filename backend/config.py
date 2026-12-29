"""Configuration settings for the FoodGuard backend."""

from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent
DATABASE_URL = os.getenv("FOODGUARD_DATABASE_URL", f"sqlite:///{(BASE_DIR / 'foodguard.db').as_posix()}")
UPLOAD_DIR = Path(os.getenv("FOODGUARD_UPLOAD_DIR", str(BASE_DIR / "uploads")))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# CORS origins for local React development (Vite default 5173, CRA default 3000)
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FOODGUARD_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

# Device connectivity threshold in seconds (for dashboard status)
DEVICE_ONLINE_WINDOW_SECONDS = int(os.getenv("FOODGUARD_DEVICE_ONLINE_WINDOW_SECONDS", "120"))

SUPPORTED_FOOD_TYPES = (
    "Cooked rice",
    "Dal/sambar",
    "Dry vegetable curry",
    "Curd rice",
)

SUPPORTED_STORAGE_CONDITIONS = (
    "Room temperature",
    "Refrigerated",
)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
