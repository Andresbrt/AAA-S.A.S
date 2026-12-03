package com.aaasas.inmobiliaria.auth.api;

import java.util.UUID;

/**
 * Respuesta de autenticación.
 * <ul>
 *   <li>Login normal / MFA verificado: accessToken + refreshToken + {@code mfaRequired=false} + {@code user}.</li>
 *   <li>Usuario con MFA pendiente: {@code mfaRequired=true} + {@code mfaToken} (sin tokens de acceso).</li>
 * </ul>
 * Los campos nulos se omiten en el JSON (jackson non_null).
 */
public record TokenResponse(
    String accessToken,
    String refreshToken,
    String tokenType,
    Long expiresIn,
    Boolean mfaRequired,
    String mfaToken,
    AuthUserDto user
) {
    public record AuthUserDto(
        UUID id,
        String email,
        String fullName,
        String role,
        boolean mfaEnabled
    ) {}

    public TokenResponse(String accessToken, String refreshToken, long expiresIn) {
        this(accessToken, refreshToken, "Bearer", expiresIn, false, null, null);
    }

    public TokenResponse(String accessToken, String refreshToken, long expiresIn, AuthUserDto user) {
        this(accessToken, refreshToken, "Bearer", expiresIn, false, null, user);
    }

    public static TokenResponse mfaChallenge(String mfaToken) {
        return new TokenResponse(null, null, null, null, true, mfaToken, null);
    }
}
