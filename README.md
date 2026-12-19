# 🏥 RehabMonitor – Real-Time Rehabilitation Monitoring System

Production-ready full-stack rehabilitation monitoring system using MediaPipe Pose for real-time joint angle detection.

> **Single backend:** the entire API (auth, users, doctors, messaging,
> notifications, appointments, and rehab session monitoring) is served by
> **one FastAPI application**, run with **one `uvicorn` process**, backed
> by **one database**. There is no separate Flask server anymore — earlier
> versions of this project ran two backends (Flask on port 5000 + FastAPI
> on port 8000); everything has been consolidated into the FastAPI app
> described below.

---

## 📁 Complete Folder Structure

```
rehab-monitor/
├── backend/
│   ├── main.py                          # Single FastAPI entry point (auth + rehab)
│   ├── database.py                      # Shared SQLAlchemy engine + get_db dependency
│   ├── security.py                      # JWT + password hashing + get_current_user
│   ├── schemas_auth.py                  # Pydantic: register/login
│   ├── schemas_user.py                  # Pydantic: profile/messages/appointments/etc
│   ├── requirements.txt
│   ├── .env.example
│   ├── outputs/
│   │   ├── graphs/                      # Generated PNG charts
│   │   └── reports/                     # Generated PDF reports
│   ├── models/
│   │   ├── models.py                    # Patient + RehabSession SQLAlchemy models
│   │   ├── schemas.py                   # Pydantic request/response schemas (sessions)
│   │   ├── user.py                      # User model (auth + doctor profile fields)
│   │   ├── notification.py              # Notification model
│   │   ├── message.py                   # Conversation + Message models
│   │   ├── exercise_assignment.py       # ExerciseAssignment model
│   │   └── appointment.py               # Appointment model
│   ├── routers/
│   │   ├── auth.py                      # POST /register, /login
│   │   ├── users.py                     # profile, doctors, messages, appointments, dashboards
│   │   ├── sessions.py                  # POST /submit, GET /patient/:id
│   │   ├── patients.py                  # Patient CRUD
│   │   └── reports.py                   # PDF download endpoint
│   └── services/
│       ├── injury_detection.py          # Metrics + injury classification logic
│       ├── graph_service.py             # Matplotlib chart generation
│       ├── pdf_service.py               # ReportLab PDF generation
│       └── email_service.py             # SMTP email with attachment
│
└── frontend/
    ├── index.html
    ├── vite.config.js                   # Proxies /api and /rehab → single FastAPI backend
    ├── package.json
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css                    # Global dark theme + animations
        ├── hooks/
        │   └── useMediaPipe.js          # MediaPipe Pose lifecycle hook
        ├── utils/
        │   ├── api.js                   # Axios client (auth/users)
        │   ├── rehabApi.js              # Axios client (rehab sessions) — same backend
        │   └── angleUtils.js            # Angle math + session stats
        ├── components/                  # Dashboard panels, chat, appointments, etc.
        ├── dashboards/                  # Patient / Doctor / Admin dashboards
        └── rehab/
            ├── MonitoringSession.jsx    # ⭐ Main: webcam + timer + live chart
            └── SessionHistory.jsx       # Past sessions + progress chart
```

---

## 🔄 Complete Workflow

```
Patient clicks "Start 30-Second Monitoring"
     ↓
useMediaPipe hook loads MediaPipe Pose from CDN
     ↓
Camera opens → pose.send() runs every frame
     ↓
MediaPipe returns 33 body landmarks per frame
     ↓
extractJoints() picks shoulder/elbow/wrist (best visibility side)
     ↓
calculateAngle(shoulder, elbow, wrist) → degrees
     ↓
Angle stored in angleBuffer + displayed on canvas overlay
     ↓
30-second countdown completes
     ↓
computeSessionStats() → avg, max, min, accuracy, consistency
     ↓
POST /api/sessions/submit with full angle series
     ↓
Backend: calculate_metrics() validates and processes
     ↓
Backend: detect_injury_status() compares with previous session
     ↓
Backend: save RehabSession to database
     ↓
Background tasks (parallel):
  ├── generate_angle_vs_time() → Matplotlib PNG
  ├── generate_progress_chart() → Multi-session PNG
  ├── generate_pdf_report() → ReportLab PDF
  └── send_report_to_doctor() → SMTP email with PDF attachment
     ↓
Frontend shows summary + download link
```

---

## 🧠 Injury Detection Logic

```python
delta = current_avg_angle - previous_avg_angle

if delta > 5.0:    → IMPROVING      ✅ Range of motion increased
elif delta < -5.0: → NEEDS_ATTENTION ⚠️ Range of motion decreased  
else:              → STABLE          ➡️ Within ±5° of last session
# No previous:    → FIRST_SESSION   📊 Baseline recorded
```

---

## 🗄️ Database Schema

### patients
| Column       | Type    | Description              |
|---|---|---|
| id           | INTEGER | Primary key              |
| name         | VARCHAR | Full name                |
| email        | VARCHAR | Unique login email       |
| doctor_email | VARCHAR | Report recipient         |
| condition    | VARCHAR | e.g. Shoulder Rehab      |
| target_angle | FLOAT   | Prescribed ROM target    |
| created_at   | DATETIME| Registration timestamp   |

