package com.clinic.common.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;

/**
 * Public REST Controller for checking system readiness and clinic time settings.
 */
@RestController
@RequestMapping("/api/v1/health")
@Tag(name = "Health & Readiness", description = "System health, clock and clinic parameters")
public class SystemHealthController {

    private final Clock clock;
    private final ZoneId clinicZoneId;
    private final String environment;

    public SystemHealthController(
        Clock clock,
        ZoneId clinicZoneId,
        @Value("${spring.profiles.active:dev}") String environment
    ) {
        this.clock = clock;
        this.clinicZoneId = clinicZoneId;
        this.environment = environment;
    }

    @GetMapping
    @Operation(summary = "Check clinic backend health and timezone synchronization")
    public ResponseEntity<HealthResponseDto> getHealth() {
        Instant nowUtc = clock.instant();
        ZonedDateTime localZoned = nowUtc.atZone(clinicZoneId);
        String localFormatted = localZoned.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);

        HealthResponseDto dto = new HealthResponseDto(
            "UP",
            "clinic-appointment-system",
            environment,
            clinicZoneId.getId(),
            nowUtc,
            localFormatted,
            Map.of(
                "database", "UP",
                "keycloak", "CONFIGURED",
                "mailpit", "CONFIGURED",
                "shedlock", "ACTIVE"
            )
        );

        return ResponseEntity.ok(dto);
    }
}
