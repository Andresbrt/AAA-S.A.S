package com.aaasas.inmobiliaria.auth.application;

import com.aaasas.inmobiliaria.auth.api.ChangePasswordRequest;
import com.aaasas.inmobiliaria.auth.api.LoginRequest;
import com.aaasas.inmobiliaria.auth.api.MfaVerifyRequest;
import com.aaasas.inmobiliaria.auth.api.TokenResponse;
import com.aaasas.inmobiliaria.auth.domain.RefreshToken;
import com.aaasas.inmobiliaria.auth.infrastructure.MfaSecretCipher;
import com.aaasas.inmobiliaria.auth.infrastructure.RefreshTokenRepository;
import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.security.jwt.JwtProperties;
import com.aaasas.inmobiliaria.security.jwt.JwtProvider;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.UnauthorizedException;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final int LOCK_DURATION_MINUTES = 15;
    private static final int BCRYPT_MAX_UTF8_BYTES = 72;

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtProvider jwtProvider;
    private final JwtProperties jwtProperties;
    private final TotpService totpService;
    private final MfaSecretCipher mfaSecretCipher;

    // noRollbackFor: los intentos fallidos y el bloqueo deben persistir aunque se lance la excepción
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public TokenResponse login(LoginRequest request) {
        User user = userRepository.findByEmailAndDeletedAtIsNull(request.email())
            .orElseThrow(() -> new UnauthorizedException("Credenciales inválidas."));

        if (!user.isActive()) {
            throw new UnauthorizedException("Cuenta desactivada. Contacte al administrador.");
        }

        if (user.isAccountLocked()) {
            throw new UnauthorizedException("Cuenta bloqueada temporalmente. Intente más tarde.");
        }

        if (!passwordEncoder.matches(request.password(), user.getPassword())) {
            registerFailedAttempt(user);
            throw new UnauthorizedException("Credenciales inválidas.");
        }

        // Paso 2 obligatorio: no se emiten tokens de acceso hasta validar el código TOTP
        if (user.isMfaEnabled()) {
            return TokenResponse.mfaChallenge(jwtProvider.generateMfaToken(user.getId()));
        }

        // Reset failed attempts on successful login
        user.resetFailedAttempts();
        userRepository.save(user);

        return generateTokens(user);
    }

    /**
     * Paso 2 del login con MFA. Los códigos erróneos cuentan como intentos fallidos
     * y bloquean la cuenta igual que una contraseña incorrecta.
     */
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public TokenResponse verifyMfa(MfaVerifyRequest request) {
        UUID userId = jwtProvider.parseMfaToken(request.mfaToken())
            .orElseThrow(() -> new UnauthorizedException("La sesión de verificación expiró. Inicia sesión de nuevo."));

        User user = userRepository.findById(userId)
            .filter(u -> u.getDeletedAt() == null && u.isActive())
            .orElseThrow(() -> new UnauthorizedException("Credenciales inválidas."));

        if (user.isAccountLocked()) {
            throw new UnauthorizedException("Cuenta bloqueada temporalmente. Intente más tarde.");
        }
        if (!user.isMfaEnabled() || user.getMfaSecret() == null) {
            throw new UnauthorizedException("La verificación en 2 pasos no está activa para esta cuenta.");
        }

        String secret = mfaSecretCipher.decrypt(user.getMfaSecret());
        long step = totpService.verify(secret, request.code(), user.getMfaLastUsedStep());
        if (step < 0) {
            registerFailedAttempt(user);
            throw new UnauthorizedException("Código de verificación inválido.");
        }

        user.setMfaLastUsedStep(step);
        user.resetFailedAttempts();
        userRepository.save(user);
        log.info("MFA verified for user: {}", user.getEmail());

        return generateTokens(user);
    }

    private void registerFailedAttempt(User user) {
        user.incrementFailedAttempts();
        if (user.getFailedAttempts() >= MAX_FAILED_ATTEMPTS) {
            user.lock(LOCK_DURATION_MINUTES);
            log.warn("Account locked for user: {}", user.getEmail());
        }
        userRepository.save(user);
    }

    // noRollbackFor: la revocación por expiración o detección de reúso debe persistir aunque se lance UnauthorizedException
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public TokenResponse refresh(String refreshTokenValue) {
        if (refreshTokenValue == null || refreshTokenValue.isBlank()) {
            throw new UnauthorizedException("Refresh token inválido.");
        }

        String tokenHash = hashToken(refreshTokenValue);
        RefreshToken storedToken = refreshTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(() -> new UnauthorizedException("Refresh token inválido."));

        if (storedToken.isRevoked()) {
            // Detección de reúso de refresh token rotado: revoca toda la sesión activa del usuario
            log.warn("Refresh token reuse detected for userId={}; revoking all active tokens.", storedToken.getUserId());
            refreshTokenRepository.revokeAllByUserId(storedToken.getUserId());
            userRepository.findById(storedToken.getUserId()).ifPresent(user -> {
                user.incrementTokenVersion();
                userRepository.save(user);
            });
            throw new UnauthorizedException("Refresh token inválido o reutilizado.");
        }

        if (storedToken.isExpired()) {
            storedToken.setRevoked(true);
            refreshTokenRepository.save(storedToken);
            throw new UnauthorizedException("Refresh token expirado.");
        }

        // Rotate: revoke old, issue new
        storedToken.setRevoked(true);
        refreshTokenRepository.save(storedToken);

        User user = userRepository.findById(storedToken.getUserId())
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new UnauthorizedException("Usuario no encontrado."));

        if (!user.isActive()) {
            throw new UnauthorizedException("Cuenta desactivada. Contacte al administrador.");
        }
        if (user.isAccountLocked()) {
            throw new UnauthorizedException("Cuenta bloqueada temporalmente. Intente más tarde.");
        }

        return generateTokens(user);
    }

    @Transactional
    public void logout(String refreshTokenValue) {
        logout(null, refreshTokenValue);
    }

    /**
     * Cierra la sesión revocando el refresh token presentado (si existe), revocando
     * los refresh tokens activos del usuario e incrementando {@code tokenVersion}
     * para invalidar inmediatamente los access tokens emitidos previamente.
     */
    @Transactional
    public void logout(CustomUserDetails currentUser, String refreshTokenValue) {
        UUID userId = currentUser != null ? currentUser.getId() : null;

        if (refreshTokenValue != null && !refreshTokenValue.isBlank()) {
            String tokenHash = hashToken(refreshTokenValue);
            RefreshToken token = refreshTokenRepository.findByTokenHash(tokenHash).orElse(null);
            if (token != null) {
                if (userId != null && !token.getUserId().equals(userId)) {
                    log.warn("Ignoring logout refresh token owned by a different user: authUserId={}", userId);
                } else {
                    if (!token.isRevoked()) {
                        token.setRevoked(true);
                        refreshTokenRepository.save(token);
                    }
                    if (userId == null) {
                        userId = token.getUserId();
                    }
                }
            }
        }

        if (userId != null) {
            refreshTokenRepository.revokeAllByUserId(userId);
            userRepository.findById(userId).ifPresent(user -> {
                user.incrementTokenVersion();
                userRepository.save(user);
            });
        }
    }

    @Transactional(readOnly = true)
    public TokenResponse.AuthUserDto getCurrentUser(CustomUserDetails currentUser) {
        if (currentUser == null) {
            throw new UnauthorizedException("Autenticación requerida.");
        }
        User user = userRepository.findById(currentUser.getId())
            .filter(u -> u.getDeletedAt() == null && u.isActive())
            .orElseThrow(() -> new UnauthorizedException("Usuario no encontrado o inactivo."));
        return toAuthUserDto(user);
    }

    @Transactional
    public void changePassword(CustomUserDetails currentUser, ChangePasswordRequest request) {
        if (currentUser == null) {
            throw new UnauthorizedException("Autenticación requerida.");
        }

        if (request == null || request.newPassword() == null
                || request.newPassword().getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_UTF8_BYTES) {
            throw new BusinessRuleException(
                "La contraseña no puede superar los 72 bytes en UTF-8.",
                "PASSWORD_TOO_LONG"
            );
        }

        User user = userRepository.findById(currentUser.getId())
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new UnauthorizedException("Usuario no encontrado."));

        if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
            throw new BusinessRuleException("La contraseña actual es incorrecta.", "INVALID_CURRENT_PASSWORD");
        }

        if (passwordEncoder.matches(request.newPassword(), user.getPassword())) {
            throw new BusinessRuleException("La nueva contraseña no puede ser igual a la contraseña actual.", "SAME_PASSWORD");
        }

        user.setPassword(passwordEncoder.encode(request.newPassword()));
        user.incrementTokenVersion();
        userRepository.save(user);

        // Revoke all refresh tokens on password change (access tokens invalidated via tokenVersion)
        refreshTokenRepository.revokeAllByUserId(user.getId());
        log.info("Password changed and all tokens revoked for user: {}", user.getEmail());
    }

    private TokenResponse generateTokens(User user) {
        String accessToken = jwtProvider.generateAccessToken(
            user.getId(), user.getEmail(), user.getRole().name(), user.getTokenVersion()
        );
        String refreshTokenValue = jwtProvider.generateRefreshToken();

        RefreshToken refreshToken = RefreshToken.builder()
            .tokenHash(hashToken(refreshTokenValue))
            .userId(user.getId())
            .expiresAt(LocalDateTime.now().plusSeconds(jwtProperties.refreshTokenExpirationMs() / 1000))
            .build();
        refreshTokenRepository.save(refreshToken);

        return new TokenResponse(
            accessToken,
            refreshTokenValue,
            jwtProperties.accessTokenExpirationMs() / 1000,
            toAuthUserDto(user)
        );
    }

    private static TokenResponse.AuthUserDto toAuthUserDto(User user) {
        return new TokenResponse.AuthUserDto(
            user.getId(),
            user.getEmail(),
            user.getName(),
            user.getRole().name(),
            user.isMfaEnabled()
        );
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 not available", e);
        }
    }
}
