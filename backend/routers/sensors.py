import asyncio
import logging
import os
import time
from collections import deque
from datetime import datetime, timezone
from threading import Lock
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import func

from database import get_db
from database import SessionLocal
from models.user import User
from models.models import RehabSession, Patient, SensorSession
from security import decode_access_token, get_current_user, require_verified_doctor
from services.arduino_service import arduino_bridge
from services.sensor_analysis import count_repetitions, analyze_emg, extract_movement_features
from services.movement_classifier import predict_movement
from services.graph_service import generate_sensor_graph, generate_sensor_summary_bar_graph
from services.pdf_service import generate_sensor_pdf_report

router = APIRouter()
logger = logging.getLogger(__name__)
_sample_buffer = deque(maxlen=10000)
_session_buffer = {}
_websocket_clients = {}
_websocket_clients_lock = Lock()
_active_sensor_readings = []
_active_readings_lock = Lock()


class SensorStart(BaseModel):
    port: str
    baud_rate: int = 9600
    patient_id: int | None = None
    patient_user_id: int | None = None
    session_id: int | None = None


class SensorReading(BaseModel):
    x: float
    y: float
    z: float
    emg: float
    timestamp: float | None = None
    patient_id: int
    session_id: int | None = None


def _broadcast(reading):
    with _websocket_clients_lock:
        clients = tuple(_websocket_clients.items())
    for ws, loop in clients:
        try:
            future = asyncio.run_coroutine_threadsafe(ws.send_json(reading), loop)
            future.add_done_callback(lambda result, client=ws: _handle_send_result(client, result))
        except RuntimeError:
            _remove_websocket_client(ws)


def _handle_send_result(websocket, future):
    try:
        future.result()
    except Exception as exc:
        logger.warning("Removing sensor WebSocket after send failure: %s", exc)
        _remove_websocket_client(websocket)


def _remove_websocket_client(websocket):
    with _websocket_clients_lock:
        _websocket_clients.pop(websocket, None)


def _handle_serial_reading(reading):
    associated_reading = {
        **reading,
        "patient_id": _session_buffer.get("patient_id"),
        "session_id": _session_buffer.get("session_id"),
        "sensor_session_id": _session_buffer.get("sensor_session_id"),
    }
    _sample_buffer.append(associated_reading)
    if _session_buffer.get("active"):
        with _active_readings_lock:
            _active_sensor_readings.append(associated_reading)
    _broadcast(associated_reading)


def _get_sensor_session(session_id: int, db, me):
    session = db.query(SensorSession).filter(SensorSession.id == session_id).first()
    if not session:
        raise HTTPException(404, "Sensor session not found")
    if me.role != "admin" and session.doctor_id != me.id:
        raise HTTPException(403, "You are not authorized to access this sensor session")
    return session


@router.get("/ports")
def list_serial_ports(me=Depends(get_current_user)):
    require_verified_doctor(me)
    try:
        import serial.tools.list_ports
        return {
            "ports": [{"port": p.device, "description": p.description} for p in serial.tools.list_ports.comports()]
        }
    except ImportError:
        raise HTTPException(503, "pyserial is not installed")


@router.post("/start")
def start_sensor_stream(payload: SensorStart, me=Depends(get_current_user), db=Depends(get_db)):
    require_verified_doctor(me)
    if _session_buffer.get("active"):
        raise HTTPException(409, "Stop the current sensor session before starting another")

    if payload.patient_id is None and payload.patient_user_id is None:
        raise HTTPException(422, "Select a patient from My Patients")

    if payload.patient_user_id:
        assigned_user = (
            db.query(User)
            .filter(
                User.id == payload.patient_user_id,
                User.role == "patient",
                User.assigned_doctor_id == me.id,
                User.doctor_accepted.is_(True),
            )
            .first()
        )
        if not assigned_user:
            raise HTTPException(403, "Select an accepted patient assigned to your doctor account")

        patient = (
            db.query(Patient)
            .filter(func.lower(Patient.email) == assigned_user.email.lower())
            .first()
        )
        if not patient:
            last_patient = db.query(Patient).order_by(Patient.id.desc()).first()
            next_number = (last_patient.id + 1) if last_patient else 1
            patient = Patient(
                name=assigned_user.name,
                email=assigned_user.email,
                doctor_email=me.email,
                doctor_id=me.id,
                condition=assigned_user.injury_type or "Upper Limb Rehabilitation",
                age=assigned_user.age,
                gender=assigned_user.gender,
                injury_type=assigned_user.injury_type,
                injured_arm=assigned_user.injured_arm,
                patient_code=f"ULM-{next_number:06d}",
            )
            db.add(patient)
            db.commit()
            db.refresh(patient)
        elif me.role != "admin":
            patient.doctor_id = me.id
            patient.doctor_email = me.email
            db.commit()
    else:
        patient = db.query(Patient).filter(Patient.id == payload.patient_id).first()
        if not patient:
            raise HTTPException(404, "Patient not found")
        if me.role != "admin":
            accepted_user = (
                db.query(User)
                .filter(
                    User.role == "patient",
                    User.assigned_doctor_id == me.id,
                    User.doctor_accepted.is_(True),
                    func.lower(User.email) == patient.email.lower(),
                )
                .first()
            )
            if patient.doctor_id != me.id and not accepted_user:
                raise HTTPException(403, "Patient is not assigned to your doctor account")

    if payload.session_id:
        session = db.query(RehabSession).filter(RehabSession.id == payload.session_id).first()
        if not session or session.patient_id != patient.id:
            raise HTTPException(404, "Rehabilitation session not found")
    sensor_session = SensorSession(
        patient_id=patient.id,
        doctor_id=me.id,
        port=payload.port,
        baud_rate=payload.baud_rate,
        status="recording",
    )
    db.add(sensor_session)
    db.commit()
    db.refresh(sensor_session)

    with _active_readings_lock:
        _active_sensor_readings.clear()
    _session_buffer["patient_id"] = patient.id
    _session_buffer["session_id"] = payload.session_id
    _session_buffer["sensor_session_id"] = sensor_session.id
    _session_buffer["doctor_id"] = me.id
    _session_buffer["started_at"] = time.time()
    _session_buffer["active"] = True
    arduino_bridge.add_listener(_handle_serial_reading)
    status = arduino_bridge.start(payload.port, payload.baud_rate)
    return {
        **status,
        "sensor_session_id": sensor_session.id,
        "patient_id": patient.id,
        "patient_user_id": payload.patient_user_id,
        "started_at": sensor_session.started_at.isoformat(),
    }


