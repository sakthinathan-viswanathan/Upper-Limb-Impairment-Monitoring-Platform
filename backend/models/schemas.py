"""Pydantic request/response schemas for sessions."""

from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime


class AnglePoint(BaseModel):
    t: float        # seconds since start
    angle: float    # elbow angle in degrees


class SessionCreateRequest(BaseModel):
    patient_id:   int
    angle_series: List[AnglePoint]
    duration_secs: int = 30
    doctor_notes: str = ""
    sensor_series: List[dict] = Field(default_factory=list)
    repetition_count: int = 0
    movement_features: Optional[dict] = None
    emg_analysis: Optional[dict] = None
    movement_prediction: Optional[dict] = None
    monitoring_source: str = "mediapipe"


class SessionResponse(BaseModel):
    id:            int
    patient_id:    int
    avg_angle:     float
    max_angle:     float
    min_angle:     float
    accuracy:      float
    consistency:   float
    injury_status: str
    angle_delta:   float
    graph_path:    Optional[str]
    progress_path: Optional[str]
    pdf_path:      Optional[str]
    created_at:    datetime

    class Config:
        from_attributes = True


class PatientCreate(BaseModel):
    name:         str = Field(..., min_length=2)
    email:        str
    doctor_email: str
    condition:    str = "Shoulder Rehabilitation"
    target_angle: float = 90.0
    date_of_birth: Optional[datetime] = None
    age: Optional[int] = Field(default=None, ge=0, le=130)
    gender: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    emergency_contact: Optional[str] = None
    injury_type: Optional[str] = None
    injured_arm: Optional[str] = Field(default=None, pattern="^(Left|Right|Both)$")
    date_of_injury: Optional[datetime] = None
    medical_history: Optional[str] = None
    rehabilitation_stage: Optional[str] = None
    pain_level: Optional[int] = Field(default=None, ge=0, le=10)
    doctor_observations: Optional[str] = None
    photo_consent: bool = False