package com.clinic;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class ClinicApplicationTests {

    @Test
    @DisplayName("Application context loads with test profile")
    void contextLoads() {
        assertThat(true).isTrue();
    }
}
