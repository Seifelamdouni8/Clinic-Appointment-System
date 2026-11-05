# Clinic Appointment Management System

[![CI/CD](https://github.com/clinic-org/clinic-appointment-system/actions/workflows/ci.yml/badge.svg)](https://github.com/clinic-org/clinic-appointment-system/actions)
[![Coverage](https://img.shields.io/badge/Coverage-85%2B%25-brightgreen.svg)]()
[![Java](https://img.shields.io/badge/Java-21-orange.svg)](https://openjdk.org/projects/jdk/21/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.3.5-brightgreen.svg)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue.svg)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Notice & Disclaimer**: This repository is a technical portfolio demonstration engineered for high reliability, clean architecture, and modern DevOps standards. All patient data, credentials, and appointments are strictly fictional. This project is **not certified medical device software** and must not be used for actual diagnostic, triage, or clinical decision-making.

---

## 1. Problem Statement & Executive Summary

Medical practices across Germany face significant administrative strain: missed appointments cost European clinics billions annually, manual phone triage overwhelms receptionists, and legacy booking portals regularly suffer from race conditions, overbooking, and timezone bugs across Daylight Saving Time (DST) shifts.

This system provides a modern, robust, and secure appointment management platform designed for a German medical practice operating in the `Europe/Berlin` timezone. It handles patient self-booking, multi-specialty doctor agendas, receptionist walk-ins, transactional email notifications, automated waitlists, and strict role-based access control.

---

## 2. Architecture & C4 System Overview

The application follows a modular monolith clean architecture:

```mermaid
C4Context
  title Clinic Appointment Management System - Context Diagram
  
  Person(patient, "Patient / Guardian", "Books visits, reschedules, cancels, views calendar")
  Person(doctor, "Doctor", "Manages weekly schedule, absences, reviews agenda")
  Person(receptionist, "Receptionist", "Registers walk-ins, manages clinic waitlist")
  Person(admin, "Administrator", "Audits logs, configures clinic rules & doctors")

  System(clinicSystem, "Clinic Appointment System", "Spring Boot 3 + Angular 18 + PostgreSQL 16 + Keycloak 24")
  
  System_Ext(mailpit, "Mailpit / SMTP", "Catches transactional reminder & confirmation emails")
  System_Ext(keycloak, "Keycloak IAM", "Issues JWTs via OAuth2 Authorization Code + PKCE")

  Rel(patient, clinicSystem, "Books appointments & manages profile", "HTTPS / Angular")
  Rel(doctor, clinicSystem, "Inspects agenda & logs visits", "HTTPS / Angular")
  Rel(receptionist, clinicSystem, "Triage & walk-in booking", "HTTPS / Angular")
  Rel(admin, clinicSystem, "Audits system and configures settings", "HTTPS / Angular")
  
  Rel(clinicSystem, keycloak, "Validates JWTs (stateless)", "JWKS / OIDC")
  Rel(clinicSystem, mailpit, "Delivers booking emails & .ics attachments", "SMTP")
```

### Monorepo Structure

```
├── .github/workflows/ci.yml       # GitHub Actions CI (JDK 21, Maven, Docker build)
├── backend/                       # Spring Boot 3 + Java 21 REST API
│   ├── pom.xml                    # Maven configuration (MapStruct, Lombok, ArchUnit, ShedLock)
│   └── src/
│       ├── main/
│       │   ├── java/com/clinic/
│       │   │   ├── ClinicApplication.java
│       │   │   ├── common/api/    # RFC 7807 ProblemDetail, health & metrics
│       │   │   ├── config/        # Security (Keycloak JWT), Clock (Europe/Berlin), ShedLock
│       │   │   ├── patient/       # Patient domain, GDPR consent, dependents
│       │   │   ├── doctor/        # Doctors & medical specialties
│       │   │   ├── schedule/      # Working hours, absences, DST slot generator
│       │   │   ├── appointment/   # Core booking engine, status state machine
│       │   │   ├── notification/  # Transactional outbox & reminder scheduler
│       │   │   ├── audit/         # Tamper-evident audit logging
│       │   │   └── admin/         # Clinic configuration & holiday calendar
│       │   └── resources/
│       │       ├── application.yml
│       │       └── db/migration/  # Flyway versioned SQL migrations (V1__initial_schema.sql)
│       └── test/java/com/clinic/
│           ├── architecture/      # ArchUnit architectural layer constraints
│           └── common/            # Unit & timezone verification tests
├── frontend/                      # Angular 18 Single Page Application
├── infra/                         # Docker Compose, Keycloak realm export, Nginx
│   ├── docker-compose.yml
│   ├── keycloak/realm-export.json # Auto-imported Keycloak realm, roles, and demo users
│   ├── postgres/init-extensions.sql # btree_gist extension setup
│   ├── backend/Dockerfile         # Multi-stage Eclipse Temurin 21 JRE
│   └── frontend/Dockerfile        # Multi-stage Angular + Nginx
└── docs/                          # Architecture, Threat Model, Privacy & Runbooks
```

---

## 3. Technology Stack

| Layer | Technologies & Libraries | Rationale |
|---|---|---|
| **Runtime & Backend** | Java 21 LTS, Spring Boot 3.3.5, Maven | Record patterns, virtual threads readiness, standard enterprise stack |
| **Persistence** | PostgreSQL 16, Hibernate 6, Flyway | Versioned migrations (`ddl-auto=validate`), `btree_gist` exclusion constraints |
| **Security & Auth** | Spring Security 6, Keycloak 24, OAuth2 PKCE | Stateless JWT verification, RBAC method security (`@PreAuthorize`) |
| **Scheduling** | Spring Scheduling, ShedLock 5.16 | Multi-replica outbox dispatcher lock anchored to PostgreSQL database clock |
| **API & Errors** | springdoc-openapi 2.6.0, RFC 7807 `ProblemDetail` | Self-documenting Swagger UI, machine-readable HTTP error representations |
| **Testing** | JUnit 5, AssertJ, Mockito, Testcontainers, ArchUnit, JaCoCo | True integration testing with real Postgres container, architectural governance |
| **Frontend** | Angular 18, Angular Material, TypeScript 5.4 | Enterprise accessibility (WCAG AA), Signals, reactive forms, i18n |
| **DevOps & Infra** | Docker, Docker Compose, GitHub Actions | Reproducible multi-container local and CI/CD pipelines |

---

## 4. Run in 3 Commands

### Prerequisites
- Docker Engine 24+ and Docker Compose v2+
- Git

```bash
# 1. Clone repository and navigate to root
git clone https://github.com/clinic-org/clinic-appointment-system.git
cd clinic-appointment-system

# 2. Copy environment file
cp .env.example .env

# 3. Spin up all containers in background
docker compose -f infra/docker-compose.yml up -d
```

### Accessing Local Services

| Service | Local URL | Credentials / Notes |
|---|---|---|
| **Angular Web App** | [http://localhost:4200](http://localhost:4200) | Public portal and staff dashboard |
| **Spring Boot REST API** | [http://localhost:8081](http://localhost:8081) | Health endpoint: `http://localhost:8081/api/v1/health` |
| **Swagger / OpenAPI UI** | [http://localhost:8081/swagger-ui.html](http://localhost:8081/swagger-ui.html) | Interactive API exploration |
| **Keycloak IAM** | [http://localhost:8080](http://localhost:8080) | Realm: `clinic-realm` (Admin: `admin` / `admin_secret_change_in_prod`) |
| **Mailpit (Email Catcher)** | [http://localhost:8025](http://localhost:8025) | Inspect booking confirmations & `.ics` calendars |

---

## 5. Demo Accounts

The Keycloak realm is automatically imported with these preconfigured demo users (password for all demo accounts: `password123`):

| Role | Username / Email | Intended Permissions |
|---|---|---|
| **ADMIN** | `admin@clinic.de` | Clinic settings, doctor management, audit logs, holiday configuration |
| **DOCTOR** | `doctor.schmidt@clinic.de` | Personal weekly schedule, absences, daily/weekly agenda, no-show marking |
| **RECEPTIONIST** | `receptionist@clinic.de` | Walk-in bookings, waitlist management, cross-doctor agenda inspection |
| **PATIENT** | `patient.mueller@example.de` | Self-service booking, dependents, rescheduling, cancellation, GDPR export |

---

## 6. Key Design Decisions

### 1. Database-Level Exclusion Constraint (`btree_gist`) Over Application-Level Locks
* **Why**: Application-level checks (`SELECT ... WHERE NOT EXISTS ...`) fail under concurrent race conditions when two patients simultaneously click the exact same free slot.
* **Solution**: We install PostgreSQL's `btree_gist` extension in migration `V1` and enforce:
  ```sql
  CONSTRAINT no_overlapping_doctor_appointments
      EXCLUDE USING gist (
          doctor_id WITH =,
          tstzrange(start_at, end_at) WITH &&
      ) WHERE (status IN ('REQUESTED', 'CONFIRMED'));
  ```
  Even with 50 parallel requests hitting different backend instances, the PostgreSQL storage engine mathematically rejects all but the first transaction with an integrity violation, which our `ProblemDetailAdvice` maps to `409 SLOT_ALREADY_BOOKED`.

### 2. Transactional Outbox Pattern for Notifications
* **Why**: Sending emails directly within an HTTP request transaction risks dual-write failures: if the SMTP server times out, the booking either rolls back unnecessarily or commits without an email.
* **Solution**: The booking service writes both the `Appointment` and a `Notification` outbox row in the same local database transaction. A ShedLock-guarded background scheduler polls pending rows with exponential backoff and idempotency dedup keys.

### 3. UTC Storage with Deterministic Clinic `Clock`
* **Why**: Relying on server system clocks or `Instant.now()` causes bugs across Daylight Saving Time shifts (e.g., Central European Summer Time switch in March/October).
* **Solution**: All database timestamps use `timestamptz` stored as UTC. Business calculations inject an application-scoped `Clock` bean configured for `Europe/Berlin`, allowing exact simulation of DST boundary shifts in unit and integration tests.

---

## 7. How to Run Tests

```bash
# Run all unit tests, ArchUnit architectural rules, and integration tests
cd backend
mvn clean verify

# Run only ArchUnit layer compliance tests
mvn test -Dtest=ArchitectureTest

# Check JaCoCo test coverage report
open target/site/jacoco/index.html
```

---

## 8. License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