@router.post("/stop")
def stop_sensor_stream(me=Depends(get_current_user), db=Depends(get_db)):
    require_verified_doctor(me)
    sensor_session_id = _session_buffer.get("sensor_session_id")
    if not _session_buffer.get("active") or not sensor_session_id:
        raise HTTPException(409, "There is no active sensor session to stop")
    if me.role != "admin" and _session_buffer.get("doctor_id") != me.id:
        raise HTTPException(403, "You are not authorized to stop this sensor session")

    arduino_bridge.remove_listener(_handle_serial_reading)
    status = arduino_bridge.stop()
    _session_buffer["active"] = False
    with _active_readings_lock:
        readings = list(_active_sensor_readings)

    sensor_session = _get_sensor_session(sensor_session_id, db, me)
    ended_at = datetime.now(timezone.utc)
    sensor_session.ended_at = ended_at
    sensor_session.duration_secs = max(0.0, time.time() - _session_buffer["started_at"])
    sensor_session.sensor_series = readings
    sensor_session.sample_count = len(readings)
    sensor_session.status = "completed" if readings else "empty"

    if readings:
        repetition = count_repetitions(readings)
        sensor_session.repetition_count = repetition["repetition_count"]
        emg_analysis = analyze_emg([row["emg"] for row in readings])
        if any(row.get("emg_status") for row in readings):
            emg_analysis["device_status_counts"] = {
                label: sum(1 for row in readings if row.get("emg_status") == label)
                for label in ("LOW", "MILD", "HIGH")
            }
        sensor_session.emg_analysis = emg_analysis
        sensor_session.movement_features = extract_movement_features(readings)
        sensor_session.movement_prediction = predict_movement(sensor_session.movement_features)
        patient = db.query(Patient).filter(Patient.id == sensor_session.patient_id).first()
        graph_path = generate_sensor_graph(
            readings, patient.name, sensor_session.id
        )
        summary_graph_path = generate_sensor_summary_bar_graph(
            readings, patient.name, sensor_session.id
        )
        report_path = generate_sensor_pdf_report(
            patient.to_dict(),
            sensor_session.to_dict(),
            graph_path,
            summary_graph_path,
        )
        sensor_session.graph_path = graph_path
        sensor_session.summary_graph_path = summary_graph_path
        sensor_session.pdf_path = report_path

    db.commit()
    db.refresh(sensor_session)
    return {
        **status,
        "session": sensor_session.to_dict(),
        "message": (
            "Sensor session saved and report generated."
            if readings else "Sensor session stopped, but no valid readings were received."
        ),
    }


@router.get("/status")
def sensor_status(me=Depends(get_current_user)):
    require_verified_doctor(me)
    return {
        **arduino_bridge.status,
        "last_reading": arduino_bridge.last_reading,
        "buffered_samples": len(_sample_buffer),
        "session": _session_buffer,
    }


@router.get("/sessions/patient/{patient_id}")
def get_patient_sensor_sessions(
    patient_id: int,
    me=Depends(get_current_user),
    db=Depends(get_db),
):
    require_verified_doctor(me)
    query = db.query(SensorSession).filter(SensorSession.patient_id == patient_id)
    if me.role != "admin":
        query = query.filter(SensorSession.doctor_id == me.id)
    return [session.to_dict() for session in query.order_by(SensorSession.started_at.desc()).all()]


