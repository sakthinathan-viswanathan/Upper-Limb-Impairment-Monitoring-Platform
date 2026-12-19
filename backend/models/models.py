"""
SQLAlchemy Database Models
==========================
Tables:
  - patients       : user accounts
  - rehab_sessions : each 30-second monitoring session
  - session_angles : raw angle readings (timeseries)
"""

from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, Float, String, Text,
    DateTime, ForeignKey, JSON, Enum, Boolean, Index
)
from sqlalchemy.orm import relationship
import enum

from database import Base


class InjuryStatus(str, enum.Enum):
    IMPROVING     = "improving"
    STABLE        = "stable"
    NEEDS_ATTENTION = "needs_attention"
    FIRST_SESSION = "first_session"


# ── Patient ────────────────────────────────────────────────────────────────────
class Patient(Base):
    __tablename__ = "patients"

    id           = Column(Integer, primary_key=True, index=True)
    name         = Column(String(120), nullable=False)
    email        = Column(String(180), unique=True, nullable=False, index=True)
    doctor_email = Column(String(180), nullable=False)          # who gets the report
    condition    = Column(String(200), default="Shoulder Rehabilitation")
    target_angle = Column(Float, default=90.0)                  # target ROM in degrees
    patient_code = Column(String(40), unique=True, index=True, nullable=True)
    date_of_birth = Column(DateTime, nullable=True)
    age = Column(Integer, nullable=True)
    gender = Column(String(30), nullable=True)
    phone = Column(String(40), nullable=True)
    address = Column(Text, nullable=True)
    emergency_contact = Column(String(160), nullable=True)
    injury_type = Column(String(200), nullable=True)
    injured_arm = Column(String(20), nullable=True)
    date_of_injury = Column(DateTime, nullable=True)
    medical_history = Column(Text, nullable=True)
    rehabilitation_stage = Column(String(120), nullable=True)
    pain_level = Column(Integer, nullable=True)
    doctor_observations = Column(Text, nullable=True)
    photo_path = Column(String(300), nullable=True)
    photo_consent = Column(Boolean, default=False)
    doctor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    device_id = Column(String(100), nullable=True)
    created_at   = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    sessions = relationship("RehabSession", back_populates="patient",
                            cascade="all, delete-orphan")
    sensor_sessions = relationship("SensorSession", back_populates="patient",
                                   cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "doctor_email": self.doctor_email,
            "condition": self.condition,
            "target_angle": self.target_angle,
            "patient_code": self.patient_code,
            "date_of_birth": self.date_of_birth.isoformat() if self.date_of_birth else None,
            "age": self.age,
            "gender": self.gender,
            "phone": self.phone,
            "address": self.address,
            "emergency_contact": self.emergency_contact,
            "injury_type": self.injury_type,
            "injured_arm": self.injured_arm,
            "date_of_injury": self.date_of_injury.isoformat() if self.date_of_injury else None,
            "medical_history": self.medical_history,
            "rehabilitation_stage": self.rehabilitation_stage,
            "pain_level": self.pain_level,
            "doctor_observations": self.doctor_observations,
            "photo_path": self.photo_path,
            "photo_consent": bool(self.photo_consent),
            "doctor_id": self.doctor_id,
            "created_at": self.created_at.isoformat(),
        }


