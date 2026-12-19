"""
Doctor Verification Router
=============================
Face Image + Government ID + Medical Certificate -> AI Verification -> Identity Confirmed

    POST   /api/doctors/verify-certificate   (doctor)  submit the 3 documents
    GET    /api/doctors/verification-status  (doctor)  check own latest status
    GET    /api/admin/verifications          (admin)   list submissions (optional ?status=)
    GET    /api/admin/verifications/{id}     (admin)   full detail of one submission
    POST   /api/admin/verifications/{id}/review (admin) approve/reject
"""

import os
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from database import get_db
from security import get_current_user
from models.user import User
from models.doctor_verification import DoctorVerification
from schemas_verification import VerificationReviewRequest
from services.verification_service import run_verification

router = APIRouter()

UPLOAD_ROOT = os.path.join("private", "verifications")
LEGACY_UPLOAD_ROOT = os.path.join("outputs", "verifications")
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_FILE_SIZE_MB = 8


def _save_upload(file: UploadFile, doctor_id: int, label: str) -> str:
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(422, f"{label}: unsupported file type ({file.content_type})")

    doctor_dir = os.path.join(UPLOAD_ROOT, str(doctor_id))
    os.makedirs(doctor_dir, exist_ok=True)

    ext = os.path.splitext(file.filename or "")[1] or ".jpg"
    filename = f"{label}_{uuid.uuid4().hex[:8]}{ext}"
    dest_path = os.path.join(doctor_dir, filename)

    contents = file.file.read()
    if len(contents) > MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(422, f"{label}: file too large (max {MAX_FILE_SIZE_MB}MB)")

    with open(dest_path, "wb") as f:
        f.write(contents)

    return dest_path


# DOCTOR: submit documents for verification

