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
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtProvider jwtProvider;
    @Mock private TotpService totpService;
    @Mock private MfaSecretCipher mfaSecretCipher;

    private JwtProperties jwtProperties;
    private AuthService authService;
    private User testUser;

    @BeforeEach
    void setUp() {
        jwtProperties = new JwtProperties(
            "test-secret-key-for-unit-tests-must-be-at-least-256-bits-long-for-hmac-sha",
            900_000L,
            604_800_000L
        );
        authService = new AuthService(
            userRepository,
            refreshTokenRepository,
            passwordEncoder,
            jwtProvider,
            jwtProperties,
            totpService,
            mfaSecretCipher
        );

        testUser = User.builder()
            .id(UUID.randomUUID())
            .email("test@test.com")
            .password("encoded-password")
            .name("Test User")
            .role(Role.ADMIN)
            .active(true)
            .tokenVersion(0L)
            .build();
    }

    @Test
    @DisplayName("login — success with valid credentials returns tokens, mfaRequired=false and user DTO")
    void login_success() {
        when(userRepository.findByEmailAndDeletedAtIsNull("test@test.com"))
            .thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        when(jwtProvider.generateAccessToken(testUser.getId(), testUser.getEmail(), "ADMIN", 0L))
            .thenReturn("access-token");
        when(jwtProvider.generateRefreshToken()).thenReturn("refresh-token");
        when(refreshTokenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.save(any())).thenReturn(testUser);

        TokenResponse response = authService.login(new LoginRequest("test@test.com", "password"));

        assertNotNull(response);
        assertEquals("access-token", response.accessToken());
        assertEquals("refresh-token", response.refreshToken());
        assertEquals(900L, response.expiresIn());
        assertEquals(Boolean.FALSE, response.mfaRequired());
        assertNotNull(response.user());
        assertEquals(testUser.getId(), response.user().id());
        assertEquals("Test User", response.user().fullName());
        assertEquals("ADMIN", response.user().role());
        assertFalse(response.user().mfaEnabled());
    }

    @Test
    @DisplayName("login — returns MFA challenge when user has MFA enabled")
    void login_mfaRequired() {
        testUser.setMfaEnabled(true);
        when(userRepository.findByEmailAndDeletedAtIsNull("test@test.com"))
            .thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        when(jwtProvider.generateMfaToken(testUser.getId())).thenReturn("mfa-challenge-token");

        TokenResponse response = authService.login(new LoginRequest("test@test.com", "password"));

        assertEquals(Boolean.TRUE, response.mfaRequired());
        assertEquals("mfa-challenge-token", response.mfaToken());
        assertNull(response.accessToken());
        assertNull(response.user());
    }

    @Test
    @DisplayName("login — throws UnauthorizedException for wrong password")
    void login_wrongPassword() {
        when(userRepository.findByEmailAndDeletedAtIsNull("test@test.com"))
            .thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("wrong", "encoded-password")).thenReturn(false);
        when(userRepository.save(any())).thenReturn(testUser);

        assertThrows(UnauthorizedException.class,
            () -> authService.login(new LoginRequest("test@test.com", "wrong")));
    }

    @Test
    @DisplayName("login — throws UnauthorizedException for non-existent user")
    void login_nonExistentUser() {
        when(userRepository.findByEmailAndDeletedAtIsNull("nobody@test.com"))
            .thenReturn(Optional.empty());

        assertThrows(UnauthorizedException.class,
            () -> authService.login(new LoginRequest("nobody@test.com", "password")));
    }

    @Test
    @DisplayName("login — throws UnauthorizedException for inactive user")
    void login_inactiveUser() {
        testUser.setActive(false);
        when(userRepository.findByEmailAndDeletedAtIsNull("test@test.com"))
            .thenReturn(Optional.of(testUser));

        assertThrows(UnauthorizedException.class,
            () -> authService.login(new LoginRequest("test@test.com", "password")));
    }

    @Test
    @DisplayName("login — increments failed attempts on wrong password")
    void login_incrementsFailedAttempts() {
        when(userRepository.findByEmailAndDeletedAtIsNull("test@test.com"))
            .thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("wrong", "encoded-password")).thenReturn(false);
        when(userRepository.save(any())).thenReturn(testUser);

        assertThrows(UnauthorizedException.class,
            () -> authService.login(new LoginRequest("test@test.com", "wrong")));

        assertEquals(1, testUser.getFailedAttempts());
    }

    @Test
    @DisplayName("verifyMfa — exchanges valid MFA token and code for full session tokens")
    void verifyMfa_success() {
        testUser.setMfaEnabled(true);
        testUser.setMfaSecret("encrypted-secret");

        when(jwtProvider.parseMfaToken("mfa-token")).thenReturn(Optional.of(testUser.getId()));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(mfaSecretCipher.decrypt("encrypted-secret")).thenReturn("PLAINSECRET");
        when(totpService.verify("PLAINSECRET", "123456", null)).thenReturn(555L);
        when(jwtProvider.generateAccessToken(testUser.getId(), testUser.getEmail(), "ADMIN", 0L))
            .thenReturn("access-token");
        when(jwtProvider.generateRefreshToken()).thenReturn("refresh-token");
        when(refreshTokenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.save(any())).thenReturn(testUser);

        TokenResponse response = authService.verifyMfa(new MfaVerifyRequest("mfa-token", "123456"));

        assertEquals("access-token", response.accessToken());
        assertEquals(Boolean.FALSE, response.mfaRequired());
        assertTrue(response.user().mfaEnabled());
        assertEquals(555L, testUser.getMfaLastUsedStep());
    }

    @Test
    @DisplayName("refresh — rotates valid token and returns new tokens")
    void refresh_success() {
        RefreshToken stored = RefreshToken.builder()
            .id(UUID.randomUUID())
            .tokenHash("hash")
            .userId(testUser.getId())
            .expiresAt(LocalDateTime.now().plusDays(1))
            .revoked(false)
            .build();

        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(stored));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(jwtProvider.generateAccessToken(testUser.getId(), testUser.getEmail(), "ADMIN", 0L))
            .thenReturn("new-access-token");
        when(jwtProvider.generateRefreshToken()).thenReturn("new-refresh-token");
        when(refreshTokenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        TokenResponse response = authService.refresh("raw-refresh-token");

        assertTrue(stored.isRevoked());
        assertEquals("new-access-token", response.accessToken());
        assertEquals("new-refresh-token", response.refreshToken());
    }

    @Test
    @DisplayName("refresh — detects reuse of revoked token, revokes all user tokens and increments tokenVersion")
    void refresh_reuseDetection_revokesAllAndBumpsTokenVersion() {
        RefreshToken revokedToken = RefreshToken.builder()
            .id(UUID.randomUUID())
            .tokenHash("hash")
            .userId(testUser.getId())
            .expiresAt(LocalDateTime.now().plusDays(1))
            .revoked(true)
            .build();

        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(revokedToken));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));

        assertThrows(UnauthorizedException.class, () -> authService.refresh("replayed-token"));

        verify(refreshTokenRepository).revokeAllByUserId(testUser.getId());
        assertEquals(1L, testUser.getTokenVersion());
        verify(userRepository).save(testUser);
    }

    @Test
    @DisplayName("refresh — rejects soft-deleted user")
    void refresh_deletedUser_throwsUnauthorized() {
        testUser.setDeletedAt(LocalDateTime.now());
        RefreshToken stored = RefreshToken.builder()
            .id(UUID.randomUUID())
            .tokenHash("hash")
            .userId(testUser.getId())
            .expiresAt(LocalDateTime.now().plusDays(1))
            .revoked(false)
            .build();

        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(stored));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));

        assertThrows(UnauthorizedException.class, () -> authService.refresh("raw-refresh-token"));
    }

    @Test
    @DisplayName("logout — revokes refresh tokens and increments tokenVersion with or without refreshToken body")
    void logout_revokesAndBumpsTokenVersion() {
        CustomUserDetails principal = new CustomUserDetails(testUser);
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));

        authService.logout(principal, null);

        verify(refreshTokenRepository).revokeAllByUserId(testUser.getId());
        assertEquals(1L, testUser.getTokenVersion());
        verify(userRepository).save(testUser);
    }

    @Test
    @DisplayName("logout — ignores refreshToken belonging to a different user without revoking it")
    void logout_doesNotRevokeAnotherUsersRefreshToken() {
        CustomUserDetails principal = new CustomUserDetails(testUser);
        UUID otherUserId = UUID.randomUUID();
        RefreshToken otherUsersToken = RefreshToken.builder()
            .id(UUID.randomUUID())
            .tokenHash("other-hash")
            .userId(otherUserId)
            .expiresAt(LocalDateTime.now().plusDays(1))
            .revoked(false)
            .build();

        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(otherUsersToken));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));

        authService.logout(principal, "other-users-refresh-token");

        assertFalse(otherUsersToken.isRevoked());
        verify(refreshTokenRepository, never()).save(otherUsersToken);
        verify(refreshTokenRepository, never()).revokeAllByUserId(otherUserId);
        verify(refreshTokenRepository).revokeAllByUserId(testUser.getId());
        assertEquals(1L, testUser.getTokenVersion());
    }

    @Test
    @DisplayName("changePassword — rejects null principal cleanly with UnauthorizedException")
    void changePassword_nullPrincipal() {
        assertThrows(UnauthorizedException.class,
            () -> authService.changePassword(null, new ChangePasswordRequest("OldPass123!", "NewStrong#2026")));
        verifyNoInteractions(userRepository);
    }

    @Test
    @DisplayName("changePassword — rejects reusing the same password")
    void changePassword_samePassword_throwsBusinessRule() {
        CustomUserDetails principal = new CustomUserDetails(testUser);
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("CurrentPass#1", "encoded-password")).thenReturn(true);

        assertThrows(BusinessRuleException.class,
            () -> authService.changePassword(principal, new ChangePasswordRequest("CurrentPass#1", "CurrentPass#1")));
    }

    @Test
    @DisplayName("changePassword — rejects password exceeding 72 UTF-8 bytes as defense in depth")
    void changePassword_exceeding72Utf8Bytes_throwsBusinessRule() {
        CustomUserDetails principal = new CustomUserDetails(testUser);
        String over72Bytes = "Aa1!" + "ñ".repeat(68); // 72 chars, 140 UTF-8 bytes

        BusinessRuleException ex = assertThrows(BusinessRuleException.class,
            () -> authService.changePassword(principal, new ChangePasswordRequest("CurrentPass#1", over72Bytes)));

        assertEquals("PASSWORD_TOO_LONG", ex.getErrorCode());
        verifyNoInteractions(userRepository, passwordEncoder, refreshTokenRepository);
    }

    @Test
    @DisplayName("changePassword — encodes new password, bumps tokenVersion and revokes all refresh tokens")
    void changePassword_success() {
        CustomUserDetails principal = new CustomUserDetails(testUser);
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("CurrentPass#1", "encoded-password")).thenReturn(true);
        when(passwordEncoder.matches("NewStrongPass#2026", "encoded-password")).thenReturn(false);
        when(passwordEncoder.encode("NewStrongPass#2026")).thenReturn("new-encoded-password");

        authService.changePassword(principal, new ChangePasswordRequest("CurrentPass#1", "NewStrongPass#2026"));

        assertEquals("new-encoded-password", testUser.getPassword());
        assertEquals(1L, testUser.getTokenVersion());
        verify(userRepository).save(testUser);
        verify(refreshTokenRepository).revokeAllByUserId(testUser.getId());
    }

    @Test
    @DisplayName("getCurrentUser — returns AuthUserDto for active user and rejects null principal")
    void getCurrentUser_successAndNull() {
        assertThrows(UnauthorizedException.class, () -> authService.getCurrentUser(null));

        CustomUserDetails principal = new CustomUserDetails(testUser);
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));

        TokenResponse.AuthUserDto dto = authService.getCurrentUser(principal);
        assertEquals(testUser.getId(), dto.id());
        assertEquals("test@test.com", dto.email());
        assertEquals("Test User", dto.fullName());
    }
}
