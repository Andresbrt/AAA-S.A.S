package com.aaasas.inmobiliaria.user.application;

import com.aaasas.inmobiliaria.auth.infrastructure.RefreshTokenRepository;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.user.api.CreateUserRequest;
import com.aaasas.inmobiliaria.user.api.UpdateUserRequest;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private RefreshTokenRepository refreshTokenRepository;

    @InjectMocks
    private UserService userService;

    private User user;

    @BeforeEach
    void setUp() {
        user = User.builder()
            .id(UUID.randomUUID())
            .email("editor@test.com")
            .password("encoded")
            .name("Editor")
            .role(Role.EDITOR)
            .active(true)
            .tokenVersion(0L)
            .build();
    }

    @Test
    @DisplayName("Deactivating user increments tokenVersion and revokes all refresh tokens")
    void update_deactivate_revokesTokens() {
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        userService.update(user.getId(), new UpdateUserRequest(null, null, null, false));

        assertFalse(user.isActive());
        assertEquals(1L, user.getTokenVersion());
        verify(refreshTokenRepository).revokeAllByUserId(user.getId());
    }

    @Test
    @DisplayName("Changing user role increments tokenVersion and revokes all refresh tokens")
    void update_roleChange_revokesTokens() {
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        userService.update(user.getId(), new UpdateUserRequest(null, null, "ADMIN", null));

        assertEquals(Role.ADMIN, user.getRole());
        assertEquals(1L, user.getTokenVersion());
        verify(refreshTokenRepository).revokeAllByUserId(user.getId());
    }

    @Test
    @DisplayName("Updating only display name preserves tokenVersion and active tokens")
    void update_nameOnly_doesNotRevokeTokens() {
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        userService.update(user.getId(), new UpdateUserRequest(null, "Nuevo Nombre", null, null));

        assertEquals(0L, user.getTokenVersion());
        verifyNoInteractions(refreshTokenRepository);
    }

    @Test
    @DisplayName("Deleting user marks deletedAt, deactivates, bumps tokenVersion and revokes refresh tokens")
    void delete_revokesTokensAndBumpsVersion() {
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        userService.delete(user.getId());

        assertNotNull(user.getDeletedAt());
        assertFalse(user.isActive());
        assertEquals(1L, user.getTokenVersion());
        verify(refreshTokenRepository).revokeAllByUserId(user.getId());
    }

    @Test
    @DisplayName("CreateUserRequest enforces 8..72 char and 72 UTF-8 byte password limits")
    void createUserRequest_validatesPasswordUtf8ByteBounds() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            Validator validator = factory.getValidator();

            String tooManyUtf8Bytes = "Aa1!" + "ñ".repeat(35); // 39 chars, 74 UTF-8 bytes
            var overBytesReq = new CreateUserRequest("new@test.com", tooManyUtf8Bytes, "New User", "EDITOR");
            Set<ConstraintViolation<CreateUserRequest>> violations = validator.validate(overBytesReq);
            assertFalse(violations.isEmpty());
            assertTrue(violations.stream().anyMatch(v -> v.getPropertyPath().toString().equals("password")));

            String over72Chars = "a".repeat(73);
            var overCharsReq = new CreateUserRequest("new@test.com", over72Chars, "New User", "EDITOR");
            assertFalse(validator.validate(overCharsReq).isEmpty());

            String exact72Bytes = "Aa1!" + "ñ".repeat(34); // 38 chars, 72 UTF-8 bytes
            var validReq = new CreateUserRequest("new@test.com", exact72Bytes, "New User", "EDITOR");
            assertTrue(validator.validate(validReq).isEmpty());
        }
    }

    @Test
    @DisplayName("UserService.create rejects >72 UTF-8 bytes as defense in depth")
    void create_exceeding72Utf8Bytes_throwsBusinessRule() {
        String over72Bytes = "Aa1!" + "ñ".repeat(35);
        var req = new CreateUserRequest("new@test.com", over72Bytes, "New User", "EDITOR");

        BusinessRuleException ex = assertThrows(BusinessRuleException.class, () -> userService.create(req));
        assertEquals("PASSWORD_TOO_LONG", ex.getErrorCode());
        verifyNoInteractions(userRepository, passwordEncoder);
    }
}
