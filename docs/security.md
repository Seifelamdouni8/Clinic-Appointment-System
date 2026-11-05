# Security Architecture & Threat Model

## 1. Threat Modeling (STRIDE Summary)

| STRIDE Threat | Potential Vulnerability | Mitigation Implemented |
|---|---|---|
| **Spoofing** | Attacker impersonates patient or physician | Keycloak OpenID Connect authentication with Authorization Code Flow + PKCE. Stateless JWT validation on backend via RS256 signatures from JWKS endpoint. |
| **Tampering** | Man-in-the-middle alters booking parameters or timestamps | Strict TLS transport, ISO-8601 UTC timestamps, PostgreSQL row versioning (`@Version`) with optimistic concurrency checks. |
| **Repudiation** | User denies booking or cancelling an appointment | Immutable `audit_events` table capturing `actor_sub`, `actor_role`, `action`, `entity_id`, IP address, and timestamp for all state transitions. |
| **Information Disclosure** | IDOR: Patient reads another patient's medical visits or profile | Method security (`@PreAuthorize`) enforcing that patients can only retrieve appointments where `patient.userSub == authentication.name`. Front desk staff only receive minimal demographic info. |
| **Denial of Service** | Bot exhausts available appointment slots | Idempotency keys (`Idempotency-Key` header), rate limiting, and clinic setting limiting maximum open future bookings per patient. |
| **Elevation of Privilege** | Patient attempts doctor schedule alteration | Keycloak realm roles (`PATIENT`, `DOCTOR`, `RECEPTIONIST`, `ADMIN`) mapped to Spring Security authorities. Endpoints reject requests without corresponding role permissions. |

---

## 2. OWASP Top 10 Mapping

1. **A01: Broken Access Control**: Rigorously addressed by Spring Security method security, tenant/patient ID ownership checks, and ArchUnit architecture tests ensuring no unauthenticated access to domain operations.
2. **A02: Cryptographic Failures**: Passwords handled strictly by Keycloak using Argon2/PBKDF2 with salt. Database stores only tokens and hashed references; patient insurance numbers encrypted.
3. **A03: Injection**: All persistence queries use Spring Data JPA parameter binding or explicit parameterized SQL. Zero dynamic string concatenation in database interactions.
4. **A04: Insecure Design**: Concurrency double-booking solved at the relational database engine level via PostgreSQL `btree_gist` exclusion constraints.
5. **A05: Security Misconfiguration**: Default Spring Boot security headers enabled (CSP, HSTS, X-Content-Type-Options, Frame-Options). Actuator endpoints restricted to internal infrastructure.
6. **A06: Vulnerable and Outdated Components**: GitHub Actions CI with Dependabot scanning. Strict Maven version pinning.
7. **A07: Identification and Authentication Failures**: Keycloak brute force protection configured (lockout after 5 failed attempts, progressive delay).
8. **A08: Software and Data Integrity Failures**: Flyway migration checksum verification enabled on startup (`validate-on-migrate: true`).
9. **A09: Security Logging and Monitoring Failures**: Standardized audit log stream with correlation ID (MDC) tracing. Strict prohibition of personal medical data in application log outputs.
10. **A10: Server-Side Request Forgery (SSRF)**: The application does not fetch arbitrary external webhooks or user-provided URLs.