@router.get("/sessions/patient-user/{patient_user_id}")
def get_patient_user_sensor_sessions(
    patient_user_id: int,
    me=Depends(get_current_user),
    db=Depends(get_db),
):
    require_verified_doctor(me)
    user_query = db.query(User).filter(
        User.id == patient_user_id,
        User.role == "patient",
    )
    if me.role != "admin":
        user_query = user_query.filter(
            User.assigned_doctor_id == me.id,
            User.doctor_accepted.is_(True),
        )
    patient_user = user_query.first()
    if not patient_user:
        raise HTTPException(404, "Patient is not in your My Patients list")

    rehab_patient = (
        db.query(Patient)
        .filter(func.lower(Patient.email) == patient_user.email.lower())
        .first()
    )
    if not rehab_patient:
        return []

    query = db.query(SensorSession).filter(SensorSession.patient_id == rehab_patient.id)
    if me.role != "admin":
        query = query.filter(SensorSession.doctor_id == me.id)
    return [session.to_dict() for session in query.order_by(SensorSession.started_at.desc()).all()]


@router.get("/sessions/{session_id}/graph")
def get_sensor_session_graph(
    session_id: int,
    me=Depends(get_current_user),
    db=Depends(get_db),
):
    require_verified_doctor(me)
    session = _get_sensor_session(session_id, db, me)
    if not session.graph_path or not os.path.isfile(session.graph_path):
        raise HTTPException(404, "Sensor session graph is not available")
    return FileResponse(session.graph_path, media_type="image/png")


@router.get("/sessions/{session_id}/report")
def download_sensor_session_report(
    session_id: int,
    me=Depends(get_current_user),
    db=Depends(get_db),
):
    require_verified_doctor(me)
    session = _get_sensor_session(session_id, db, me)
    if not session.pdf_path or not os.path.isfile(session.pdf_path):
        raise HTTPException(404, "Sensor session report is not available")
    return FileResponse(
        session.pdf_path,
        media_type="application/pdf",
        filename=os.path.basename(session.pdf_path),
    )


@router.get("/sessions/{session_id}/summary-graph")
def get_sensor_session_summary_graph(
    session_id: int,
    me=Depends(get_current_user),
    db=Depends(get_db),
):
    require_verified_doctor(me)
    session = _get_sensor_session(session_id, db, me)
    if not session.summary_graph_path or not os.path.isfile(session.summary_graph_path):
        raise HTTPException(404, "Sensor session summary graph is not available")
    return FileResponse(session.summary_graph_path, media_type="image/png")


@router.post("/reading")
def receive_sensor_reading(payload: SensorReading, me=Depends(get_current_user), db=Depends(get_db)):
    require_verified_doctor(me)
    patient = db.query(Patient).filter(Patient.id == payload.patient_id).first()
    if not patient:
        raise HTTPException(404, "Patient not found")
    reading = payload.model_dump()
    reading["timestamp"] = reading["timestamp"] or time.time()
    reading["acceleration_magnitude"] = (
        reading["x"] ** 2 + reading["y"] ** 2 + reading["z"] ** 2
    ) ** 0.5
    _sample_buffer.append(reading)
    _broadcast(reading)

    if payload.session_id:
        session = db.query(RehabSession).filter(RehabSession.id == payload.session_id).first()
        if session and session.patient_id == payload.patient_id:
            sensor_series = list(session.sensor_series or [])
            sensor_series.append(reading)
            session.sensor_series = sensor_series[-10000:]
            repetition = count_repetitions(sensor_series)
            session.repetition_count = repetition["repetition_count"]
            emg = analyze_emg([r["emg"] for r in sensor_series])
            session.emg_analysis = emg
            session.movement_features = extract_movement_features(sensor_series)
            db.commit()

    return {"accepted": True, "timestamp": reading["timestamp"]}


@router.post("/analyze/{session_id}")
def analyze_session(session_id: int, me=Depends(get_current_user), db=Depends(get_db)):
    require_verified_doctor(me)
    session = db.query(RehabSession).filter(RehabSession.id == session_id).first()
    if not session:
        raise HTTPException(404, "Session not found")
    series = list(session.sensor_series or [])
    repetition = count_repetitions(series)
    emg = analyze_emg([r["emg"] for r in series])
    features = extract_movement_features(series)
    session.repetition_count = repetition["repetition_count"]
    session.emg_analysis = emg
    session.movement_features = features
    session.movement_prediction = predict_movement(features)
    db.commit()
    db.refresh(session)
    return session.to_dict()


@router.websocket("/ws")
async def sensor_websocket(websocket: WebSocket):
    await websocket.accept()
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return
    try:
        payload = decode_access_token(token)
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == int(payload["sub"])).first()
        finally:
            db.close()
        if not user or user.role not in ("doctor", "admin"):
            await websocket.close(code=1008)
            return
        if user.role == "doctor" and not user.verified:
            await websocket.close(code=1008)
            return
    except Exception:
        await websocket.close(code=1008)
        return

    loop = asyncio.get_running_loop()
    with _websocket_clients_lock:
        _websocket_clients[websocket] = loop
    try:
        await websocket.send_json({
            "type": "status",
            **arduino_bridge.status,
            "last_reading": arduino_bridge.last_reading,
        })
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        _remove_websocket_client(websocket)
