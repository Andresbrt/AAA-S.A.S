package com.aaasas.inmobiliaria.user.application;

import com.aaasas.inmobiliaria.auth.infrastructure.RefreshTokenRepository;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.DuplicateResourceException;
import com.aaasas.inmobiliaria.shared.exception.ResourceNotFoundException;
import com.aaasas.inmobiliaria.user.api.CreateUserRequest;
import com.aaasas.inmobiliaria.user.api.UpdateUserRequest;
import com.aaasas.inmobiliaria.user.api.UserResponse;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RefreshTokenRepository refreshTokenRepository;

    @Transactional(readOnly = true)
    public List<UserResponse> findAll() {
        return userRepository.findAll().stream()
            .filter(u -> u.getDeletedAt() == null)
            .map(this::toResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public UserResponse findById(UUID id) {
        return userRepository.findById(id)
            .filter(u -> u.getDeletedAt() == null)
            .map(this::toResponse)
            .orElseThrow(() -> new ResourceNotFoundException("Usuario", "id", id));
    }

    @Transactional
    public UserResponse create(CreateUserRequest request) {
        if (request == null || request.password() == null
                || request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessRuleException(
                "La contraseña no puede superar los 72 bytes en UTF-8.",
                "PASSWORD_TOO_LONG"
            );
        }
        if (userRepository.existsByEmail(request.email())) {
            throw new DuplicateResourceException("Usuario", "email", request.email());
        }

        User user = User.builder()
            .email(request.email())
            .password(passwordEncoder.encode(request.password()))
            .name(request.name())
            .role(Role.valueOf(request.role()))
            .active(true)
            .build();

        return toResponse(userRepository.save(user));
    }

    @Transactional
    public UserResponse update(UUID id, UpdateUserRequest request) {
        User user = userRepository.findById(id)
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new ResourceNotFoundException("Usuario", "id", id));

        boolean revokeActiveTokens = false;

        if (request.email() != null && !request.email().equals(user.getEmail())) {
            if (userRepository.existsByEmail(request.email())) {
                throw new DuplicateResourceException("Usuario", "email", request.email());
            }
            user.setEmail(request.email());
            revokeActiveTokens = true;
        }
        if (request.name() != null) {
            user.setName(request.name());
        }
        if (request.role() != null) {
            Role newRole = Role.valueOf(request.role());
            if (!newRole.equals(user.getRole())) {
                user.setRole(newRole);
                revokeActiveTokens = true;
            }
        }
        if (request.active() != null) {
            boolean wasActive = user.isActive();
            user.setActive(request.active());
            if (wasActive && !request.active()) {
                revokeActiveTokens = true;
            }
        }

        if (revokeActiveTokens) {
            user.incrementTokenVersion();
            refreshTokenRepository.revokeAllByUserId(user.getId());
        }

        return toResponse(userRepository.save(user));
    }

    @Transactional
    public void delete(UUID id) {
        User user = userRepository.findById(id)
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new ResourceNotFoundException("Usuario", "id", id));
        user.setDeletedAt(LocalDateTime.now());
        user.setActive(false);
        user.incrementTokenVersion();
        userRepository.save(user);
        refreshTokenRepository.revokeAllByUserId(user.getId());
    }

    private UserResponse toResponse(User user) {
        return new UserResponse(user.getId(), user.getEmail(), user.getName(), user.getRole().name(), user.isActive());
    }
}
