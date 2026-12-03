package com.aaasas.inmobiliaria.auth.api;

import com.aaasas.inmobiliaria.auth.application.AuthService;
import com.aaasas.inmobiliaria.security.CustomUserDetails;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Tag(name = "Autenticación", description = "Login, refresh, logout, perfil actual y cambio de contraseña")
public class AuthController {

    private final AuthService authService;

    @PostMapping("/login")
    @Operation(summary = "Iniciar sesión", description = "Retorna tokens, o mfaRequired + mfaToken si el usuario tiene MFA")
    public ResponseEntity<TokenResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/mfa/verify")
    @Operation(summary = "Verificar código MFA", description = "Paso 2 del login: canjea mfaToken + código TOTP por tokens de acceso")
    public ResponseEntity<TokenResponse> verifyMfa(@Valid @RequestBody MfaVerifyRequest request) {
        return ResponseEntity.ok(authService.verifyMfa(request));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Renovar token", description = "Genera un nuevo par de tokens usando el refresh token")
    public ResponseEntity<TokenResponse> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        return ResponseEntity.ok(authService.refresh(request.refreshToken()));
    }

    @PostMapping("/logout")
    @Operation(summary = "Cerrar sesión", description = "Revoca tokens de refresco e invalida access tokens activos del usuario")
    public ResponseEntity<Void> logout(
            @AuthenticationPrincipal CustomUserDetails currentUser,
            @RequestBody(required = false) LogoutRequest request) {
        String refreshToken = request != null ? request.refreshToken() : null;
        authService.logout(currentUser, refreshToken);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    @Operation(summary = "Usuario actual", description = "Requiere autenticación. Retorna el perfil del usuario autenticado.")
    public ResponseEntity<TokenResponse.AuthUserDto> me(@AuthenticationPrincipal CustomUserDetails currentUser) {
        return ResponseEntity.ok(authService.getCurrentUser(currentUser));
    }

    @PostMapping("/change-password")
    @Operation(summary = "Cambiar contraseña", description = "Requiere autenticación. Revoca todos los tokens activos.")
    public ResponseEntity<Void> changePassword(
            @AuthenticationPrincipal CustomUserDetails currentUser,
            @Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(currentUser, request);
        return ResponseEntity.noContent().build();
    }
}
