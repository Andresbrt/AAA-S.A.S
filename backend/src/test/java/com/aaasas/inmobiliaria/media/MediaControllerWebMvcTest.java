package com.aaasas.inmobiliaria.media;

import com.aaasas.inmobiliaria.media.api.CompleteDirectUploadRequest;
import com.aaasas.inmobiliaria.media.api.MediaController;
import com.aaasas.inmobiliaria.media.api.MediaFileResponse;
import com.aaasas.inmobiliaria.media.api.PresignedUploadRequest;
import com.aaasas.inmobiliaria.media.api.PresignedUploadResponse;
import com.aaasas.inmobiliaria.media.application.MediaService;
import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.security.CustomUserDetailsService;
import com.aaasas.inmobiliaria.security.config.SecurityConfig;
import com.aaasas.inmobiliaria.security.filter.JwtAuthenticationFilter;
import com.aaasas.inmobiliaria.security.jwt.JwtProvider;
import com.aaasas.inmobiliaria.shared.config.CorsConfig;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.GlobalExceptionHandler;
import com.aaasas.inmobiliaria.shared.exception.ResourceNotFoundException;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimitConfig;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimitInterceptor;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimiterService;
import com.aaasas.inmobiliaria.shared.security.ClientIpResolver;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = MediaController.class)
@ContextConfiguration(classes = {
    MediaController.class,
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
class MediaControllerWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtProvider jwtProvider;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private MediaService mediaService;

    @MockitoBean
    private CustomUserDetailsService userDetailsService;

    private String bearerFor(Role role, UUID userId) {
        User user = User.builder()
            .id(userId)
            .email(role.name().toLowerCase() + "@test.com")
            .password("encoded")
            .name(role.name())
            .role(role)
            .active(true)
            .tokenVersion(0L)
            .build();
        when(userDetailsService.loadUserByUsername(user.getEmail()))
            .thenReturn(new CustomUserDetails(user));
        return "Bearer " + jwtProvider.generateAccessToken(user.getId(), user.getEmail(), role.name(), 0L);
    }

    @Test
    @DisplayName("Anonymous requests to media endpoints return 401 UNAUTHORIZED ProblemDetail")
    void anonymousRequests_return401() throws Exception {
        mockMvc.perform(post("/api/v1/admin/media/presign")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));

        mockMvc.perform(post("/api/v1/admin/media/complete-direct-upload")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));

        mockMvc.perform(delete("/api/v1/admin/media/{id}", UUID.randomUUID()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/presign binds CustomUserDetails and returns 200")
    void presign_bindsUserAndReturns200() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        UUID uploadId = UUID.randomUUID();
        String auth = bearerFor(Role.EDITOR, userId);

        PresignedUploadRequest req = new PresignedUploadRequest(
            "render.webp", "image/webp", "MAIN_IMAGE", "PROJECT", entityId, 2048L
        );
        when(mediaService.createPresignedUpload(argThat(u -> u != null && u.getId().equals(userId)), eq(req)))
            .thenReturn(new PresignedUploadResponse(
                uploadId, "pending/" + uploadId + "/render.webp",
                "https://storage.example.test/put", "", "PUT", Map.of("Content-Type", "image/webp")
            ));

        mockMvc.perform(post("/api/v1/admin/media/presign")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.uploadId").value(uploadId.toString()))
            .andExpect(jsonPath("$.fileKey").value("pending/" + uploadId + "/render.webp"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/presign returns 404 when entityId does not exist")
    void presign_missingEntity_returns404() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        PresignedUploadRequest req = new PresignedUploadRequest(
            "render.webp", "image/webp", "MAIN_IMAGE", "PROJECT", entityId, 2048L
        );
        when(mediaService.createPresignedUpload(any(), eq(req)))
            .thenThrow(new ResourceNotFoundException("Proyecto", "id", entityId));

        mockMvc.perform(post("/api/v1/admin/media/presign")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/presign rejects SVG/invalid MIME on direct path with 422 ProblemDetail")
    void presign_invalidMimeOrSvg_returns422() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        PresignedUploadRequest svgReq = new PresignedUploadRequest(
            "logo.svg", "image/svg+xml", "LOGO", "COMPANY", entityId, 512L
        );
        when(mediaService.createPresignedUpload(any(), eq(svgReq)))
            .thenThrow(new BusinessRuleException("SVG y PDF requieren validación mediante subida multipart."));

        mockMvc.perform(post("/api/v1/admin/media/presign")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(svgReq)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.title").value("BUSINESS_RULE_VIOLATION"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/complete-direct-upload returns 201 on valid confirmation")
    void completeDirectUpload_success_returns201() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        CompleteDirectUploadRequest req = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/img.webp", "https://ignored.test",
            "img.webp", "image/webp", 1024L, "MAIN_IMAGE", "PROJECT", entityId, "Alt", 0
        );
        when(mediaService.completeDirectUpload(argThat(u -> u != null && u.getId().equals(userId)), eq(req)))
            .thenReturn(new MediaFileResponse(
                mediaId, "https://storage.test/project/img.webp", "img.webp", "image/webp",
                1024L, "MAIN_IMAGE", 0, "Alt", "PROJECT", entityId
            ));

        mockMvc.perform(post("/api/v1/admin/media/complete-direct-upload")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(mediaId.toString()))
            .andExpect(jsonPath("$.url").value("https://storage.test/project/img.webp"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/complete-direct-upload returns 403 ACCESS_DENIED on ownership mismatch")
    void completeDirectUpload_ownershipMismatch_returns403() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        CompleteDirectUploadRequest req = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/img.webp", "",
            "img.webp", "image/webp", 1024L, "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );
        when(mediaService.completeDirectUpload(any(), eq(req)))
            .thenThrow(new AccessDeniedException("No tiene permiso para confirmar esta autorización de subida."));

        mockMvc.perform(post("/api/v1/admin/media/complete-direct-upload")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isForbidden())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("ACCESS_DENIED"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media/complete-direct-upload maps missing staging object to 422 UPLOAD_OBJECT_NOT_FOUND (never 500)")
    void completeDirectUpload_missingStagingObject_returns422Not500() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        CompleteDirectUploadRequest req = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/missing.webp", "",
            "missing.webp", "image/webp", 1024L, "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );
        when(mediaService.completeDirectUpload(any(), eq(req)))
            .thenThrow(new BusinessRuleException("El archivo temporal no existe en el almacenamiento.", "UPLOAD_OBJECT_NOT_FOUND"));

        mockMvc.perform(post("/api/v1/admin/media/complete-direct-upload")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.title").value("UPLOAD_OBJECT_NOT_FOUND"));
    }

    @Test
    @DisplayName("POST /api/v1/admin/media multipart upload returns 201 and validates Bean Validation errors")
    void multipartUpload_andValidation() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        String auth = bearerFor(Role.ADMIN, userId);

        MockMultipartFile file = new MockMultipartFile(
            "file", "logo.png", "image/png",
            new byte[]{(byte) 137, 80, 78, 71, 13, 10, 26, 10, 0}
        );
        when(mediaService.upload(any(), eq("LOGO"), eq("COMPANY"), eq(entityId), eq("Logo"), eq(0)))
            .thenReturn(new MediaFileResponse(
                mediaId, "https://storage.test/logo.png", "logo.png", "image/png",
                9L, "LOGO", 0, "Logo", "COMPANY", entityId
            ));

        mockMvc.perform(multipart("/api/v1/admin/media")
                .file(file)
                .param("mediaType", "LOGO")
                .param("entityType", "COMPANY")
                .param("entityId", entityId.toString())
                .param("altText", "Logo")
                .param("displayOrder", "0")
                .header(HttpHeaders.AUTHORIZATION, auth))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(mediaId.toString()));

        mockMvc.perform(post("/api/v1/admin/media/presign")
                .header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fileName\":\"\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("VALIDATION_ERROR"));
    }

    @Test
    @DisplayName("DELETE /api/v1/admin/media/{id} returns 204 when found and 404 when missing")
    void delete_returns204Or404() throws Exception {
        UUID userId = UUID.randomUUID();
        String auth = bearerFor(Role.SUPER_ADMIN, userId);

        UUID existingId = UUID.randomUUID();
        mockMvc.perform(delete("/api/v1/admin/media/{id}", existingId)
                .header(HttpHeaders.AUTHORIZATION, auth))
            .andExpect(status().isNoContent());
        verify(mediaService).delete(existingId);

        UUID missingId = UUID.randomUUID();
        doThrow(new ResourceNotFoundException("MediaFile", "id", missingId)).when(mediaService).delete(missingId);
        mockMvc.perform(delete("/api/v1/admin/media/{id}", missingId)
                .header(HttpHeaders.AUTHORIZATION, auth))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.title").value("RESOURCE_NOT_FOUND"));
    }
}
