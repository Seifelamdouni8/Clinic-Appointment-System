# Privacy Policy & GDPR (DSGVO) Compliance

## 1. Classification of Health Data (Art. 9 GDPR)

Under Article 9 of the EU General Data Protection Regulation (GDPR / DSGVO), patient appointment records, doctor visits, and medical specialties constitute **special-category data**. The system implements the following guarantees:

1. **Data Minimization (Art. 5(1)(c))**:
   - Appointment reasons are limited to short, non-clinical administrative descriptions (e.g. "Check-up", "Follow-up consultation").
   - Detailed diagnosis, treatment histories, prescriptions, or clinical notes are **strictly prohibited** in this scheduling platform.
   - Outbox email notifications never include clinical details—only date, time, doctor name, clinic room, and booking reference.

2. **Purpose Limitation (Art. 5(1)(b))**:
   - Data stored is used exclusively for scheduling, attendance verification, reminder delivery, and waitlist prioritization.

3. **Consent Tracking (Art. 7)**:
   - The `patients` record immutably captures the exact `privacy_policy_version` and ISO-8601 `consent_timestamp` agreed to upon registration.

4. **Right to Erasure & Anonymization (Art. 17)**:
   - When a patient requests account deletion, future scheduled appointments are cancelled with doctor notification.
   - Under German medical retention obligations (§ 630f BGB requires retention of documentation), past historical appointment timestamps cannot simply be dropped. Instead, the patient record is **anonymized**: personal identifying fields (`first_name`, `last_name`, `email`, `phone_number`, `street_address`, `insurance_number`) are purged and replaced with anonymized hashes, setting `is_anonymized = TRUE`.

5. **Right to Data Portability (Art. 20)**:
   - Patients can trigger a structured export (`GET /api/v1/me/export`) returning all stored profile fields and appointment history in machine-readable JSON format.
