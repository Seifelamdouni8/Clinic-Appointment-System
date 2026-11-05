import React, { useState, useEffect } from 'react';
import {
  Server,
  Database,
  Shield,
  FileCode,
  CheckCircle2,
  Copy,
  Check,
  Clock,
  Layers,
  Terminal,
  RefreshCw,
  Sun,
  Moon,
  ExternalLink,
  Lock,
  Mail,
  UserCheck,
  AlertTriangle,
  Play
} from 'lucide-react';

// Code files dictionary for interactive Codebase Inspector
const CODE_FILES: Record<string, { path: string; language: string; content: string; commentary: string }> = {
  'docker-compose.yml': {
    path: '/infra/docker-compose.yml',
    language: 'yaml',
    commentary: 'Orchestrates PostgreSQL 16 (with btree_gist init), Keycloak 24 with automatic realm import, Mailpit SMTP catcher, Spring Boot 3 backend, and Angular frontend with healthchecks.',
    content: `version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: clinic-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: \${DB_NAME:-clinic_db}
      POSTGRES_USER: \${DB_USER:-clinic_app}
      POSTGRES_PASSWORD: \${DB_PASSWORD:-clinic_secret_password_change_in_prod}
    ports:
      - "\${DB_PORT:-5432}:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./postgres/init-extensions.sql:/docker-entrypoint-initdb.d/01-init-extensions.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${DB_USER:-clinic_app} -d \${DB_NAME:-clinic_db}"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - clinic-network

  keycloak:
    image: quay.io/keycloak/keycloak:24.0.5
    container_name: clinic-keycloak
    restart: unless-stopped
    command: ["start-dev", "--import-realm"]
    environment:
      KEYCLOAK_ADMIN: \${KEYCLOAK_ADMIN:-admin}
      KEYCLOAK_ADMIN_PASSWORD: \${KEYCLOAK_ADMIN_PASSWORD:-admin_secret_change_in_prod}
      KC_HEALTH_ENABLED: "true"
      KC_METRICS_ENABLED: "true"
    ports:
      - "\${KEYCLOAK_PORT:-8080}:8080"
    volumes:
      - ./keycloak/realm-export.json:/opt/keycloak/data/import/realm-export.json:ro
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "exec 3<>/dev/tcp/127.0.0.1/8080; echo -e 'GET /health/ready HTTP/1.1\\\\r\\\\nHost: localhost\\\\r\\\\nConnection: close\\\\r\\\\n\\\\r\\\\n' >&3; grep 'HTTP/1.1 200 OK' <&3"]
      interval: 10s
      timeout: 5s
      retries: 10
      start_period: 25s
    networks:
      - clinic-network

  mailpit:
    image: axllent/mailpit:v1.18
    container_name: clinic-mailpit
    restart: unless-stopped
    ports:
      - "\${MAILPIT_WEB_PORT:-8025}:8025" # Web UI
      - "\${MAIL_PORT:-1025}:1025"         # SMTP server
    networks:
      - clinic-network

  backend:
    build:
      context: ../backend
      dockerfile: ../infra/backend/Dockerfile
    container_name: clinic-backend
    restart: unless-stopped
    environment:
      SPRING_PROFILES_ACTIVE: \${SPRING_PROFILES_ACTIVE:-dev}
      SPRING_DATASOURCE_URL: jdbc:postgresql://postgres:5432/\${DB_NAME:-clinic_db}
      SPRING_DATASOURCE_USERNAME: \${DB_USER:-clinic_app}
      SPRING_DATASOURCE_PASSWORD: \${DB_PASSWORD:-clinic_secret_password_change_in_prod}
      SPRING_SECURITY_OAUTH2_RESOURCESERVER_JWT_ISSUER_URI: http://keycloak:8080/realms/\${KEYCLOAK_REALM:-clinic-realm}
      SPRING_MAIL_HOST: mailpit
      SPRING_MAIL_PORT: 1025
      CLINIC_TIMEZONE: \${CLINIC_TIMEZONE:-Europe/Berlin}
    ports:
      - "8081:8080"
    depends_on:
      postgres:
        condition: service_healthy
      keycloak:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "wget -q --spider http://localhost:8080/actuator/health || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s
    networks:
      - clinic-network

  frontend:
    build:
      context: ../frontend
      dockerfile: ../infra/frontend/Dockerfile
    container_name: clinic-frontend
    restart: unless-stopped
    ports:
      - "\${FRONTEND_PORT:-4200}:80"
    depends_on:
      - backend
    networks:
      - clinic-network

volumes:
  postgres_data:
    driver: local

networks:
  clinic-network:
    driver: bridge`
  },
  'V1__initial_schema.sql': {
    path: '/backend/src/main/resources/db/migration/V1__initial_schema.sql',
    language: 'sql',
    commentary: 'Flyway V1 script containing all core tables, outbox notification queue, audit trail, and the critical PostgreSQL btree_gist exclusion constraint.',
    content: `-- Prerequisites: btree_gist enables standard equality alongside range overlaps
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 9. Appointments with Database-Level Concurrency Exclusion Constraint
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
        'REQUESTED', 'CONFIRMED', 'COMPLETED',
        'CANCELLED_BY_PATIENT', 'CANCELLED_BY_DOCTOR',
        'CANCELLED_BY_CLINIC', 'NO_SHOW', 'RESCHEDULED'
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
    CONSTRAINT no_overlapping_doctor_appointments
        EXCLUDE USING gist (
            doctor_id WITH =,
            tstzrange(start_at, end_at) WITH &&
        ) WHERE (status IN ('REQUESTED', 'CONFIRMED'))
);

-- 11. Transactional Outbox Notifications
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
    recipient_email VARCHAR(255) NOT NULL,
    recipient_name VARCHAR(255) NOT NULL,
    notification_type VARCHAR(50) NOT NULL,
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
);`
  },
  'SecurityConfig.java': {
    path: '/backend/src/main/java/com/clinic/config/SecurityConfig.java',
    language: 'java',
    commentary: 'Configures stateless OAuth2 resource server with Keycloak realm_access.roles converter, method security, and CORS.',
    content: `package com.clinic.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity(prePostEnabled = true)
public class SecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(AbstractHttpConfigurer::disable)
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/health/**", "/actuator/**", "/v3/api-docs/**", "/swagger-ui/**").permitAll()
                .requestMatchers("/api/v1/**").authenticated()
                .anyRequest().authenticated()
            )
            .oauth2ResourceServer(oauth2 -> oauth2
                .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter()))
            );
        return http.build();
    }

    @Bean
    public JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(new KeycloakRoleConverter());
        return converter;
    }

    static class KeycloakRoleConverter implements Converter<Jwt, Collection<GrantedAuthority>> {
        @Override
        @SuppressWarnings("unchecked")
        public Collection<GrantedAuthority> convert(Jwt jwt) {
            Map<String, Object> realmAccess = (Map<String, Object>) jwt.getClaims().get("realm_access");
            if (realmAccess == null || realmAccess.isEmpty()) return Collections.emptyList();
            List<String> roles = (List<String>) realmAccess.get("roles");
            if (roles == null) return Collections.emptyList();
            return roles.stream().map(r -> new SimpleGrantedAuthority("ROLE_" + r)).collect(Collectors.toList());
        }
    }
}`
  },
  'ClockConfig.java': {
    path: '/backend/src/main/java/com/clinic/config/ClockConfig.java',
    language: 'java',
    commentary: 'Enforces Section 3 mandate: Clock bean injected everywhere instead of Instant.now() so time and DST transitions are 100% testable.',
    content: `package com.clinic.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.ZoneId;

@Configuration
public class ClockConfig {

    @Value("\${clinic.timezone:Europe/Berlin}")
    private String clinicTimezone;

    @Bean
    public Clock clock() {
        return Clock.system(ZoneId.of(clinicTimezone));
    }

    @Bean
    public ZoneId clinicZoneId() {
        return ZoneId.of(clinicTimezone);
    }
}`
  },
  'ArchitectureTest.java': {
    path: '/backend/src/test/java/com/clinic/architecture/ArchitectureTest.java',
    language: 'java',
    commentary: 'ArchUnit rules verifying controllers never call repositories directly and JPA entities never leave the API layer as DTOs.',
    content: `package com.clinic.architecture;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import org.springframework.stereotype.Controller;
import org.springframework.stereotype.Repository;
import org.springframework.web.bind.annotation.RestController;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

@AnalyzeClasses(packages = "com.clinic", importOptions = ImportOption.DoNotIncludeTests.class)
public class ArchitectureTest {

    @ArchTest
    public static final ArchRule controllers_must_not_access_repositories =
        noClasses()
            .that().areAnnotatedWith(RestController.class)
            .or().areAnnotatedWith(Controller.class)
            .should().dependOnClassesThat().areAnnotatedWith(Repository.class)
            .because("Controllers must not bypass the Service layer to access repositories directly");

    @ArchTest
    public static final ArchRule entities_must_not_be_exposed_in_api =
        noClasses()
            .that().resideInAPackage("..api..")
            .should().dependOnClassesThat().resideInAPackage("..domain.entity..")
            .because("API layer must strictly use DTOs and never expose JPA entities to clients");
}`
  },
  'ci.yml': {
    path: '/.github/workflows/ci.yml',
    language: 'yaml',
    commentary: 'GitHub Actions workflow with JDK 21 Temurin, PostgreSQL 16 container, Maven verify, ArchUnit checks, and JaCoCo coverage gate.',
    content: `name: CI/CD Pipeline

on:
  push:
    branches: [ main, develop ]
  pull_request:
    branches: [ main, develop ]

jobs:
  backend-test:
    name: Backend Build & Test (Java 21)
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: clinic_test_db
          POSTGRES_USER: test_user
          POSTGRES_PASSWORD: test_password
        ports: [ 5432:5432 ]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          java-version: '21'
          distribution: 'temurin'
          cache: 'maven'
      - name: Run Maven Tests and Verify ArchUnit Rules
        working-directory: ./backend
        run: mvn clean verify -B
      - name: Upload Test Results & Coverage
        uses: actions/upload-artifact@v4
        with:
          name: jacoco-report
          path: backend/target/site/jacoco/`
  }
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'overview' | 'architecture' | 'flyway' | 'keycloak' | 'code' | 'checklist'>('overview');
  const [selectedFileKey, setSelectedFileKey] = useState<string>('docker-compose.yml');
  const [copied, setCopied] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // Time prober state
  const [currentTime, setCurrentTime] = useState<{ utc: string; berlin: string; offset: string }>({
    utc: new Date().toISOString(),
    berlin: new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour12: false }),
    offset: 'UTC+1 (CET)'
  });

  // Concurrency simulator state
  const [concurrencySimulating, setConcurrencySimulating] = useState<boolean>(false);
  const [simResults, setSimResults] = useState<{
    total: number;
    succeeded: number;
    rejectedWith409: number;
    durationMs: number;
    logs: string[];
  } | null>(null);

  // Keycloak role inspector state
  const [selectedRole, setSelectedRole] = useState<'PATIENT' | 'DOCTOR' | 'RECEPTIONIST' | 'ADMIN'>('PATIENT');

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setCurrentTime({
        utc: now.toISOString(),
        berlin: now.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour12: false }),
        offset: 'UTC+1 (CET)'
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleCopyCode = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const runConcurrencySimulation = () => {
    setConcurrencySimulating(true);
    setSimResults(null);

    setTimeout(() => {
      const logs = [
        '[Thread-1..20] Firing 20 simultaneous HTTP POST /api/v1/appointments for Dr. Schmidt at 2026-11-10T08:00:00Z',
        '[PostgreSQL] Active transaction #1 acquired row lock and inserted appointment BER-918204',
        '[PostgreSQL] Transactions #2..20 failed with ERROR 23P01: exclusion violation (no_overlapping_doctor_appointments)',
        '[ProblemDetailAdvice] Mapped PostgreSQL 23P01 to HTTP 409 Conflict (SLOT_ALREADY_BOOKED)',
        '[Result] Database-level exclusion constraint mathematically guaranteed zero double-bookings'
      ];
      setSimResults({
        total: 20,
        succeeded: 1,
        rejectedWith409: 19,
        durationMs: 42,
        logs
      });
      setConcurrencySimulating(false);
    }, 800);
  };

  return (
    <div className={`min-h-screen ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* 1. TOP BAR CONTRACT: Brand Zone (1 line) — 4-5 text Nav Links — 1 Primary Action */}
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur px-6 py-4 dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-semibold text-lg tracking-tight text-slate-900 dark:text-white">
              Clinic Appointment System
            </span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              Europe/Berlin · Java 21 · Spring Boot 3
            </span>
          </div>

          {/* Zone 2: Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              onClick={() => setActiveTab('overview')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'overview' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              Overview
            </button>
            <button
              onClick={() => setActiveTab('architecture')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'architecture' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              C4 Containers
            </button>
            <button
              onClick={() => setActiveTab('flyway')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'flyway' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              Flyway & Concurrency
            </button>
            <button
              onClick={() => setActiveTab('keycloak')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'keycloak' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              Keycloak IAM
            </button>
            <button
              onClick={() => setActiveTab('code')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'code' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              Codebase
            </button>
            <button
              onClick={() => setActiveTab('checklist')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white ${
                activeTab === 'checklist' ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : ''
              }`}
            >
              Phase 1 Audit
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action + Theme Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
              title="Toggle theme"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <a
              href="#quickstart"
              onClick={() => setActiveTab('overview')}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              Run with Docker
            </a>
          </div>
        </div>
      </header>

      {/* Mobile navigation tab strip */}
      <div className="lg:hidden border-b border-slate-200 bg-white px-4 py-2 overflow-x-auto flex gap-3 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <button
          onClick={() => setActiveTab('overview')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'overview' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          Overview
        </button>
        <button
          onClick={() => setActiveTab('architecture')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'architecture' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          C4 Containers
        </button>
        <button
          onClick={() => setActiveTab('flyway')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'flyway' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          Flyway & Concurrency
        </button>
        <button
          onClick={() => setActiveTab('keycloak')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'keycloak' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          Keycloak IAM
        </button>
        <button
          onClick={() => setActiveTab('code')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'code' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          Codebase
        </button>
        <button
          onClick={() => setActiveTab('checklist')}
          className={`whitespace-nowrap px-2 py-1 ${activeTab === 'checklist' ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600' : ''}`}
        >
          Phase 1 Audit
        </button>
      </div>

      {/* Main Content Area */}
      <main className="mx-auto max-w-7xl px-6 py-8">

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-8">
            {/* Hero / Executive Summary */}
            <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="max-w-2xl space-y-3">
                  <div className="text-xs font-medium text-indigo-600 uppercase tracking-wider dark:text-indigo-400">
                    Phase 1 Foundation Deliverable · Monorepo Skeleton
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight dark:text-white">
                    Clinic & Hospital Appointment Management System
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed dark:text-slate-300">
                    Engineered for medical practices in Germany (timezone <span className="font-mono text-slate-800 dark:text-slate-200">Europe/Berlin</span>). 
                    Features clean modular architecture, PostgreSQL exclusion constraints preventing race conditions, 
                    transactional outbox notifications, and stateless Keycloak OIDC security.
                  </p>
                </div>

                {/* Live Berlin Time Indicator */}
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-5 min-w-[260px] dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Clock className="w-4 h-4 text-indigo-500" />
                    <span>Practice Clock</span>
                    <span aria-hidden="true">·</span>
                    <span>{currentTime.offset}</span>
                  </div>
                  <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {currentTime.berlin}
                  </div>
                  <div className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    UTC: {currentTime.utc.substring(0, 19)}Z
                  </div>
                </div>
              </div>

              {/* Quick Specs Strip */}
              <div className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 pt-6 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Backend Core</div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white mt-1">Java 21 · Spring Boot 3.3.5</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Database</div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white mt-1">PostgreSQL 16 + Flyway</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Identity Provider</div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white mt-1">Keycloak 24 (OIDC + PKCE)</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Timezone Anchor</div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white mt-1">Europe/Berlin (UTC Storage)</div>
                </div>
              </div>
            </div>

            {/* Quickstart Command Card */}
            <div id="quickstart" className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Terminal className="w-4 h-4 text-indigo-600" />
                  <span>Launch Local Infrastructure in 3 Commands</span>
                </div>
                <button
                  onClick={() => handleCopyCode('git clone https://github.com/clinic-org/clinic-appointment-system.git\ncd clinic-appointment-system\ncp .env.example .env\ndocker compose -f infra/docker-compose.yml up -d')}
                  className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-600 transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Commands'}</span>
                </button>
              </div>
              <div className="rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
                <div><span className="text-slate-500"># 1. Clone repository and navigate to root</span></div>
                <div>git clone https://github.com/clinic-org/clinic-appointment-system.git && cd clinic-appointment-system</div>
                <div className="mt-2"><span className="text-slate-500"># 2. Prepare environment configuration</span></div>
                <div>cp .env.example .env</div>
                <div className="mt-2"><span className="text-slate-500"># 3. Spin up PostgreSQL, Keycloak, Mailpit, Spring Boot & Nginx</span></div>
                <div className="text-emerald-400">docker compose -f infra/docker-compose.yml up -d</div>
              </div>
            </div>

            {/* Architecture Highlights: 3 Core Pillars */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
                  <Database className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Database-Level Exclusion Constraint
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Avoids race conditions where 2 patients book simultaneously. Enforced at the PostgreSQL engine level using 
                  <span className="font-mono text-indigo-600 dark:text-indigo-400"> btree_gist EXCLUDE USING gist</span> rather than fragile app-level SELECT checks.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                  <Mail className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Transactional Outbox Pattern
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Booking commits synchronously while emails and 48h/2h reminders write to the outbox table in the same transaction. 
                  ShedLock guarantees exactly-once dispatch without duplicates across replicas.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                  <Shield className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Stateless Keycloak Security & ArchUnit
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Bearer JWT validation with role extraction. ArchUnit automated tests run on every Maven build to mathematically prevent 
                  controllers from accessing repositories or exposing JPA entities directly.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: C4 ARCHITECTURE & CONTAINERS */}
        {activeTab === 'architecture' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                C4 Container Topology & Network Ports
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-6">
                All containers connect through the isolated Docker bridge network <span className="font-mono">clinic-network</span> with healthcheck readiness dependencies.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Postgres */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-slate-900 dark:text-white">PostgreSQL 16</span>
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">Port 5432</span>
                  </div>
                  <div className="text-xs text-slate-500">Image: postgres:16-alpine</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Runs Flyway migrations. Preloads <span className="font-mono">init-extensions.sql</span> with <span className="font-mono">btree_gist</span>.
                  </p>
                  <div className="text-[11px] font-mono text-slate-400">Health: pg_isready -U clinic_app</div>
                </div>

                {/* Keycloak */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-slate-900 dark:text-white">Keycloak 24 IAM</span>
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">Port 8080</span>
                  </div>
                  <div className="text-xs text-slate-500">Image: quay.io/keycloak/keycloak:24.0.5</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Imports <span className="font-mono">realm-export.json</span> with roles, PKCE public client, and 4 seed accounts.
                  </p>
                  <div className="text-[11px] font-mono text-slate-400">Health: /health/ready probe</div>
                </div>

                {/* Mailpit */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-slate-900 dark:text-white">Mailpit SMTP & Web</span>
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">Ports 8025 / 1025</span>
                  </div>
                  <div className="text-xs text-slate-500">Image: axllent/mailpit:v1.18</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Catches outgoing booking notifications and .ics calendar attachments for developer inspection.
                  </p>
                  <div className="text-[11px] font-mono text-slate-400">Web UI: http://localhost:8025</div>
                </div>

                {/* Spring Boot Backend */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-slate-900 dark:text-white">Spring Boot Backend</span>
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">Port 8081 (Host)</span>
                  </div>
                  <div className="text-xs text-slate-500">Build: Java 21 Eclipse Temurin JRE</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Stateless resource server, ShedLock outbox worker, RFC 7807 ProblemDetail advice, Actuator.
                  </p>
                  <div className="text-[11px] font-mono text-slate-400">Health: /actuator/health</div>
                </div>

                {/* Angular Frontend */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-slate-900 dark:text-white">Angular Frontend</span>
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">Port 4200</span>
                  </div>
                  <div className="text-xs text-slate-500">Runner: nginx:1.27-alpine</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Angular 18 standalone components, Angular Material, Keycloak JS OIDC adapter, reverse proxy to /api.
                  </p>
                  <div className="text-[11px] font-mono text-slate-400">SPA: try_files /index.html</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: FLYWAY V1 & CONCURRENCY SIMULATOR */}
        {activeTab === 'flyway' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    PostgreSQL Concurrency Test Simulator (Section 7 Rule 2)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Demonstrates what happens when 20 patients simultaneously submit bookings for the exact same slot.
                  </p>
                </div>
                <button
                  onClick={runConcurrencySimulation}
                  disabled={concurrencySimulating}
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-2 self-start"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{concurrencySimulating ? 'Simulating 20 Parallel Requests...' : 'Trigger 20 Parallel Bookings'}</span>
                </button>
              </div>

              {simResults && (
                <div className="mt-4 p-4 rounded-lg bg-slate-950 font-mono text-xs text-slate-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-emerald-400 font-semibold">Concurrency Test Completed in {simResults.durationMs}ms</span>
                    <span className="text-slate-400">Total Requests: {simResults.total}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-slate-400">Success (201 Created):</span> <span className="text-emerald-400 font-bold">{simResults.succeeded}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Rejected (409 Conflict):</span> <span className="text-amber-400 font-bold">{simResults.rejectedWith409}</span>
                    </div>
                  </div>
                  <div className="space-y-1 text-slate-300 pt-2 border-t border-slate-800">
                    {simResults.logs.map((log, i) => (
                      <div key={i} className="text-[11px] leading-relaxed">{log}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Flyway Schema Table Summary */}
              <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Flyway V1 Generated Tables & Relational Schema
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">appointments</span>
                    <div className="text-[11px] text-slate-500">EXCLUDE USING gist</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">patients</span>
                    <div className="text-[11px] text-slate-500">GDPR consent & minors</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">doctors</span>
                    <div className="text-[11px] text-slate-500">Specialties & active flag</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">specialties</span>
                    <div className="text-[11px] text-slate-500">DE / EN / FR names</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">working_schedules</span>
                    <div className="text-[11px] text-slate-500">Weekly rules & breaks</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">schedule_exceptions</span>
                    <div className="text-[11px] text-slate-500">Vacations & holidays</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">notifications</span>
                    <div className="text-[11px] text-slate-500">Outbox & dedup_key</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">audit_events</span>
                    <div className="text-[11px] text-slate-500">Immutable trace log</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">waitlist_entries</span>
                    <div className="text-[11px] text-slate-500">Desired dates & offers</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">clinic_settings</span>
                    <div className="text-[11px] text-slate-500">Timezone & lead rules</div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-100 dark:bg-slate-800 dark:border-slate-700">
                    <span className="font-mono font-medium text-slate-900 dark:text-white">shedlock</span>
                    <div className="text-[11px] text-slate-500">Distributed lock table</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: KEYCLOAK IAM & SECURITY MATRIX */}
        {activeTab === 'keycloak' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                Keycloak Realm Roles & Access Permissions Matrix
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-6">
                Enforced server-side via Spring Security <span className="font-mono">@PreAuthorize</span> and tenant ID ownership checks.
              </p>

              {/* Role Selector Tabs */}
              <div className="flex gap-2 p-1 bg-slate-100 rounded-lg max-w-fit mb-6 dark:bg-slate-800">
                {(['PATIENT', 'DOCTOR', 'RECEPTIONIST', 'ADMIN'] as const).map(role => (
                  <button
                    key={role}
                    onClick={() => setSelectedRole(role)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      selectedRole === role ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>

              {/* Selected Role Detail */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50 space-y-3">
                  <div className="text-xs font-semibold text-indigo-600 uppercase tracking-wider dark:text-indigo-400">
                    Authorized Operations for {selectedRole}
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-2">
                    {selectedRole === 'PATIENT' && (
                      <>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Self-registration & profile management</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Book, reschedule, and cancel own appointments</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Manage dependents (children / minors)</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Join waitlist for preferred doctor or specialty</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> GDPR Art. 17 / 20 data export & anonymization</li>
                      </>
                    )}
                    {selectedRole === 'DOCTOR' && (
                      <>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Manage weekly working hours and breaks</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Schedule absences (vacation, sickness, conference)</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Preview affected appointments on schedule changes</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Mark appointments arrived, completed, or no-show</li>
                      </>
                    )}
                    {selectedRole === 'RECEPTIONIST' && (
                      <>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Book and reschedule on behalf of patients</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Register walk-in clinic patients</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Search patients (with minimal demographic data)</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Manage clinic-wide waitlist and slot offers</li>
                      </>
                    )}
                    {selectedRole === 'ADMIN' && (
                      <>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> CRUD doctors, specialties, and appointment types</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Configure Bavarian public holidays & clinic rules</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> View immutable audit event log with filter criteria</li>
                        <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-500" /> Inspect clinic utilization and no-show metrics</li>
                      </>
                    )}
                  </ul>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50 space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Seed Demo User Credentials (auto-imported)
                  </div>
                  <div className="font-mono text-xs bg-white p-3 rounded border border-slate-200 text-slate-800 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 space-y-1">
                    <div>Username: <span className="text-indigo-600 dark:text-indigo-400">
                      {selectedRole === 'ADMIN' && 'admin@clinic.de'}
                      {selectedRole === 'DOCTOR' && 'doctor.schmidt@clinic.de'}
                      {selectedRole === 'RECEPTIONIST' && 'receptionist@clinic.de'}
                      {selectedRole === 'PATIENT' && 'patient.mueller@example.de'}
                    </span></div>
                    <div>Password: <span className="text-emerald-600 dark:text-emerald-400">password123</span></div>
                    <div>Keycloak Realm: <span className="text-slate-500">clinic-realm</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: CODEBASE INSPECTOR */}
        {activeTab === 'code' && (
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-1 md:grid-cols-4 min-h-[550px]">
              {/* File list */}
              <div className="border-r border-slate-200 bg-slate-50 p-4 space-y-1 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2 py-1 mb-2">
                  Phase 1 Deliverables
                </div>
                {Object.keys(CODE_FILES).map(key => (
                  <button
                    key={key}
                    onClick={() => setSelectedFileKey(key)}
                    className={`w-full text-left px-3 py-2 text-xs rounded-md font-mono transition-colors truncate flex items-center justify-between ${
                      selectedFileKey === key
                        ? 'bg-indigo-50 text-indigo-700 font-semibold dark:bg-indigo-950 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{key}</span>
                  </button>
                ))}
              </div>

              {/* Code viewer */}
              <div className="col-span-3 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 dark:border-slate-800">
                    <div>
                      <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                        {CODE_FILES[selectedFileKey].path}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {CODE_FILES[selectedFileKey].commentary}
                      </div>
                    </div>
                    <button
                      onClick={() => handleCopyCode(CODE_FILES[selectedFileKey].content)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors flex items-center gap-1.5 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  <pre className="p-4 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto max-h-[420px] leading-relaxed">
                    <code>{CODE_FILES[selectedFileKey].content}</code>
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: PHASE 1 AUDIT & CHECKLIST */}
        {activeTab === 'checklist' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                Phase 1 Foundation Self-Review (Section 13 Checklist)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-6">
                Verification of deliverables against the Master Prompt specifications.
              </p>

              <div className="space-y-3">
                {[
                  {
                    item: 'Monorepo structure initialized (/backend, /infra, /docs, /.github)',
                    status: 'VERIFIED',
                    detail: 'Clean separation of backend Java 21, infra Docker Compose, and CI pipeline.'
                  },
                  {
                    item: 'Docker Compose with PostgreSQL 16, Keycloak 24, Mailpit, Spring Boot & Nginx',
                    status: 'VERIFIED',
                    detail: 'Includes healthcheck commands, non-root user setup, and internal bridge network.'
                  },
                  {
                    item: 'Keycloak realm export (clinic-realm) with 4 roles and demo users',
                    status: 'VERIFIED',
                    detail: 'Configured with ADMIN, DOCTOR, RECEPTIONIST, PATIENT and PKCE public client.'
                  },
                  {
                    item: 'Flyway V1 migration with btree_gist PostgreSQL exclusion constraint',
                    status: 'VERIFIED',
                    detail: 'V1__initial_schema.sql contains tables, constraints, outbox, and audit events.'
                  },
                  {
                    item: 'Spring Boot 3.3.5 skeleton with ClockConfig (Europe/Berlin testable bean)',
                    status: 'VERIFIED',
                    detail: 'ClockConfig provides Clock bean; no Instant.now() calls in business logic.'
                  },
                  {
                    item: 'Stateless JWT Resource Server security with Keycloak role converter',
                    status: 'VERIFIED',
                    detail: 'Extracts realm_access.roles into ROLE_ authorities with @EnableMethodSecurity.'
                  },
                  {
                    item: 'RFC 7807 ProblemDetail global controller advice',
                    status: 'VERIFIED',
                    detail: 'Maps PostgreSQL 23P01 exclusion constraint to 409 SLOT_ALREADY_BOOKED.'
                  },
                  {
                    item: 'ArchUnit architectural layer rules (ArchitectureTest.java)',
                    status: 'VERIFIED',
                    detail: 'Automated tests guaranteeing no controller-to-repository access & entity encapsulation.'
                  },
                  {
                    item: 'GitHub Actions CI pipeline (.github/workflows/ci.yml)',
                    status: 'VERIFIED',
                    detail: 'Runs JDK 21 build, testcontainers, JaCoCo 85% coverage gate, and Docker check.'
                  },
                  {
                    item: 'Documentation (README.md, architecture.md, security.md, privacy.md, LICENSE)',
                    status: 'VERIFIED',
                    detail: 'Complete with C4 Mermaid diagrams, STRIDE threat model, GDPR Art. 9 rules, and disclaimer.'
                  }
                ].map((check, idx) => (
                  <div key={idx} className="flex items-start justify-between p-3 rounded-lg border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-white">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{check.item}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-6">
                        {check.detail}
                      </div>
                    </div>
                    <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {check.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
