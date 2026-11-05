package com.clinic.common;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;

import static org.assertj.core.api.Assertions.assertThat;

class ClockTest {

    private final ZoneId berlinZone = ZoneId.of("Europe/Berlin");

    @Test
    @DisplayName("Clock correctly converts fixed instant to Europe/Berlin local time in standard winter time (CET = UTC+1)")
    void testStandardWinterTime() {
        // 2026-01-15T10:00:00Z -> 11:00:00 Europe/Berlin (UTC+1)
        Instant fixedInstant = Instant.parse("2026-01-15T10:00:00Z");
        Clock fixedClock = Clock.fixed(fixedInstant, berlinZone);

        ZonedDateTime localTime = fixedClock.instant().atZone(fixedClock.getZone());
        assertThat(localTime.getHour()).isEqualTo(11);
        assertThat(localTime.getOffset().getTotalSeconds()).isEqualTo(3600); // UTC+1
    }

    @Test
    @DisplayName("Clock correctly converts fixed instant to Europe/Berlin local time during Daylight Saving Time (CEST = UTC+2)")
    void testDaylightSavingSummerTime() {
        // 2026-07-15T10:00:00Z -> 12:00:00 Europe/Berlin (UTC+2)
        Instant fixedInstant = Instant.parse("2026-07-15T10:00:00Z");
        Clock fixedClock = Clock.fixed(fixedInstant, berlinZone);

        ZonedDateTime localTime = fixedClock.instant().atZone(fixedClock.getZone());
        assertThat(localTime.getHour()).isEqualTo(12);
        assertThat(localTime.getOffset().getTotalSeconds()).isEqualTo(7200); // UTC+2
    }
}
