package com.aaasas.inmobiliaria.shared.ratelimit;

import com.aaasas.inmobiliaria.shared.ratelimit.RateLimiterService.RateLimitResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class RateLimiterServiceTest {

    private RateLimiterService rateLimiterService;

    @BeforeEach
    void setUp() {
        // Capacity: 3 tokens, refill: 1 per 60 seconds for quick testing
        rateLimiterService = new RateLimiterService(
            3, 1, 60,
            2, 1, 60,
            2, 1, 60
        );
    }

    @Test
    @DisplayName("Login limit allows requests up to capacity and rejects subsequent ones with retryAfterSeconds")
    void loginRateLimit_exhaustion() {
        String testIp = "192.168.1.100";

        assertTrue(rateLimiterService.tryConsumeLogin(testIp), "1st attempt should be allowed");
        assertTrue(rateLimiterService.tryConsumeLogin(testIp), "2nd attempt should be allowed");
        assertTrue(rateLimiterService.tryConsumeLogin(testIp), "3rd attempt should be allowed");

        RateLimitResult blocked = rateLimiterService.tryConsumeLoginWithResult(testIp);
        assertFalse(blocked.allowed(), "4th attempt should be blocked by rate limit");
        assertTrue(blocked.retryAfterSeconds() >= 1L, "retryAfterSeconds must be >= 1");

        String otherIp = "192.168.1.101";
        assertTrue(rateLimiterService.tryConsumeLogin(otherIp), "Different IP should not be blocked");
    }

    @Test
    @DisplayName("Lead limit enforces lead-specific capacity")
    void leadRateLimit_exhaustion() {
        String testIp = "10.0.0.5";

        assertTrue(rateLimiterService.tryConsumeLead(testIp));
        assertTrue(rateLimiterService.tryConsumeLead(testIp));
        assertFalse(rateLimiterService.tryConsumeLead(testIp), "3rd lead attempt should exceed limit of 2");
    }

    @Test
    @DisplayName("Brochure limit enforces brochure-specific capacity")
    void brochureRateLimit_exhaustion() {
        String testIp = "172.16.0.2";

        assertTrue(rateLimiterService.tryConsumeBrochure(testIp));
        assertTrue(rateLimiterService.tryConsumeBrochure(testIp));
        assertFalse(rateLimiterService.tryConsumeBrochure(testIp), "3rd brochure download should exceed limit of 2");
    }

    @Test
    @DisplayName("Auth buckets (login, mfa, refresh, logout, change-password) are isolated per endpoint")
    void authBuckets_areIsolated() {
        RateLimiterService service = new RateLimiterService(
            100, 15,
            1, 1, 60, // login
            2, 1, 60, // mfa
            3, 1, 60, // refresh
            2, 1, 60, // logout
            1, 1, 60, // change-password
            2, 1, 60, // lead
            2, 1, 60  // brochure
        );
        String ip = "203.0.113.50";

        assertTrue(service.tryConsumeLoginWithResult(ip).allowed());
        assertFalse(service.tryConsumeLoginWithResult(ip).allowed());

        // Exhausting login does NOT exhaust refresh, mfa, logout, or change-password
        assertTrue(service.tryConsumeRefreshWithResult(ip).allowed());
        assertTrue(service.tryConsumeMfaWithResult(ip).allowed());
        assertTrue(service.tryConsumeLogoutWithResult(ip).allowed());
        assertTrue(service.tryConsumeChangePasswordWithResult(ip).allowed());
    }

    @Test
    @DisplayName("Caffeine cache bounds total tracked IPs to configured maxSize")
    void cacheMaxSize_boundsMemory() {
        long maxSize = 50L;
        RateLimiterService bounded = new RateLimiterService(
            maxSize, 15,
            5, 5, 60,
            5, 5, 60,
            5, 5, 60,
            5, 5, 60,
            5, 5, 60,
            5, 5, 60,
            5, 5, 60
        );

        for (int i = 0; i < 200; i++) {
            bounded.tryConsumeLogin("198.51.100." + i);
        }

        assertTrue(bounded.estimatedLoginBucketCount() <= maxSize,
            "Estimated bucket count should be bounded by Caffeine maximumSize");
    }
}
