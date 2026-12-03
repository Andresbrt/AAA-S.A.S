package com.aaasas.inmobiliaria.security.jwt;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class JwtProviderTest {

    private JwtProvider jwtProvider;

    @BeforeEach
    void setUp() {
        JwtProperties properties = new JwtProperties(
            "test-secret-key-for-unit-tests-must-be-at-least-256-bits-long-for-hmac-sha",
            60_000L,
            604_800_000L
        );
        jwtProvider = new JwtProvider(properties);
    }

    @Test
    @DisplayName("generateAccessToken embeds userId, email and token_version claim")
    void generateAccessToken_embedsTokenVersion() {
        UUID userId = UUID.randomUUID();
        String token = jwtProvider.generateAccessToken(userId, "admin@test.com", "SUPER_ADMIN", 7L);

        assertTrue(jwtProvider.validateToken(token));
        assertTrue(jwtProvider.isAccessToken(token));
        assertEquals(userId.toString(), jwtProvider.getUserIdFromToken(token));
        assertEquals("admin@test.com", jwtProvider.getEmailFromToken(token));
        assertEquals(Optional.of(7L), jwtProvider.getTokenVersionFromToken(token));
    }

    @Test
    @DisplayName("MFA token cannot be used as access token")
    void mfaToken_isNotAccessToken() {
        UUID userId = UUID.randomUUID();
        String mfaToken = jwtProvider.generateMfaToken(userId);

        assertTrue(jwtProvider.validateToken(mfaToken));
        assertFalse(jwtProvider.isAccessToken(mfaToken));
        assertEquals(Optional.of(userId), jwtProvider.parseMfaToken(mfaToken));
    }

    @Test
    @DisplayName("Expired or tampered tokens fail validation")
    void expiredAndTamperedTokens_failValidation() {
        JwtProperties expiredProps = new JwtProperties(
            "test-secret-key-for-unit-tests-must-be-at-least-256-bits-long-for-hmac-sha",
            -5_000L,
            604_800_000L
        );
        JwtProvider expiredProvider = new JwtProvider(expiredProps);
        String expiredToken = expiredProvider.generateAccessToken(UUID.randomUUID(), "a@b.com", "ADMIN", 0L);

        assertFalse(jwtProvider.validateToken(expiredToken));
        assertFalse(jwtProvider.validateToken("invalid.jwt.token"));
        assertFalse(jwtProvider.isAccessToken(expiredToken));
        assertFalse(jwtProvider.isAccessToken("invalid.jwt.token"));
        assertNull(jwtProvider.getEmailFromToken(expiredToken));
        assertNull(jwtProvider.getUserIdFromToken(expiredToken));
        assertEquals(Optional.empty(), jwtProvider.getTokenVersionFromToken(expiredToken));
        assertEquals(Optional.empty(), jwtProvider.parseClaimsSafely(expiredToken));
        assertEquals(Optional.empty(), jwtProvider.parseClaimsSafely("invalid.jwt.token"));
        assertEquals(Optional.empty(), jwtProvider.parseClaimsSafely(null));
    }
}
