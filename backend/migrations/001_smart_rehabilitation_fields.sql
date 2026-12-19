-- Additive migration for PostgreSQL installations.
-- Existing SQLite installations are migrated automatically by main.ensure_sqlite_sensor_columns().

ALTER TABLE patients ADD COLUMN IF NOT EXISTS patient_code VARCHAR(40);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS date_of_birth TIMESTAMP;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS age INTEGER;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS gender VARCHAR(30);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS phone VARCHAR(40);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(160);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS injury_type VARCHAR(200);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS injured_arm VARCHAR(20);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS date_of_injury TIMESTAMP;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS medical_history TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS rehabilitation_stage VARCHAR(120);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS pain_level INTEGER;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS doctor_observations TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS photo_path VARCHAR(300);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS photo_consent BOOLEAN DEFAULT FALSE;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS doctor_id INTEGER;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS device_id VARCHAR(100);

ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS sensor_series JSON;
ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS repetition_count INTEGER DEFAULT 0;
ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS movement_features JSON;
ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS emg_analysis JSON;
ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS movement_prediction JSON;
ALTER TABLE rehab_sessions ADD COLUMN IF NOT EXISTS monitoring_source VARCHAR(30) DEFAULT 'mediapipe';

CREATE TABLE IF NOT EXISTS sensor_sessions (
    id SERIAL PRIMARY KEY,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id INTEGER NOT NULL REFERENCES users(id),
    port VARCHAR(30) NOT NULL,
    baud_rate INTEGER NOT NULL DEFAULT 9600,
    status VARCHAR(20) NOT NULL DEFAULT 'recording',
    started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP,
    duration_secs FLOAT NOT NULL DEFAULT 0,
    sample_count INTEGER NOT NULL DEFAULT 0,
    sensor_series JSON NOT NULL DEFAULT '[]'::json,
    repetition_count INTEGER NOT NULL DEFAULT 0,
    emg_analysis JSON NOT NULL DEFAULT '{}'::json,
    movement_features JSON NOT NULL DEFAULT '{}'::json,
    movement_prediction JSON NOT NULL DEFAULT '{}'::json,
    graph_path VARCHAR(300),
    pdf_path VARCHAR(300),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_sensor_sessions_patient_id ON sensor_sessions(patient_id);
CREATE INDEX IF NOT EXISTS ix_sensor_sessions_doctor_id ON sensor_sessions(doctor_id);
ALTER TABLE sensor_sessions ADD COLUMN IF NOT EXISTS summary_graph_path VARCHAR(300);
