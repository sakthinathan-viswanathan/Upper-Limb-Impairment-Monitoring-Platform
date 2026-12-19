"""
RehabMonitor / Upper-Limb-Impairment-Monitoring-Platform
==========================================================
Single FastAPI Backend Entry Point
-----------------------------------
This used to be TWO separate backends (a Flask app on port 5000 for
auth/users/messaging/appointments, and a FastAPI app on port 8000 for
rehab sessions/patients/reports) sharing two different databases.

It is now ONE FastAPI application, served entirely by uvicorn, backed
by a single shared database.

Run:
    uvicorn main:app --reload --port 8000
"""

import os
from contextlib import asynccontextmanager

import uvicorn
from sqlalchemy import inspect, text
from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse

from database import engine, Base, SessionLocal

# Import every model so SQLAlchemy registers all tables before create_all()
from models.user import User
from models.notification import Notification
from models.message import Conversation, Message
from models.exercise_assignment import ExerciseAssignment
from models.appointment import Appointment
from models.doctor_verification import DoctorVerification
from models.models import Patient, RehabSession, SensorSession  # noqa: F401 (rehab tables)

from routers import auth, users, sessions, patients, reports, verification, sensors

# ── Create all tables on startup ────────────────────────────────────────────
Base.metadata.create_all(bind=engine)


def ensure_schema_extensions():
    """Apply additive columns needed by existing installations."""
    inspector = inspect(engine)
    patient_columns = {c["name"] for c in inspector.get_columns("patients")}
    session_columns = {c["name"] for c in inspector.get_columns("rehab_sessions")}
    patient_alters = {
        "patient_code": "VARCHAR(40)",
        "date_of_birth": "DATETIME",
        "age": "INTEGER",
        "gender": "VARCHAR(30)",
        "phone": "VARCHAR(40)",
        "address": "TEXT",
        "emergency_contact": "VARCHAR(160)",
        "injury_type": "VARCHAR(200)",
        "injured_arm": "VARCHAR(20)",
        "date_of_injury": "DATETIME",
        "medical_history": "TEXT",
        "rehabilitation_stage": "VARCHAR(120)",
        "pain_level": "INTEGER",
        "doctor_observations": "TEXT",
        "photo_path": "VARCHAR(300)",
        "photo_consent": "BOOLEAN",
        "doctor_id": "INTEGER",
        "device_id": "VARCHAR(100)",
    }
    session_alters = {
        "sensor_series": "JSON",
        "repetition_count": "INTEGER",
        "movement_features": "JSON",
        "emg_analysis": "JSON",
        "movement_prediction": "JSON",
        "monitoring_source": "VARCHAR(30)",
    }
    with engine.begin() as connection:
        if "sqlite" in str(engine.url):
            for name, sql_type in patient_alters.items():
                if name not in patient_columns:
                    connection.execute(text(f'ALTER TABLE patients ADD COLUMN "{name}" {sql_type}'))
            for name, sql_type in session_alters.items():
                if name not in session_columns:
                    connection.execute(text(f'ALTER TABLE rehab_sessions ADD COLUMN "{name}" {sql_type}'))

        sensor_columns = {c["name"] for c in inspector.get_columns("sensor_sessions")}
        if "summary_graph_path" not in sensor_columns:
            connection.execute(text(
                "ALTER TABLE sensor_sessions ADD COLUMN summary_graph_path VARCHAR(300)"
            ))


ensure_schema_extensions()

# ── Ensure output directories exist ─────────────────────────────────────────
os.makedirs("outputs/graphs", exist_ok=True)
os.makedirs("outputs/reports", exist_ok=True)
os.makedirs("private/verifications", exist_ok=True)
os.makedirs("private/patient-photos", exist_ok=True)

@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        # Seed a default admin only when explicitly enabled via env var.
        # This prevents accidental exposure of default credentials in production.
        seed_allowed = os.environ.get("SEED_DEFAULT_ADMIN", "false").lower() in ("1", "true", "yes")
        if seed_allowed and not db.query(User).filter_by(role="admin").first():
            admin = User(name="System Admin", email="admin@healthcare.dev", role="admin")
            admin.password = "Admin@1234"
            db.add(admin)
            db.commit()
            print("Default admin seeded -> admin@healthcare.dev / Admin@1234")
    finally:
        db.close()
    yield


app = FastAPI(
    title="Upper Limb Impairment Monitoring Platform API",
    description="Single consolidated FastAPI backend: auth, users, messaging, "
                 "appointments, notifications and rehab session monitoring.",
    version="2.0.0",
    lifespan=lifespan,
)

# ── CORS ─────────────────────────────────────────────────────────────────────
CORS_ORIGINS = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://localhost:3000"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Error handling ───────────────────────────────────────────────────────────
# The React frontend was originally written against the Flask backend and
# reads error text from `error.response.data.message`. Some newer FastAPI
# routes read `error.response.data.detail`. We return BOTH keys so every
# existing frontend call site keeps working unmodified.
@app.exception_handler(HTTPException)
async def http_exception_handler(request, exc: HTTPException):
    detail = exc.detail
    message = detail if isinstance(detail, str) else str(detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"message": message, "detail": detail},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "message": "Validation failed",
            "detail": exc.errors(),
            "errors": exc.errors(),
        },
    )


# ── Static files (graphs/PDFs; verification documents are private) ────────────
app.mount("/outputs/graphs", StaticFiles(directory="outputs/graphs"), name="graphs")
app.mount("/outputs/reports", StaticFiles(directory="outputs/reports"), name="reports")

# ── Routers (all mounted under /api, matching the old Flask + FastAPI paths) ─
app.include_router(auth.router, prefix="/api", tags=["Auth"])
app.include_router(users.router, prefix="/api", tags=["Users"])
app.include_router(sessions.router, prefix="/api/sessions", tags=["Sessions"])
app.include_router(patients.router, prefix="/api", tags=["Patients"])
app.include_router(reports.router, prefix="/api/reports", tags=["Reports"])
app.include_router(verification.router, prefix="/api", tags=["Verification"])
app.include_router(sensors.router, prefix="/api/sensors", tags=["Arduino Sensors"])


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Upper Limb Impairment Monitoring Platform API v2.0"}

if __name__ == "__main__":
    HOST = os.environ.get("HOST", "0.0.0.0")

    # Default to the same port used by the frontend Vite proxy.
    PORT = int(os.environ.get("PORT", "8000"))

    print(f"Starting FastAPI server on http://{HOST}:{PORT}")

    uvicorn.run(
        "main:app",
        host=HOST,
        port=PORT,
        reload=True,
    )