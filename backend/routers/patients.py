"""Patients CRUD and secure profile photograph router."""



import os
import uuid
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session as DBSession
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from database import get_db
from models.models import Patient
from models.schemas import PatientCreate
from security import get_current_user, require_verified_doctor

router = APIRouter(prefix="/patients", tags=["Patients"])


# ---------------------------------------------------
# CREATE PATIENT
# ---------------------------------------------------



@router.post("/", status_code=201)
def create_patient(data: PatientCreate, db: DBSession = Depends(get_db)):

    # Check duplicate email (case insensitive)
    existing_patient = (
        db.query(Patient)
        .filter(func.lower(Patient.email) == data.email.lower())
        .first()
    )

    if existing_patient:
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )

    patient_data = data.model_dump()
    last_patient = db.query(Patient).order_by(Patient.id.desc()).first()
    next_number = (last_patient.id + 1) if last_patient else 1
    patient_data["patient_code"] = f"ULM-{next_number:06d}"
    patient = Patient(**patient_data)

    try:
        db.add(patient)
        db.commit()
    except IntegrityError:
        db.rollback()
        # In case of race condition where another process just inserted same email
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )

    db.refresh(patient)

    # ✅ Safe return as plain dict
    return patient.to_dict()


# ---------------------------------------------------
# GET PATIENT BY ID
# ---------------------------------------------------
@router.get("/{patient_id}")
def get_patient(patient_id: int, db: DBSession = Depends(get_db)):

    patient = (
        db.query(Patient)
        .filter(Patient.id == patient_id)
        .first()
    )

    if not patient:
        raise HTTPException(
            status_code=404,
            detail="Patient not found"
        )

    return patient.to_dict()


@router.put("/{patient_id}")
def update_patient(
    patient_id: int,
    data: dict,
    db: DBSession = Depends(get_db),
    me=Depends(get_current_user),
):
    require_verified_doctor(me)
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(404, "Patient not found")

    allowed = {
        "name", "email", "doctor_email", "condition", "target_angle",
        "date_of_birth", "age", "gender", "phone", "address",
        "emergency_contact", "injury_type", "injured_arm", "date_of_injury",
        "medical_history", "rehabilitation_stage", "pain_level",
        "doctor_observations",
    }
    for key, value in data.items():
        if key in allowed:
            setattr(patient, key, value)
    db.commit()
    db.refresh(patient)
    return patient.to_dict()


@router.post("/{patient_id}/photo")
async def upload_patient_photo(
    patient_id: int,
    photo_consent: bool = Form(...),
    photo: UploadFile = File(...),
    db: DBSession = Depends(get_db),
    me=Depends(get_current_user),
):
    require_verified_doctor(me)
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(404, "Patient not found")
    if not photo_consent:
        raise HTTPException(400, "Patient consent is required before storing a photograph")
    if photo.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(400, "Only JPEG, PNG or WebP images are allowed")

    content = await photo.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(413, "Photograph exceeds the 5 MB limit")

    try:
        from PIL import Image
        import io
        image = Image.open(io.BytesIO(content))
        image.verify()
    except Exception:
        raise HTTPException(400, "Invalid image file")

    os.makedirs("private/patient-photos", exist_ok=True)
    extension = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[photo.content_type]
    filename = f"patient-{patient_id}-{uuid.uuid4().hex}{extension}"
    path = os.path.join("private", "patient-photos", filename)
    with open(path, "wb") as output:
        output.write(content)

    patient.photo_path = path
    patient.photo_consent = True
    db.commit()
    db.refresh(patient)
    return patient.to_dict()


@router.get("/{patient_id}/photo")
def get_patient_photo(
    patient_id: int,
    db: DBSession = Depends(get_db),
    me=Depends(get_current_user),
):
    require_verified_doctor(me)
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient or not patient.photo_path or not os.path.exists(patient.photo_path):
        raise HTTPException(404, "Patient photograph not found")
    return FileResponse(patient.photo_path)


# ---------------------------------------------------
# GET PATIENT BY EMAIL
# ---------------------------------------------------
@router.get("/email/{email}")
def get_patient_by_email(email: str, db: DBSession = Depends(get_db)):

    patient = (
        db.query(Patient)
        .filter(func.lower(Patient.email) == email.lower())
        .first()
    )

    if not patient:
        raise HTTPException(
            status_code=404,
            detail="Patient not found"
        )

    return patient.to_dict()