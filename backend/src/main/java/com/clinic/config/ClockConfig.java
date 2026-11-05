package com.clinic.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.ZoneId;

/**
 * Clock Configuration for deterministic time calculation.
 * Ensures all services consume this testable bean rather than calling Instant.now() directly.
 */
@Configuration
public class ClockConfig {

    @Value("${clinic.timezone:Europe/Berlin}")
    private String clinicTimezone;

    /**
     * System clock anchored to UTC for internal storage while configured for the clinic's local zone.
     */
    @Bean
    public Clock clock() {
        return Clock.system(ZoneId.of(clinicTimezone));
    }

    @Bean
    public ZoneId clinicZoneId() {
        return ZoneId.of(clinicTimezone);
    }
}
