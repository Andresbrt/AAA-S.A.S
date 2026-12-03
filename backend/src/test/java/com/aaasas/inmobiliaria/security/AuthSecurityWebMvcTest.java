package com.aaasas.inmobiliaria.security;

import com.aaasas.inmobiliaria.auth.api.AuthController;
import com.aaasas.inmobiliaria.auth.api.LoginRequest;
import com.aaasas.inmobiliaria.auth.api.TokenResponse;
import com.aaasas.inmobiliaria.auth.application.AuthService;
import com.aaasas.inmobiliaria.security.config.SecurityConfig;
import com.aaasas.inmobiliaria.security.filter.JwtAuthenticationFilter;
import com.aaasas.inmobiliaria.security.jwt.JwtProvider;
import com.aaasas.inmobiliaria.shared.config.CorsConfig;
import com.aaasas.inmobiliaria.shared.exception.GlobalExceptionHandler;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimitConfig;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimitInterceptor;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimiterService;
import com.aaasas.inmobiliaria.shared.security.ClientIpResolver;
import com.aaasas.inmobiliaria.user.api.UserController;
import com.aaasas.inmobiliaria.user.application.UserService;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {AuthController.class, UserController.class})
@ContextConfiguration(classes = {
    AuthController.class,
    UserController.class,
    SecurityConfig.class,
    CorsConfig.class,
    JwtAuthenticationFilter.class,
    JwtProvider.class,
    RateLimitConfig.class,
    RateLimitInterceptor.class,
    RateLimiterService.class,
    ClientIpResolver.class,
    GlobalExceptionHandler.class
})
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "app.rate-limit.login.capacity=2",
    "app.rate-limit.login.refill-tokens=2",
    "app.rate-limit.login.refill-duration-seconds=60",
    "app.rate-limit.refresh.capacity=5",
    "app.rate-limit.refresh.refill-tokens=5",
    "app.rate-limit.refresh.refill-duration-seconds=60",
    "app.cors.allowed-origins=https://aaa-s-a-s.onrender.com,http://localhost:3000"
})
class AuthSecurityWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtProvider jwtProvider;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private UserService userService;

    @MockitoBean
    private CustomUserDetailsService userDetailsService;

    private User buildUser(Role role, long tokenVersion) {
        return User.builder()
            .id(UUID.randomUUID())
            .email(role.name().toLowerCase() + "@test.com")
            .password("encoded")
            .name(role.name())
            .role(role)
            .active(true)
            .tokenVersion(tokenVersion)
            .build();
    }

    @Test
    @DisplayName("Anonymous POST /api/v1/auth/change-password returns 401 ProblemDetail (never 500 or 403)")
    void changePassword_anonymous_returns401ProblemDetail() throws Exception {
        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.1"); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"NewStrong#2026\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("Anonymous GET /api/v1/auth/me returns 401 ProblemDetail")
    void me_anonymous_returns401ProblemDetail() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                .with(req -> { req.setRemoteAddr("198.51.100.2"); return req; }))
            .andExpect(status().isUnauthorized())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("Stale JWT token_version is rejected with 401 ProblemDetail on protected routes")
    void staleTokenVersion_returns401ProblemDetail() throws Exception {
        User currentUser = buildUser(Role.ADMIN, 2L);
        when(userDetailsService.loadUserByUsername(currentUser.getEmail()))
            .thenReturn(new CustomUserDetails(currentUser));

        String staleToken = jwtProvider.generateAccessToken(
            currentUser.getId(), currentUser.getEmail(), "ADMIN", 1L
        );

        mockMvc.perform(get("/api/v1/auth/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + staleToken))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));

        mockMvc.perform(post("/api/v1/auth/change-password")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + staleToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"NewStrong#2026\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("EDITOR accessing SUPER_ADMIN endpoint /api/v1/admin/users receives 403 ProblemDetail ACCESS_DENIED")
    void editorOnAdminUsers_returns403ProblemDetail() throws Exception {
        User editor = buildUser(Role.EDITOR, 0L);
        when(userDetailsService.loadUserByUsername(editor.getEmail()))
            .thenReturn(new CustomUserDetails(editor));

        String editorToken = jwtProvider.generateAccessToken(
            editor.getId(), editor.getEmail(), "EDITOR", 0L
        );

        mockMvc.perform(get("/api/v1/admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + editorToken))
            .andExpect(status().isForbidden())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("ACCESS_DENIED"));
    }

    @Test
    @DisplayName("SUPER_ADMIN with matching token_version can access /api/v1/admin/users and /api/v1/auth/me")
    void superAdminWithValidToken_succeeds() throws Exception {
        User superAdmin = buildUser(Role.SUPER_ADMIN, 3L);
        when(userDetailsService.loadUserByUsername(superAdmin.getEmail()))
            .thenReturn(new CustomUserDetails(superAdmin));
        when(userService.findAll()).thenReturn(List.of());
        when(authService.getCurrentUser(any())).thenReturn(
            new TokenResponse.AuthUserDto(superAdmin.getId(), superAdmin.getEmail(), "SUPER_ADMIN", "SUPER_ADMIN", false)
        );

        String token = jwtProvider.generateAccessToken(
            superAdmin.getId(), superAdmin.getEmail(), "SUPER_ADMIN", 3L
        );

        mockMvc.perform(get("/api/v1/admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/auth/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(superAdmin.getEmail()));
    }

    @Test
    @DisplayName("Public auth endpoints (/login, /logout) are accessible without auth")
    void publicAuthEndpoints_accessible() throws Exception {
        when(authService.login(any(LoginRequest.class))).thenReturn(
            new TokenResponse("acc", "ref", 900L,
                new TokenResponse.AuthUserDto(UUID.randomUUID(), "a@b.com", "Test", "ADMIN", false))
        );

        mockMvc.perform(post("/api/v1/auth/login")
                .with(req -> { req.setRemoteAddr("198.51.100.3"); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"a@b.com\",\"password\":\"secret\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").value("acc"));

        mockMvc.perform(post("/api/v1/auth/logout")
                .with(req -> { req.setRemoteAddr("198.51.100.3"); return req; }))
            .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Rate limit exhaustion on /login emits 429 + Retry-After header + Spanish message without blocking /refresh")
    void rateLimitExhaustion_emits429WithRetryAfterAndIsolatesBuckets() throws Exception {
        when(authService.login(any(LoginRequest.class))).thenReturn(
            new TokenResponse("acc", "ref", 900L)
        );
        when(authService.refresh(any())).thenReturn(
            new TokenResponse("acc2", "ref2", 900L)
        );

        String attackerIp = "198.51.100.99";

        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .with(req -> { req.setRemoteAddr(attackerIp); return req; })
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"a@b.com\",\"password\":\"secret\"}"))
                .andExpect(status().isOk());
        }

        // 3rd login attempt exceeds capacity=2
        mockMvc.perform(post("/api/v1/auth/login")
                .with(req -> { req.setRemoteAddr(attackerIp); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"a@b.com\",\"password\":\"secret\"}"))
            .andExpect(status().isTooManyRequests())
            .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
            .andExpect(jsonPath("$.title").value("RATE_LIMIT_EXCEEDED"))
            .andExpect(jsonPath("$.retryAfterSeconds").isNumber())
            .andExpect(jsonPath("$.detail").value(containsString("segundos")));

        // /refresh from same IP uses its own bucket and still succeeds
        mockMvc.perform(post("/api/v1/auth/refresh")
                .with(req -> { req.setRemoteAddr(attackerIp); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"valid-refresh\"}"))
            .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Authenticated /change-password enforces strong password policy (400) and allows strong password (204)")
    void changePassword_authenticated_validatesPolicy() throws Exception {
        User admin = buildUser(Role.ADMIN, 0L);
        when(userDetailsService.loadUserByUsername(admin.getEmail()))
            .thenReturn(new CustomUserDetails(admin));
        String token = jwtProvider.generateAccessToken(admin.getId(), admin.getEmail(), "ADMIN", 0L);

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.77"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"weak\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("VALIDATION_ERROR"));

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.77"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"Str0ng!NewPass#2026\"}"))
            .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Authenticated /change-password rejects >72 UTF-8 bytes and NBSP (400) while allowing <=72 UTF-8 bytes (204)")
    void changePassword_utf8ByteLimitAndUnicodeWhitespace() throws Exception {
        User admin = buildUser(Role.ADMIN, 0L);
        when(userDetailsService.loadUserByUsername(admin.getEmail()))
            .thenReturn(new CustomUserDetails(admin));
        String token = jwtProvider.generateAccessToken(admin.getId(), admin.getEmail(), "ADMIN", 0L);

        String tooManyUtf8Bytes140 = "Aa1!" + "ñ".repeat(68); // 72 chars, 140 UTF-8 bytes
        String tooManyUtf8Bytes74 = "Aa1!" + "ñ".repeat(35);  // 39 chars, 74 UTF-8 bytes
        String exactUtf8Bytes72 = "Aa1!" + "ñ".repeat(34);    // 38 chars, 72 UTF-8 bytes
        String withNbsp = "Aa1!" + "\u00A0".repeat(7);

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.78"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"" + tooManyUtf8Bytes140 + "\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("VALIDATION_ERROR"))
            .andExpect(jsonPath("$.invalid_params.newPassword").exists());

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.78"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"" + tooManyUtf8Bytes74 + "\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("VALIDATION_ERROR"))
            .andExpect(jsonPath("$.invalid_params.newPassword").exists());

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.78"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"" + withNbsp + "\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("VALIDATION_ERROR"))
            .andExpect(jsonPath("$.invalid_params.newPassword").exists());

        mockMvc.perform(post("/api/v1/auth/change-password")
                .with(req -> { req.setRemoteAddr("198.51.100.78"); return req; })
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"OldPass123!\",\"newPassword\":\"" + exactUtf8Bytes72 + "\"}"))
            .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Unknown or trailing-slash public route returns 404 NOT_FOUND ProblemDetail (never 500)")
    void unknownPublicTrailingSlashRoute_returns404ProblemDetail() throws Exception {
        mockMvc.perform(post("/api/v1/public/leads/")
                .with(req -> { req.setRemoteAddr("198.51.100.79"); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("NOT_FOUND"))
            .andExpect(jsonPath("$.detail").value("Recurso o ruta no encontrada."));

        mockMvc.perform(get("/api/v1/public/nonexistent/")
                .with(req -> { req.setRemoteAddr("198.51.100.79"); return req; }))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("NOT_FOUND"));
    }

    @Test
    @DisplayName("CORS preflight allows configured origin and exposes Retry-After")
    void corsPreflight_exposesRetryAfter() throws Exception {
        mockMvc.perform(options("/api/v1/auth/login")
                .header(HttpHeaders.ORIGIN, "https://aaa-s-a-s.onrender.com")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "https://aaa-s-a-s.onrender.com"))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, containsString("Retry-After")));
    }
}