@router.post("/doctors/verify-certificate", status_code=201)
def verify_certificate(
    face_image: UploadFile = File(...),
    government_id: UploadFile = File(...),
    medical_certificate: UploadFile = File(...),
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if me.role not in ("doctor", "admin"):
        raise HTTPException(403, "Only doctors can submit verification documents")

    # A new attempt must earn access again; the latest admin decision or
    # automatic result is the only authority for the current account state.
    if me.role == "doctor":
        me.verified = False

    face_path = _save_upload(face_image, me.id, "face")
    id_path = _save_upload(government_id, me.id, "govid")
    cert_path = _save_upload(medical_certificate, me.id, "cert")

    result = run_verification(
        account_name=me.name,
        face_image_path=face_path,
        government_id_path=id_path,
        medical_certificate_path=cert_path,
        doctor_id=me.id,
    )

    record = DoctorVerification(
        doctor_id=me.id,
        face_image_path=face_path,
        government_id_path=id_path,
        medical_certificate_path=cert_path,
        government_id_ocr_text=result.get("government_id_ocr_text"),
        medical_certificate_ocr_text=result.get("medical_certificate_ocr_text"),
        extracted_id_name=result.get("extracted_id_name"),
        extracted_id_number=result.get("extracted_id_number"),
        extracted_cert_name=result.get("extracted_cert_name"),
        extracted_registration_number=result.get("extracted_registration_number"),
        extracted_issuing_authority=result.get("extracted_issuing_authority"),
        face_match_score=result.get("face_match_score"),
        name_match_score=result.get("name_match_score"),
        field_completeness_score=result.get("field_completeness_score"),
        overall_score=result.get("overall_score"),
        # Automated checks are retained in scores and AI notes for admins,
        # but never decide the doctor's account status.
        status="pending",
        ai_notes=result.get("ai_notes"),
    )
    db.add(record)

<<<<<<< HEAD
    # AI results are advisory; only an admin can approve a doctor.
    record.status = "pending"
    me.verified = False

=======
>>>>>>> a4c999f3b5445cc0778a6d9d11886326f716da8c
    try:
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to save verification: {str(e)}")

    db.refresh(record)
    response = record.to_dict()
    response["doctorVerified"] = bool(me.verified)
    return response


# DOCTOR: check own latest verification status

@router.get("/doctors/verification-status")
def verification_status(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    if me.role not in ("doctor", "admin"):
        raise HTTPException(403, "Forbidden")

    record = (
        db.query(DoctorVerification)
        .filter_by(doctor_id=me.id)
        .order_by(DoctorVerification.created_at.desc())
        .first()
    )
    if not record:
        return {"status": "not_submitted", "doctorVerified": bool(me.verified)}
    response = record.to_dict()
    response["doctorVerified"] = bool(me.verified)
    return response


# ADMIN: list submissions, optionally filtered by status

@router.get("/admin/verifications")
def list_verifications(
    status: str = None,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if me.role != "admin":
        raise HTTPException(403, "Forbidden")

    q = db.query(DoctorVerification)
    if status:
        q = q.filter_by(status=status)
    records = q.order_by(DoctorVerification.created_at.desc()).all()

    result = []
    for r in records:
        d = r.to_dict()
        doctor = db.query(User).filter(User.id == r.doctor_id).first()
        d["doctorName"] = doctor.name if doctor else "Unknown"
        d["doctorEmail"] = doctor.email if doctor else ""
        result.append(d)
    return {"verifications": result}


# ADMIN: full detail of one submission

@router.get("/admin/verifications/{verification_id}")
def get_verification_detail(
    verification_id: int,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if me.role != "admin":
        raise HTTPException(403, "Forbidden")

    record = db.query(DoctorVerification).filter_by(id=verification_id).first()
    if not record:
        raise HTTPException(404, "Verification not found")

    doctor = db.query(User).filter(User.id == record.doctor_id).first()
    d = record.to_dict()
    d["doctorName"] = doctor.name if doctor else "Unknown"
    d["doctorEmail"] = doctor.email if doctor else ""
    d["doctorVerified"] = bool(doctor.verified) if doctor else False
    return d


# ADMIN: view an uploaded document

@router.get("/admin/verifications/{verification_id}/documents/{document_type}")
def get_verification_document(
    verification_id: int,
    document_type: str,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if me.role != "admin":
        raise HTTPException(403, "Forbidden")

    record = db.query(DoctorVerification).filter_by(id=verification_id).first()
    if not record:
        raise HTTPException(404, "Verification not found")

    document_paths = {
        "face": record.face_image_path,
        "government-id": record.government_id_path,
        "medical-certificate": record.medical_certificate_path,
    }
    document_path = document_paths.get(document_type)
    if not document_path:
        raise HTTPException(404, "Document not found")

    absolute_path = os.path.abspath(document_path)
    allowed_roots = (
        os.path.abspath(UPLOAD_ROOT),
        os.path.abspath(LEGACY_UPLOAD_ROOT),
    )
    try:
        is_allowed_path = any(
            os.path.commonpath((root, absolute_path)) == root
            for root in allowed_roots
        )
    except ValueError:
        is_allowed_path = False
    if not is_allowed_path:
        raise HTTPException(404, "Document not found")
    if not os.path.isfile(absolute_path):
        raise HTTPException(404, "Document not found")

    return FileResponse(absolute_path)


# ADMIN: approve or reject a submission

@router.post("/admin/verifications/{verification_id}/review")
def review_verification(
    verification_id: int,
    data: VerificationReviewRequest,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    if me.role != "admin":
        raise HTTPException(403, "Forbidden")

    decision = (data.decision or "").lower()
    if decision not in ("verified", "rejected"):
        raise HTTPException(422, "decision must be 'verified' or 'rejected'")

    record = db.query(DoctorVerification).filter_by(id=verification_id).first()
    if not record:
        raise HTTPException(404, "Verification not found")

    record.status = decision
    record.review_notes = (data.notes or "").strip()
    record.reviewer_id = me.id
    record.reviewed_at = datetime.now(timezone.utc)

    doctor = db.query(User).filter(User.id == record.doctor_id).first()
    latest_record = (
        db.query(DoctorVerification)
        .filter_by(doctor_id=record.doctor_id)
        .order_by(DoctorVerification.created_at.desc(), DoctorVerification.id.desc())
        .first()
    )
    if doctor and latest_record and latest_record.id == record.id:
        doctor.verified = decision == "verified"

    try:
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to save review: {str(e)}")

    db.refresh(record)
    response = record.to_dict()
    response["doctorVerified"] = bool(doctor.verified) if doctor else False
    return response