package com.aaasas.inmobiliaria.media;

import com.aaasas.inmobiliaria.company.domain.CompanyInfo;
import com.aaasas.inmobiliaria.company.domain.TeamMember;
import com.aaasas.inmobiliaria.company.infrastructure.CompanyInfoRepository;
import com.aaasas.inmobiliaria.company.infrastructure.TeamMemberRepository;
import com.aaasas.inmobiliaria.media.api.CompleteDirectUploadRequest;
import com.aaasas.inmobiliaria.media.api.MediaFileResponse;
import com.aaasas.inmobiliaria.media.api.PresignedUploadRequest;
import com.aaasas.inmobiliaria.media.api.PresignedUploadResponse;
import com.aaasas.inmobiliaria.media.application.MediaService;
import com.aaasas.inmobiliaria.media.domain.*;
import com.aaasas.inmobiliaria.media.infrastructure.MediaFileRepository;
import com.aaasas.inmobiliaria.media.infrastructure.UploadIntentRepository;
import com.aaasas.inmobiliaria.project.api.ProjectDetailResponse;
import com.aaasas.inmobiliaria.project.application.PdfGenerationService;
import com.aaasas.inmobiliaria.project.domain.Project;
import com.aaasas.inmobiliaria.project.infrastructure.ProjectRepository;
import com.aaasas.inmobiliaria.property.domain.Property;
import com.aaasas.inmobiliaria.property.infrastructure.PropertyRepository;
import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.ResourceNotFoundException;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MediaServiceTest {

    @Mock private FileStoragePort fileStoragePort;
    @Mock private MediaFileRepository mediaFileRepository;
    @Mock private CacheManager cacheManager;
    @Mock private Cache cache;
    @Mock private UploadIntentRepository intents;
    @Mock private ProjectRepository projectRepository;
    @Mock private PropertyRepository propertyRepository;
    @Mock private TeamMemberRepository teamMemberRepository;
    @Mock private CompanyInfoRepository companyInfoRepository;

    private TrackingTransactionManager txManager;
    private MediaService mediaService;
    private CustomUserDetails currentUser;

    @BeforeEach
    void setUp() {
        txManager = new TrackingTransactionManager();
        mediaService = new MediaService(
            fileStoragePort, mediaFileRepository, cacheManager,
            projectRepository, propertyRepository, teamMemberRepository, companyInfoRepository
        );
        mediaService.configurePersistence(intents, txManager);
        currentUser = buildPrincipal(UUID.randomUUID(), Role.ADMIN);
    }

    private static CustomUserDetails buildPrincipal(UUID userId, Role role) {
        return new CustomUserDetails(User.builder()
            .id(userId)
            .email(userId + "@test.com")
            .password("encoded")
            .name("Admin")
            .role(role)
            .active(true)
            .tokenVersion(0L)
            .build());
    }

    private void stubProjectExists(UUID projectId) {
        when(projectRepository.findByIdAndDeletedAtIsNull(projectId))
            .thenReturn(Optional.of(Project.builder().id(projectId).name("Test").slug("test").build()));
    }

    @Test
    @DisplayName("createPresignedUpload genera URL firmada y vincula userId al UploadIntent")
    void shouldCreatePresignedUploadSuccessfully() {
        ReflectionTestUtils.setField(mediaService, "directUploadEnabled", true);
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);

        PresignedUploadRequest request = new PresignedUploadRequest(
            "render-vista-mar.webp",
            "Image/WebP; charset=utf-8",
            "MAIN_IMAGE",
            "PROJECT",
            entityId,
            2 * 1024 * 1024L
        );

        PresignedUploadResponse expectedResponse = new PresignedUploadResponse(
            "pending/id/render-vista-mar.webp",
            "https://storage.supabase.co/upload?token=xyz",
            "",
            "PUT",
            Map.of("Content-Type", "image/webp")
        );

        when(fileStoragePort.createPresignedUploadUrl(anyString(), eq("image/webp"), eq(15)))
            .thenReturn(expectedResponse);

        PresignedUploadResponse response = mediaService.createPresignedUpload(currentUser, request);

        assertThat(response).isNotNull();
        assertThat(response.uploadId()).isNotNull();
        assertThat(response.uploadUrl()).isEqualTo(expectedResponse.uploadUrl());
        assertThat(response.httpMethod()).isEqualTo("PUT");

        ArgumentCaptor<UploadIntent> intentCaptor = ArgumentCaptor.forClass(UploadIntent.class);
        verify(intents).save(intentCaptor.capture());
        UploadIntent savedIntent = intentCaptor.getValue();
        assertThat(savedIntent.getUserId()).isEqualTo(currentUser.getId());
        assertThat(savedIntent.getStatus()).isEqualTo(UploadIntent.Status.PENDING);
        assertThat(savedIntent.getContentType()).isEqualTo("image/webp");
    }

    @Test
    @DisplayName("createPresignedUpload rechaza entidad inexistente con ResourceNotFoundException (404)")
    void createPresignedUpload_rejectsMissingEntities() {
        ReflectionTestUtils.setField(mediaService, "directUploadEnabled", true);
        UUID missingProjectId = UUID.randomUUID();
        when(projectRepository.findByIdAndDeletedAtIsNull(missingProjectId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, new PresignedUploadRequest(
            "img.webp", "image/webp", "MAIN_IMAGE", "PROJECT", missingProjectId, 1024L
        ))).isInstanceOf(ResourceNotFoundException.class);

        UUID missingPropertyId = UUID.randomUUID();
        when(propertyRepository.findByIdAndDeletedAtIsNull(missingPropertyId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, new PresignedUploadRequest(
            "img.webp", "image/webp", "MAIN_IMAGE", "PROPERTY", missingPropertyId, 1024L
        ))).isInstanceOf(ResourceNotFoundException.class);

        UUID deletedMemberId = UUID.randomUUID();
        when(teamMemberRepository.findById(deletedMemberId)).thenReturn(Optional.of(
            TeamMember.builder().id(deletedMemberId).fullName("X").position("Y").deletedAt(LocalDateTime.now()).build()
        ));
        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, new PresignedUploadRequest(
            "img.webp", "image/webp", "IMAGE", "TEAM_MEMBER", deletedMemberId, 1024L
        ))).isInstanceOf(ResourceNotFoundException.class);

        UUID missingCompanyId = UUID.randomUUID();
        when(companyInfoRepository.existsById(missingCompanyId)).thenReturn(false);
        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, new PresignedUploadRequest(
            "logo.png", "image/png", "LOGO", "COMPANY", missingCompanyId, 1024L
        ))).isInstanceOf(ResourceNotFoundException.class);

        verifyNoInteractions(fileStoragePort, intents);
    }

    @Test
    @DisplayName("createPresignedUpload rechaza formatos ejecutables o HTML para prevenir Stored XSS")
    void shouldRejectUnsupportedMimeTypeToPreventXss() {
        PresignedUploadRequest request = new PresignedUploadRequest(
            "malicious.html",
            "text/html",
            "GALLERY_IMAGE",
            "PROJECT",
            UUID.randomUUID(),
            1024L
        );

        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("Tipo de archivo no permitido");

        verifyNoInteractions(fileStoragePort);
    }

    @Test
    @DisplayName("createPresignedUpload rechaza imágenes que superen 10 MB")
    void shouldRejectImagesExceedingLimit() {
        PresignedUploadRequest request = new PresignedUploadRequest(
            "huge-image.jpg",
            "image/jpeg",
            "BANNER_IMAGE",
            "PROJECT",
            UUID.randomUUID(),
            15 * 1024 * 1024L
        );

        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("El archivo excede el tamaño máximo de 10 MB");

        verifyNoInteractions(fileStoragePort);
    }

    @Test
    @DisplayName("completeDirectUpload ejecuta I/O de Storage fuera de transacciones DB, valida userId y reemplaza slot único")
    void shouldCompleteDirectUploadWithoutHoldingTxAcrossStorageIo() {
        UUID entityId = UUID.randomUUID();
        UUID oldId = UUID.randomUUID();
        stubProjectExists(entityId);

        MediaFile oldFile = MediaFile.builder()
            .id(oldId)
            .fileKey("project/" + entityId + "/old.webp")
            .url("https://supabase.co/old.webp")
            .originalName("old.webp")
            .contentType("image/webp")
            .fileSize(1000L)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .build();

        when(mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.PROJECT, entityId))
            .thenReturn(List.of(oldFile));

        when(mediaFileRepository.save(any(MediaFile.class))).thenAnswer(invocation -> {
            MediaFile m = invocation.getArgument(0);
            return MediaFile.builder()
                .id(UUID.randomUUID())
                .fileKey(m.getFileKey())
                .url(m.getUrl())
                .originalName(m.getOriginalName())
                .contentType(m.getContentType())
                .fileSize(m.getFileSize())
                .mediaType(m.getMediaType())
                .displayOrder(m.getDisplayOrder())
                .altText(m.getAltText())
                .entityType(m.getEntityType())
                .entityId(m.getEntityId())
                .build();
        });

        when(cacheManager.getCache(anyString())).thenReturn(cache);

        UUID uploadId = UUID.randomUUID();
        byte[] webp = "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII);
        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/new.webp")
            .originalName("new.webp")
            .contentType("image/webp")
            .fileSize(webp.length)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));

        List<Boolean> txActiveDuringStorageIo = new ArrayList<>();
        when(fileStoragePort.read(anyString(), anyLong())).thenAnswer(inv -> {
            txActiveDuringStorageIo.add(TransactionSynchronizationManager.isActualTransactionActive());
            return webp;
        });
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("image/webp"))).thenAnswer(inv -> {
            txActiveDuringStorageIo.add(TransactionSynchronizationManager.isActualTransactionActive());
            return "https://supabase.co/verified.webp";
        });

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId,
            "pending/" + uploadId + "/new.webp",
            "https://evil.test/fake.webp",
            "new.webp",
            "IMAGE/WEBP; charset=utf-8",
            (long) webp.length,
            "MAIN_IMAGE",
            "PROJECT",
            entityId,
            "Fachada principal",
            0
        );

        MediaFileResponse response = mediaService.completeDirectUpload(currentUser, request);

        assertThat(response).isNotNull();
        assertThat(response.url()).isEqualTo("https://supabase.co/verified.webp");
        assertThat(response.mediaType()).isEqualTo("MAIN_IMAGE");
        assertThat(intent.getStatus()).isEqualTo(UploadIntent.Status.COMPLETED);

        // Storage read & upload MUST execute outside any active DB transaction
        assertThat(txActiveDuringStorageIo).containsExactly(false, false);
        assertThat(txManager.commitCount).isEqualTo(2);

        InOrder order = inOrder(intents, fileStoragePort, mediaFileRepository);
        order.verify(intents).findForCompletion(uploadId);
        order.verify(intents).save(intent);
        order.verify(fileStoragePort).read("pending/" + uploadId + "/new.webp", webp.length);
        order.verify(fileStoragePort).upload(argThat(k -> k.startsWith("project/" + entityId + "/")), any(), eq((long) webp.length), eq("image/webp"));
        order.verify(mediaFileRepository).save(any(MediaFile.class));

        verify(fileStoragePort).delete("project/" + entityId + "/old.webp");
        verify(fileStoragePort).delete("pending/" + uploadId + "/new.webp");
        verify(mediaFileRepository).delete(oldFile);
        verify(cacheManager, atLeastOnce()).getCache(anyString());
    }

    @Test
    @DisplayName("completeDirectUpload rechaza confirmación por un usuario distinto con AccessDeniedException")
    void completeDirectUpload_rejectsDifferentUserOwnership() {
        UUID uploadId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        CustomUserDetails otherUser = buildPrincipal(UUID.randomUUID(), Role.ADMIN);

        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(ownerId)
            .fileKey("pending/" + uploadId + "/file.png")
            .originalName("file.png")
            .contentType("image/png")
            .fileSize(10L)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/file.png", "", "file.png", "image/png", 10L,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(otherUser, request))
            .isInstanceOf(AccessDeniedException.class);

        verifyNoInteractions(fileStoragePort, mediaFileRepository);
        assertThat(intent.getStatus()).isEqualTo(UploadIntent.Status.PENDING);
    }

    @Test
    @DisplayName("completeDirectUpload rechaza intent en estado PROCESSING o COMPLETED")
    void completeDirectUpload_rejectsNonPendingStatus() {
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();

        UploadIntent processingIntent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/file.png")
            .originalName("file.png")
            .contentType("image/png")
            .fileSize(10L)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PROCESSING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(processingIntent));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/file.png", "", "file.png", "image/png", 10L,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("utilizado");

        verifyNoInteractions(fileStoragePort, mediaFileRepository);
    }

    @Test
    @DisplayName("completeDirectUpload revierte estado a PENDING si el objeto staging no existe (404 UPLOAD_OBJECT_NOT_FOUND)")
    void completeDirectUpload_missingStagingObjectResetsToPendingAndPropagates4xx() {
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);

        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/missing.webp")
            .originalName("missing.webp")
            .contentType("image/webp")
            .fileSize(12L)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));
        when(fileStoragePort.read("pending/" + uploadId + "/missing.webp", 12L))
            .thenThrow(new BusinessRuleException("El archivo temporal no existe en el almacenamiento.", "UPLOAD_OBJECT_NOT_FOUND"));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/missing.webp", "", "missing.webp", "image/webp", 12L,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> assertThat(((BusinessRuleException) ex).getErrorCode()).isEqualTo("UPLOAD_OBJECT_NOT_FOUND"));

        assertThat(intent.getStatus()).isEqualTo(UploadIntent.Status.PENDING);
        verify(fileStoragePort, never()).upload(anyString(), any(), anyLong(), anyString());
        verifyNoInteractions(mediaFileRepository);
    }

    @Test
    @DisplayName("completeDirectUpload limpia staging e intent y propaga 422 cuando Storage reporta UPLOAD_SIZE_EXCEEDED")
    void completeDirectUpload_oversizedStagingObjectCleansStagingAndIntentAndPropagates422() {
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);

        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/oversized.webp")
            .originalName("oversized.webp")
            .contentType("image/webp")
            .fileSize(12L)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));
        when(fileStoragePort.read("pending/" + uploadId + "/oversized.webp", 12L))
            .thenThrow(new BusinessRuleException("El archivo almacenado supera el tamaño autorizado.", "UPLOAD_SIZE_EXCEEDED"));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/oversized.webp", "", "oversized.webp", "image/webp", 12L,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> {
                BusinessRuleException bre = (BusinessRuleException) ex;
                assertThat(bre.getErrorCode()).isEqualTo("UPLOAD_SIZE_EXCEEDED");
                assertThat(bre.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
            });

        verify(fileStoragePort).delete("pending/" + uploadId + "/oversized.webp");
        verify(intents).delete(intent);
        verify(intents, times(1)).save(intent);
        verify(fileStoragePort, never()).upload(anyString(), any(), anyLong(), anyString());
        verifyNoInteractions(mediaFileRepository);
    }

    @Test
    @DisplayName("configurePersistence configura TransactionTemplate con PROPAGATION_REQUIRES_NEW cuando hay manager")
    void configurePersistence_usesRequiresNewPropagation() {
        TransactionTemplate configured = (TransactionTemplate) ReflectionTestUtils.getField(mediaService, "transactions");
        assertThat(configured).isNotNull();
        assertThat(configured.getPropagationBehavior()).isEqualTo(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);
        byte[] webp = "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII);
        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/tx.webp")
            .originalName("tx.webp")
            .contentType("image/webp")
            .fileSize(webp.length)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));
        when(fileStoragePort.read("pending/" + uploadId + "/tx.webp", webp.length)).thenReturn(webp);
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("image/webp")))
            .thenThrow(new IllegalStateException("storage upload failed"));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/tx.webp", "", "tx.webp", "image/webp", (long) webp.length,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(IllegalStateException.class);

        assertThat(txManager.propagationBehaviors)
            .containsExactly(TransactionDefinition.PROPAGATION_REQUIRES_NEW, TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        mediaService.configurePersistence(intents, null);
        assertThat(ReflectionTestUtils.getField(mediaService, "transactions")).isNull();
    }

    @Test
    @DisplayName("completeDirectUpload limpia staging e intent si falla validación de contenido sin tocar final")
    void completeDirectUpload_forgedContentCleansStagingAndIntent() {
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);

        byte[] fakePng = "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8);
        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/evil.png")
            .originalName("evil.png")
            .contentType("image/png")
            .fileSize(fakePng.length)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));
        when(fileStoragePort.read("pending/" + uploadId + "/evil.png", fakePng.length)).thenReturn(fakePng);

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/evil.png", "", "evil.png", "image/png", (long) fakePng.length,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(BusinessRuleException.class);

        verify(fileStoragePort).delete("pending/" + uploadId + "/evil.png");
        verify(intents).delete(intent);
        verify(fileStoragePort, never()).upload(anyString(), any(), anyLong(), anyString());
        verifyNoInteractions(mediaFileRepository);
    }

    @Test
    @DisplayName("completeDirectUpload elimina objeto final subido si TX2 falla y preserva archivo anterior")
    void completeDirectUpload_tx2FailureDeletesNewFinalObjectAndPreservesOld() {
        UUID uploadId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);

        byte[] webp = "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII);
        UploadIntent intent = UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey("pending/" + uploadId + "/new.webp")
            .originalName("new.webp")
            .contentType("image/webp")
            .fileSize(webp.length)
            .mediaType(MediaType.MAIN_IMAGE)
            .entityType(EntityType.PROJECT)
            .entityId(entityId)
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
        when(intents.findForCompletion(uploadId)).thenReturn(Optional.of(intent));
        when(fileStoragePort.read("pending/" + uploadId + "/new.webp", webp.length)).thenReturn(webp);
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("image/webp"))).thenReturn("https://supabase.co/new.webp");

        MediaFile oldFile = MediaFile.builder().fileKey("project/" + entityId + "/old.webp").mediaType(MediaType.MAIN_IMAGE).build();
        when(mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.PROJECT, entityId))
            .thenReturn(List.of(oldFile));
        when(mediaFileRepository.save(any())).thenThrow(new IllegalStateException("database unavailable"));

        CompleteDirectUploadRequest request = new CompleteDirectUploadRequest(
            uploadId, "pending/" + uploadId + "/new.webp", "", "new.webp", "image/webp", (long) webp.length,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0
        );

        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request))
            .isInstanceOf(IllegalStateException.class);

        verify(fileStoragePort, never()).delete("project/" + entityId + "/old.webp");
        verify(fileStoragePort, never()).delete("pending/" + uploadId + "/new.webp");
        verify(fileStoragePort).delete(argThat(key -> key.startsWith("project/" + entityId + "/") && !key.endsWith("old.webp")));
        assertThat(intent.getStatus()).isEqualTo(UploadIntent.Status.PENDING);
    }

    @Test
    @DisplayName("delete elimina archivo de la base de datos y de almacenamiento")
    void shouldDeleteMediaFile() {
        UUID id = UUID.randomUUID();
        MediaFile file = MediaFile.builder()
            .id(id)
            .fileKey("project/123/img.webp")
            .url("https://supabase.co/img.webp")
            .entityType(EntityType.PROJECT)
            .entityId(UUID.randomUUID())
            .build();

        when(mediaFileRepository.findById(id)).thenReturn(Optional.of(file));
        when(cacheManager.getCache(anyString())).thenReturn(cache);

        mediaService.delete(id);

        verify(fileStoragePort).delete("project/123/img.webp");
        verify(mediaFileRepository).delete(file);
    }

    @Test
    @DisplayName("upload de BROCHURE PDF comprime el documento antes de subirlo a Supabase")
    void shouldCompressBrochurePdfBeforeUploadingToSupabase() throws java.io.IOException {
        PdfGenerationService realPdfService = new PdfGenerationService();
        MediaService serviceWithPdf = new MediaService(
            fileStoragePort, mediaFileRepository, cacheManager,
            projectRepository, propertyRepository, teamMemberRepository, companyInfoRepository,
            realPdfService
        );

        ProjectDetailResponse sampleProject = new ProjectDetailResponse(
            UUID.randomUUID(), "Corales del Viento", "corales-del-viento",
            "Resumen", "Descripción extensa ".repeat(80), "EN_PLANOS",
            null, null, null, "San Bernardo del Viento", null, null, null,
            true, true, null, null, "San Bernardo", "Córdoba",
            null, null, null, null, List.of(), List.of(), List.of()
        );
        byte[] rawPdf = realPdfService.generateProjectBrochure(sampleProject);

        MockMultipartFile multipartFile = spy(new MockMultipartFile(
            "file", "brochure-corales.pdf", "application/pdf", rawPdf
        ));

        UUID projectId = UUID.randomUUID();
        stubProjectExists(projectId);
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("application/pdf")))
            .thenReturn("https://supabase.co/storage/v1/object/public/media/project/brochure-corales.pdf");
        when(mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.PROJECT, projectId))
            .thenReturn(List.of());
        when(mediaFileRepository.save(any(MediaFile.class))).thenAnswer(inv -> inv.getArgument(0));
        when(cacheManager.getCache(anyString())).thenReturn(cache);

        MediaFileResponse response = serviceWithPdf.upload(
            multipartFile, "BROCHURE", "PROJECT", projectId, "Brochure Oficial", 0
        );

        assertThat(response).isNotNull();
        assertThat(response.mediaType()).isEqualTo("BROCHURE");
        assertThat(response.fileSize()).isLessThanOrEqualTo(rawPdf.length);
        verify(fileStoragePort).upload(anyString(), any(), eq(response.fileSize()), eq("application/pdf"));
        verify(multipartFile, times(1)).getBytes();
    }

    @Test
    @DisplayName("upload multipart rechaza entidad inexistente antes de tocar Storage y normaliza MIME en SVG")
    void upload_validatesEntityExistenceAndNormalizesMime() {
        UUID missingProperty = UUID.randomUUID();
        when(propertyRepository.findByIdAndDeletedAtIsNull(missingProperty)).thenReturn(Optional.empty());
        MockMultipartFile pngFile = new MockMultipartFile(
            "file", "photo.png", "image/png",
            new byte[]{(byte) 137, 80, 78, 71, 13, 10, 26, 10, 0}
        );

        assertThatThrownBy(() -> mediaService.upload(pngFile, "MAIN_IMAGE", "PROPERTY", missingProperty, "", 0))
            .isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(fileStoragePort, mediaFileRepository);

        UUID companyId = UUID.randomUUID();
        when(companyInfoRepository.existsById(companyId)).thenReturn(true);
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("image/svg+xml")))
            .thenReturn("https://supabase.co/logo.svg");
        when(mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.COMPANY, companyId))
            .thenReturn(List.of());
        when(mediaFileRepository.save(any(MediaFile.class))).thenAnswer(inv -> inv.getArgument(0));

        MockMultipartFile svgFile = new MockMultipartFile(
            "file", "logo.svg", "IMAGE/SVG+XML; charset=utf-8",
            "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script><rect width='10' height='10'/></svg>".getBytes(StandardCharsets.UTF_8)
        );
        MediaFileResponse saved = mediaService.upload(svgFile, "LOGO", "COMPANY", companyId, "Logo", 0);
        assertThat(saved.contentType()).isEqualTo("image/svg+xml");
        verify(fileStoragePort).upload(anyString(), any(), anyLong(), eq("image/svg+xml"));
    }

    @Test void rejectsMissingReceiptBeforeStorageAccess() {
        var request = new CompleteDirectUploadRequest(null, "other/file.png", "https://evil.test", "file.png", "image/png", 10L,
            "MAIN_IMAGE", "PROJECT", UUID.randomUUID(), "", 0);
        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request)).isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(fileStoragePort, mediaFileRepository);
    }

    @Test void rejectsConsumedReceipt() {
        UUID id = UUID.randomUUID();
        when(intents.findForCompletion(id)).thenReturn(Optional.empty());
        var request = new CompleteDirectUploadRequest(id, "pending/file.png", "", "file.png", "image/png", 10L,
            "MAIN_IMAGE", "PROJECT", UUID.randomUUID(), "", 0);
        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request)).isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(fileStoragePort, mediaFileRepository);
    }

    @Test void rejectsSvgDirectUpload() {
        assertThatThrownBy(() -> mediaService.createPresignedUpload(currentUser, new PresignedUploadRequest(
            "image.svg", "IMAGE/SVG+XML; charset=utf-8", "MAIN_IMAGE", "PROJECT", UUID.randomUUID(), 100L)))
            .isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(fileStoragePort, intents);
    }

    @Test void preservesPreviousObjectWhenDatabaseSaveFails() {
        UUID entityId = UUID.randomUUID();
        stubProjectExists(entityId);
        var previous = MediaFile.builder().fileKey("old.png").mediaType(MediaType.MAIN_IMAGE).build();
        when(mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.PROJECT, entityId)).thenReturn(List.of(previous));
        when(fileStoragePort.upload(anyString(), any(), anyLong(), anyString())).thenReturn("https://storage/new.png");
        when(mediaFileRepository.save(any())).thenThrow(new IllegalStateException("database unavailable"));
        var file = new MockMultipartFile("file", "new.gif", "image/gif", "GIF89a-data".getBytes());
        assertThatThrownBy(() -> mediaService.upload(file, "MAIN_IMAGE", "PROJECT", entityId, "", 0)).isInstanceOf(IllegalStateException.class);
        verify(fileStoragePort, never()).delete("old.png");
        verify(fileStoragePort, atLeastOnce()).delete(argThat(key -> !key.equals("old.png")));
    }

    @Test void rejectsExpiredOrMismatchedReceiptsBeforeReadingStorage() {
        UUID id = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        var intent = UploadIntent.builder().id(id).userId(currentUser.getId()).fileKey("pending/file.png").originalName("file.png")
            .contentType("image/png").fileSize(10L).mediaType(MediaType.MAIN_IMAGE).entityType(EntityType.PROJECT)
            .entityId(entityId).status(UploadIntent.Status.PENDING).expiresAt(Instant.now().minusSeconds(1)).build();
        when(intents.findForCompletion(id)).thenReturn(Optional.of(intent));
        var request = new CompleteDirectUploadRequest(id, "pending/file.png", "https://evil.test", "file.png", "image/png", 10L,
            "MAIN_IMAGE", "PROJECT", entityId, "", 0);
        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request)).hasMessageContaining("expirado");
        intent.setExpiresAt(Instant.now().plusSeconds(60));
        intent.setEntityId(UUID.randomUUID());
        assertThatThrownBy(() -> mediaService.completeDirectUpload(currentUser, request)).hasMessageContaining("no coinciden");
        verifyNoInteractions(fileStoragePort, mediaFileRepository);
    }

    private static final class TrackingTransactionManager extends AbstractPlatformTransactionManager {
        int commitCount = 0;
        final List<Integer> propagationBehaviors = new ArrayList<>();

        @Override
        protected Object doGetTransaction() {
            return new Object();
        }

        @Override
        protected void doBegin(Object transaction, TransactionDefinition definition) {
            propagationBehaviors.add(definition.getPropagationBehavior());
        }

        @Override
        protected void doCommit(DefaultTransactionStatus status) {
            commitCount++;
        }

        @Override
        protected void doRollback(DefaultTransactionStatus status) {
        }
    }
}
