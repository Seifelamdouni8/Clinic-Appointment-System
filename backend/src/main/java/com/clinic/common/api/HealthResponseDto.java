package com.clinic.common.api;

import java.time.Instant;
import java.util.Map;

/**
 * Public System Health Response DTO.
 * Exposes non-sensitive operational information and clinic timezone.
 */
public record HealthResponseDto(
    String status,
    String application,
    String environment,
    String clinicTimezone,
    Instant serverTimeUtc,
    String localTime,
    Map<String, String> components
) {
}
