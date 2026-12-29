"""FastAPI application entrypoint for FoodGuard."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from backend.config import CORS_ORIGINS, UPLOAD_DIR
from backend.database import Base, SessionLocal, engine
from backend.routers import assessments, batches, dashboard, images, readings
from backend.schemas import HealthResponse


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Ensure SQLite tables and upload directory exist on startup."""
    Base.metadata.create_all(bind=engine)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    yield


app = FastAPI(
    title="FoodGuard API",
    description=(
        "Low-cost IoT-based cooked-food safety screening aid backend. "
        "Note: FoodGuard is a screening aid, NOT a food-safety certification system."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(batches.router)
app.include_router(readings.router)
app.include_router(assessments.router)
app.include_router(images.router)
app.include_router(dashboard.router)


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check():
    """Verify API and SQLite database connectivity."""
    db_status = "ok"
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"
    finally:
        db.close()

    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        service="foodguard-backend",
        database=db_status,
        timestamp=datetime.now(timezone.utc),
    )
