-- ==============================================================================
-- Flyway Migration V1: Initial Database Schema for Clinic Appointment System
-- Medical Practice in Germany (Europe/Berlin)
-- ==============================================================================

-- 1. Prerequisites: Ensure required extensions exist
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Medical Specialties
CREATE TABLE specialties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name_de VARCHAR(100) NOT NULL,
    name_en VARCHAR(100) NOT NULL,
    name_fr VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Medical Doctors
CREATE TABLE doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_sub VARCHAR(64) UNIQUE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    title VARCHAR(50),
    email VARCHAR(255) NOT NULL UNIQUE,
    languages_spoken VARCHAR(100) NOT NULL DEFAULT 'de',
    default_duration_minutes INT NOT NULL DEFAULT 30 CHECK (default_duration_minutes > 0),
    room_number VARCHAR(50),
    bio TEXT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Doctor - Specialty Junction Table (Many-to-Many)
CREATE TABLE doctor_specialties (
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    specialty_id UUID NOT NULL REFERENCES specialties(id) ON DELETE CASCADE,
    PRIMARY KEY (doctor_id, specialty_id)
);

-- 5. Appointment Types
CREATE TABLE appointment_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name_de VARCHAR(100) NOT NULL,
    name_en VARCHAR(100) NOT NULL,
    name_fr VARCHAR(100) NOT NULL,
    default_duration_minutes INT NOT NULL CHECK (default_duration_minutes > 0),
    can_self_book BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Patients (GDPR-compliant with Consent, Guardian relations and Anonymization)
CREATE TABLE patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_sub VARCHAR(64) UNIQUE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    date_of_birth DATE NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone_number VARCHAR(50) NOT NULL,
    street_address VARCHAR(255),
    postal_code VARCHAR(20),
    city VARCHAR(100),
    insurance_type VARCHAR(20) NOT NULL CHECK (insurance_type IN ('STATUTORY', 'PRIVATE', 'SELF_PAY')),
    insurance_number VARCHAR(100),
    preferred_language VARCHAR(5) NOT NULL DEFAULT 'de',
    email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sms_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    guardian_id UUID REFERENCES patients(id) ON DELETE SET NULL,
    privacy_policy_version VARCHAR(20) NOT NULL,
    consent_timestamp TIMESTAMPTZ NOT NULL,
    is_anonymized BOOLEAN NOT NULL DEFAULT FALSE,
    anonymized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Recurring Working Schedules (per Doctor)
CREATE TABLE working_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7), -- 1 = Monday, 7 = Sunday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    break_start_time TIME,
    break_end_time TIME,
    valid_from DATE NOT NULL,
    valid_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_schedule_times CHECK (end_time > start_time),
    CONSTRAINT chk_break_times CHECK (
        (break_start_time IS NULL AND break_end_time IS NULL) OR
        (break_start_time IS NOT NULL AND break_end_time IS NOT NULL AND break_end_time > break_start_time AND break_start_time >= start_time AND break_end_time <= end_time)
    )
);

-- 8. Schedule Exceptions (Absences, Vacations, Sick leave, Public Holidays)
CREATE TABLE schedule_exceptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID REFERENCES doctors(id) ON DELETE CASCADE, -- NULL indicates practice-wide closure
    exception_type VARCHAR(30) NOT NULL CHECK (exception_type IN ('VACATION', 'SICK_LEAVE', 'CONFERENCE', 'PUBLIC_HOLIDAY', 'EXTRA_HOURS')),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_exception_dates CHECK (end_at > start_at)
);