# ── Rehab Session ──────────────────────────────────────────────────────────────
class RehabSession(Base):
    __tablename__ = "rehab_sessions"

    id              = Column(Integer, primary_key=True, index=True)
    patient_id      = Column(Integer, ForeignKey("patients.id"), nullable=False)

    # ── Core metrics ──────────────────────────────────────────────────────────
    avg_angle       = Column(Float, nullable=False)
    max_angle       = Column(Float, nullable=False)
    min_angle       = Column(Float, nullable=False)
    accuracy        = Column(Float, nullable=False)   # % match to target angle
    consistency     = Column(Float, nullable=False)   # std deviation (lower = better)
    duration_secs   = Column(Integer, default=30)
    frame_count     = Column(Integer, default=0)

    # ── Injury tracking ───────────────────────────────────────────────────────
    injury_status   = Column(Enum(InjuryStatus), default=InjuryStatus.FIRST_SESSION)
    angle_delta     = Column(Float, default=0.0)       # vs previous session

    # ── File paths ────────────────────────────────────────────────────────────
    graph_path      = Column(String(300), nullable=True)   # angle-vs-time PNG
    progress_path   = Column(String(300), nullable=True)   # multi-session PNG
    pdf_path        = Column(String(300), nullable=True)   # full PDF report

    # ── Raw data ──────────────────────────────────────────────────────────────
    angle_series    = Column(JSON, default=list)  # [{t: 0.5, angle: 85.3}, ...]
    sensor_series = Column(JSON, default=list)
    repetition_count = Column(Integer, default=0)
    movement_features = Column(JSON, default=dict)
    emg_analysis = Column(JSON, default=dict)
    movement_prediction = Column(JSON, default=dict)
    monitoring_source = Column(String(30), default="mediapipe")

    # ── Notes ─────────────────────────────────────────────────────────────────
    doctor_notes    = Column(Text, default="")
    created_at      = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    patient = relationship("Patient", back_populates="sessions")

    def to_dict(self):
        return {
            "id":             self.id,
            "patient_id":     self.patient_id,
            "avg_angle":      self.avg_angle,
            "max_angle":      self.max_angle,
            "min_angle":      self.min_angle,
            "accuracy":       self.accuracy,
            "consistency":    self.consistency,
            "duration_secs":  self.duration_secs,
            "frame_count":    self.frame_count,
            "injury_status":  self.injury_status.value if self.injury_status else None,
            "angle_delta":    self.angle_delta,
            "graph_path":     self.graph_path,
            "progress_path":  self.progress_path,
            "pdf_path":       self.pdf_path,
            "angle_series":   self.angle_series,
            "sensor_series": self.sensor_series,
            "repetition_count": self.repetition_count,
            "movement_features": self.movement_features,
            "emg_analysis": self.emg_analysis,
            "movement_prediction": self.movement_prediction,
            "monitoring_source": self.monitoring_source,
            "doctor_notes":   self.doctor_notes,
            "created_at":     self.created_at.isoformat(),
        }


class SensorSession(Base):
    __tablename__ = "sensor_sessions"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False, index=True)
    doctor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    port = Column(String(30), nullable=False)
    baud_rate = Column(Integer, nullable=False, default=9600)
    status = Column(String(20), nullable=False, default="recording")
    started_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    ended_at = Column(DateTime, nullable=True)
    duration_secs = Column(Float, nullable=False, default=0.0)
    sample_count = Column(Integer, nullable=False, default=0)
    sensor_series = Column(JSON, nullable=False, default=list)
    repetition_count = Column(Integer, nullable=False, default=0)
    emg_analysis = Column(JSON, nullable=False, default=dict)
    movement_features = Column(JSON, nullable=False, default=dict)
    movement_prediction = Column(JSON, nullable=False, default=dict)
    graph_path = Column(String(300), nullable=True)
    summary_graph_path = Column(String(300), nullable=True)
    pdf_path = Column(String(300), nullable=True)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))

    patient = relationship("Patient", back_populates="sensor_sessions")

    def to_dict(self):
        return {
            "id": self.id,
            "patient_id": self.patient_id,
            "doctor_id": self.doctor_id,
            "port": self.port,
            "baud_rate": self.baud_rate,
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "ended_at": self.ended_at.isoformat() if self.ended_at else None,
            "duration_secs": self.duration_secs,
            "sample_count": self.sample_count,
            "repetition_count": self.repetition_count,
            "emg_analysis": self.emg_analysis or {},
            "movement_features": self.movement_features or {},
            "movement_prediction": self.movement_prediction or {},
            "graph_available": bool(self.graph_path),
            "summary_graph_available": bool(self.summary_graph_path),
            "report_available": bool(self.pdf_path),
        }