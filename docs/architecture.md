# Architecture & Data Models

## C4 Model: Container Diagram

```mermaid
C4Container
  title Container Diagram for Clinic Appointment System

  Person(user, "User (Patient, Doctor, Receptionist, Admin)", "Interacts via Web Browser")
  
  Container(spa, "Angular Single Page App", "TypeScript, Angular 18, Angular Material", "Delivers accessible UI, booking wizard, and staff agenda")
  Container(keycloak, "Keycloak Identity Provider", "Keycloak 24, OpenID Connect", "Issues OIDC JWT tokens via PKCE Authorization Code flow")
  
  Container(api, "Backend Application", "Java 21, Spring Boot 3, Spring Security", "Exposes REST API, validates tokens, runs slot generation and outbox")
  
  ContainerDb(db, "Relational Database", "PostgreSQL 16", "Stores patients, doctors, appointments, exclusion constraints, audit logs")
  Container(mailpit, "Mail Service", "Mailpit / SMTP", "Catches transactional notifications and .ics attachments")

  Rel(user, spa, "Visits", "HTTPS")
  Rel(spa, keycloak, "Authenticates (PKCE)", "HTTPS / OIDC")
  Rel(spa, api, "API requests with Bearer JWT", "HTTPS / JSON")
  Rel(api, keycloak, "Validates JWT public keys", "JWKS / JSON")
  Rel(api, db, "Reads & writes (Flyway validate)", "JDBC / PostgreSQL")
  Rel(api, mailpit, "Sends emails", "SMTP")
```

---

## Entity-Relationship (ER) Diagram

```mermaid
erDiagram
  PATIENT ||--o{ APPOINTMENT : books
  PATIENT ||--o{ PATIENT : guardian_of
  PATIENT ||--o{ WAITLIST_ENTRY : enters
  DOCTOR ||--o{ APPOINTMENT : hosts
  DOCTOR ||--o{ WORKING_SCHEDULE : has
  DOCTOR ||--o{ SCHEDULE_EXCEPTION : requests
  DOCTOR }|--|{ SPECIALTY : specializes_in
  APPOINTMENT_TYPE ||--o{ APPOINTMENT : defines
  APPOINTMENT ||--o{ NOTIFICATION : triggers
  
  PATIENT {
    uuid id PK
    string user_sub UK
    string first_name
    string last_name
    date date_of_birth
    string email
    string phone_number
    string insurance_type
    string preferred_language
    uuid guardian_id FK
    boolean is_anonymized
  }

  DOCTOR {
    uuid id PK
    string user_sub UK
    string first_name
    string last_name
    string title
    string email
    int default_duration_minutes
    boolean active
  }

  SPECIALTY {
    uuid id PK
    string code UK
    string name_de
    string name_en
    string name_fr
  }

  APPOINTMENT_TYPE {
    uuid id PK
    string code UK
    string name_de
    int default_duration_minutes
    boolean can_self_book
  }

  WORKING_SCHEDULE {
    uuid id PK
    uuid doctor_id FK
    int day_of_week
    time start_time
    time end_time
    time break_start_time
    time break_end_time
  }

  SCHEDULE_EXCEPTION {
    uuid id PK
    uuid doctor_id FK
    string exception_type
    timestamptz start_at
    timestamptz end_at
    string reason
  }

  APPOINTMENT {
    uuid id PK
    string booking_reference UK
    string idempotency_key UK
    uuid patient_id FK
    uuid doctor_id FK
    uuid appointment_type_id FK
    timestamptz start_at
    timestamptz end_at
    string status
    bigint version
  }

  NOTIFICATION {
    uuid id PK
    uuid appointment_id FK
    string notification_type
    string recipient_email
    string status
    string dedup_key UK
    timestamptz send_at
  }

  AUDIT_EVENT {
    uuid id PK
    string actor_sub
    string actor_role
    string action
    string entity_type
    string entity_id
    string ip_address
    timestamptz created_at
  }
```