### rehab_sessions
| Column        | Type    | Description               |
|---|---|---|
| id            | INTEGER | Primary key               |
| patient_id    | INTEGER | FK → patients.id          |
| avg_angle     | FLOAT   | Mean elbow angle          |
| max_angle     | FLOAT   | Maximum detected          |
| min_angle     | FLOAT   | Minimum detected          |
| accuracy      | FLOAT   | % match to target         |
| consistency   | FLOAT   | 100 - std_deviation       |
| injury_status | ENUM    | improving/stable/needs_attention/first_session |
| angle_delta   | FLOAT   | Change vs previous session|
| angle_series  | JSON    | [{t, angle}, ...] raw data|
| graph_path    | VARCHAR | Path to PNG graph         |
| progress_path | VARCHAR | Path to progress PNG      |
| pdf_path      | VARCHAR | Path to PDF report        |
| created_at    | DATETIME| Session timestamp         |

---

## 🚀 Quick Start

### Backend
```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env with your DB URL and SMTP settings

# Start server
uvicorn main:app --reload --port 8000
```
API runs at **http://localhost:8000**
Swagger docs at **http://localhost:8000/docs**

### Frontend
```bash
cd frontend
npm install
npm run dev
```
App runs at **http://localhost:5173**

### Create a demo patient first
```bash
curl -X POST http://localhost:8000/api/patients/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Jane Doe",
    "email": "jane@example.com",
    "doctor_email": "doctor@clinic.com",
    "condition": "Shoulder Rehabilitation",
    "target_angle": 90
  }'
```

---

## 📡 API Reference

**Rehab (patients / sessions / reports)**

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/patients/` | Create patient (legacy endpoint) |
| GET  | `/api/patients/{id}` | Get patient |
| POST | `/api/sessions/submit` | Submit session (full pipeline) |
| GET  | `/api/sessions/patient/{id}` | All patient sessions |
| GET  | `/api/sessions/{id}` | Single session |
| GET  | `/api/reports/{id}/download` | Download PDF |
| GET  | `/api/health` | Health check |

**Arduino sensor sessions** *(verified doctor/admin access required)*  

The Arduino serial bridge accepts four numeric fields (`X,Y,Z,EMG`) and an optional
fifth device-generated status (`LOW`, `MILD`, or `HIGH`), newline-delimited. Set
the dashboard baud rate to match `Serial.begin(...)` in the Arduino sketch.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/sensors/start` | Start a patient-linked USB sensor session |
| POST | `/api/sensors/stop` | Stop, save readings, and generate graph and PDF |
| GET | `/api/sensors/sessions/patient/{id}` | List saved sensor sessions for a patient |
| GET | `/api/sensors/sessions/{id}/graph` | View the session X/Y/Z/EMG graph |
| GET  | `/api/sensors/sessions/{id}/summary-graph` | View the sensor-value bar summary |
| GET | `/api/sensors/sessions/{id}/report` | Download the session PDF report |
| WS | `/api/sensors/ws` | Receive live sensor readings |

**Auth / users / doctors / messaging / appointments** *(same backend, JWT-protected unless noted)*

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/register` | Create account |
| POST | `/api/login` | Get JWT |
| GET/PUT | `/api/user/profile` | Get/update profile |
| GET | `/api/doctors` | List doctors |
| GET/PUT | `/api/doctor/profile[/{id}]` | Doctor profile |
| GET | `/api/notifications` | List notifications |
| POST | `/api/doctor/accept-patient/{id}` | Accept patient |
| GET | `/api/messages/conversations` | List conversations |
| POST | `/api/messages/send` | Send message |
| GET/POST/DELETE | `/api/appointments` | List/book/cancel appointments |
| GET | `/api/patient/dashboard`, `/api/doctor/dashboard`, `/api/admin/dashboard` | Role dashboards |

Full interactive docs (all endpoints): **http://localhost:8000/docs**

---

## 📧 Email Setup (Gmail)

1. Enable 2FA on your Google account
2. Generate an App Password: Google Account → Security → App passwords
3. Set in `.env`:
```env
SMTP_USER=your@gmail.com
SMTP_PASSWORD=your_16_char_app_password
```

---

## 🔧 Switch to PostgreSQL

```env
# In .env
DATABASE_URL=postgresql://username:password@localhost:5432/rehab_monitor
```
Then create the database:
```sql
CREATE DATABASE rehab_monitor;
```
Tables auto-create on startup.

---

## 📦 Key Dependencies

### Backend
- `fastapi` – async REST API
- `sqlalchemy` – ORM (SQLite/PostgreSQL)
- `matplotlib` – graph generation
- `reportlab` – PDF creation
- `pydantic` – input validation

### Frontend
- `react` – UI framework
- `@mediapipe/pose` – real-time body tracking (CDN)
- `chart.js` + `react-chartjs-2` – live charts
- `axios` – HTTP client