-- 9. Appointments
CREATE TABLE appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_reference VARCHAR(20) NOT NULL UNIQUE,
    idempotency_key VARCHAR(100) UNIQUE,
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctors(id),
    appointment_type_id UUID NOT NULL REFERENCES appointment_types(id),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN (
        'REQUESTED',
        'CONFIRMED',
        'COMPLETED',
        'CANCELLED_BY_PATIENT',
        'CANCELLED_BY_DOCTOR',
        'CANCELLED_BY_CLINIC',
        'NO_SHOW',
        'RESCHEDULED'
    )),
    reason VARCHAR(255),
    cancellation_reason VARCHAR(255),
    cancelled_at TIMESTAMPTZ,
    cancelled_by_role VARCHAR(30),
    version BIGINT NOT NULL DEFAULT 0,
    created_by VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_appointment_interval CHECK (end_at > start_at),
    -- Section 7 Rule 1: CRITICAL PostgreSQL EXCLUSION CONSTRAINT
    -- Doctor cannot have two active appointments that overlap at database level
    CONSTRAINT no_overlapping_doctor_appointments
        EXCLUDE USING gist (
            doctor_id WITH =,
            tstzrange(start_at, end_at) WITH &&
        ) WHERE (status IN ('REQUESTED', 'CONFIRMED'))
);

-- 10. Waitlist Entries
CREATE TABLE waitlist_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id UUID REFERENCES doctors(id) ON DELETE SET NULL,
    specialty_id UUID REFERENCES specialties(id) ON DELETE SET NULL,
    desired_from DATE NOT NULL,
    desired_to DATE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'OFFERED', 'ACCEPTED', 'EXPIRED', 'CANCELLED')),
    offered_slot_start TIMESTAMPTZ,
    offered_slot_end TIMESTAMPTZ,
    offer_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Transactional Outbox Notifications
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
    recipient_email VARCHAR(255) NOT NULL,
    recipient_name VARCHAR(255) NOT NULL,
    notification_type VARCHAR(50) NOT NULL CHECK (notification_type IN (
        'BOOKING_CONFIRMATION',
        'RESCHEDULED',
        'CANCELLED',
        'REMINDER_48H',
        'REMINDER_2H',
        'WAITLIST_OFFER',
        'NO_SHOW_NOTICE'
    )),
    language VARCHAR(5) NOT NULL DEFAULT 'de',
    subject VARCHAR(255) NOT NULL,
    payload_json TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
    attempts INT NOT NULL DEFAULT 0,
    send_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    error_message TEXT,
    dedup_key VARCHAR(120) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Audit Events Trail
CREATE TABLE audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_sub VARCHAR(64) NOT NULL,
    actor_role VARCHAR(30) NOT NULL,
    action VARCHAR(50) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    ip_address VARCHAR(45),
    summary VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Clinic Settings Singleton
CREATE TABLE clinic_settings (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    timezone VARCHAR(50) NOT NULL DEFAULT 'Europe/Berlin',
    min_lead_hours INT NOT NULL DEFAULT 2,
    max_horizon_days INT NOT NULL DEFAULT 90,
    cancellation_deadline_hours INT NOT NULL DEFAULT 24,
    no_show_threshold INT NOT NULL DEFAULT 3,
    reminder_lead_hours_1 INT NOT NULL DEFAULT 48,
    reminder_lead_hours_2 INT NOT NULL DEFAULT 2,
    auto_confirm BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed single default clinic settings row
INSERT INTO clinic_settings (id, timezone, min_lead_hours, max_horizon_days, cancellation_deadline_hours, no_show_threshold, reminder_lead_hours_1, reminder_lead_hours_2, auto_confirm)
VALUES (1, 'Europe/Berlin', 2, 90, 24, 3, 48, 2, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 14. ShedLock Table for Multi-Instance Distributed Scheduler Locking
CREATE TABLE shedlock (
    name VARCHAR(64) NOT NULL PRIMARY KEY,
    lock_until TIMESTAMPTZ NOT NULL,
    locked_at TIMESTAMPTZ NOT NULL,
    locked_by VARCHAR(255) NOT NULL
);

-- 15. Performance Indexes (Section 10 Requirements)
CREATE INDEX idx_appointments_doctor_start ON appointments(doctor_id, start_at);
CREATE INDEX idx_appointments_patient_start ON appointments(patient_id, start_at);
CREATE INDEX idx_appointments_status_start ON appointments(status, start_at);
CREATE INDEX idx_notifications_status_send ON notifications(status, send_at);
CREATE INDEX idx_audit_created ON audit_events(created_at);
CREATE INDEX idx_patients_sub ON patients(user_sub);
CREATE INDEX idx_doctors_sub ON doctors(user_sub);
