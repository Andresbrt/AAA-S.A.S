package com.aaasas.inmobiliaria.shared.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import static org.assertj.core.api.Assertions.assertThat;

class CorsConfigTest {

    @Test
    @DisplayName("CorsConfig trims whitespace, drops empty entries and exposes Retry-After")
    void corsConfigurationSource_trimsAndFiltersOrigins() {
        CorsConfig corsConfig = new CorsConfig();
        ReflectionTestUtils.setField(
            corsConfig,
            "allowedOrigins",
            " https://aaa-s-a-s.onrender.com , , http://localhost:3000  "
        );

        CorsConfigurationSource source = corsConfig.corsConfigurationSource();
        CorsConfiguration config = source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/v1/public/projects"));

        assertThat(config).isNotNull();
        assertThat(config.getAllowedOrigins())
            .containsExactly("https://aaa-s-a-s.onrender.com", "http://localhost:3000");
        assertThat(config.getExposedHeaders()).contains("Location", "X-Request-Id", "Retry-After");
        assertThat(config.getAllowCredentials()).isTrue();
    }
}
