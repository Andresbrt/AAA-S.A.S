package com.aaasas.inmobiliaria.media.application;

import com.aaasas.inmobiliaria.company.infrastructure.CompanyInfoRepository;
import com.aaasas.inmobiliaria.company.infrastructure.TeamMemberRepository;
import com.aaasas.inmobiliaria.media.api.CompleteDirectUploadRequest;
import com.aaasas.inmobiliaria.media.api.MediaFileResponse;
import com.aaasas.inmobiliaria.media.api.PresignedUploadRequest;
import com.aaasas.inmobiliaria.media.api.PresignedUploadResponse;
import com.aaasas.inmobiliaria.media.domain.*;
import com.aaasas.inmobiliaria.media.infrastructure.MediaFileRepository;
import com.aaasas.inmobiliaria.media.infrastructure.UploadIntentRepository;
import com.aaasas.inmobiliaria.project.application.PdfGenerationService;
import com.aaasas.inmobiliaria.project.infrastructure.ProjectRepository;
import com.aaasas.inmobiliaria.property.infrastructure.PropertyRepository;
import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.FileStorageException;
import com.aaasas.inmobiliaria.shared.exception.ResourceNotFoundException;
import com.aaasas.inmobiliaria.shared.exception.UnauthorizedException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class MediaService {

    private static final Logger log = LoggerFactory.getLogger(MediaService.class);

    // Formatos permitidos (SVG permitido con sanitización anti-XSS en subida)
    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
        "image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml",
        "video/mp4", "video/quicktime", "video/webm", "application/pdf"
    );
    private static final long MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB (imágenes)
    private static final long MAX_PDF_SIZE = 25 * 1024 * 1024;  // 25 MB (brochures PDF antes de compresión)
    private static final long MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 MB (videos)

    /** Tipos que solo admiten un archivo por entidad (se reemplaza el anterior). */
    private static final Set<MediaType> SINGLE_SLOT_TYPES = Set.of(
        MediaType.MAIN_IMAGE,
        MediaType.BANNER_IMAGE,
        MediaType.LOGO,
        MediaType.BROCHURE
    );

    private final FileStoragePort fileStoragePort;
    private final MediaFileRepository mediaFileRepository;
    private final CacheManager cacheManager;
    private final PdfGenerationService pdfGenerationService;
    private final ProjectRepository projectRepository;
    private final PropertyRepository propertyRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final CompanyInfoRepository companyInfoRepository;

    @Value("${app.storage.direct-upload-enabled:false}")
    private boolean directUploadEnabled;
    private UploadIntentRepository uploadIntents;
    private TransactionTemplate transactions;

    @Autowired
    public MediaService(
            FileStoragePort fileStoragePort,
            MediaFileRepository mediaFileRepository,
            CacheManager cacheManager,
            ProjectRepository projectRepository,
            PropertyRepository propertyRepository,
            TeamMemberRepository teamMemberRepository,
            CompanyInfoRepository companyInfoRepository,
            @Autowired(required = false) PdfGenerationService pdfGenerationService) {
        this.fileStoragePort = fileStoragePort;
        this.mediaFileRepository = mediaFileRepository;
        this.cacheManager = cacheManager;
        this.projectRepository = Objects.requireNonNull(projectRepository, "projectRepository");
        this.propertyRepository = Objects.requireNonNull(propertyRepository, "propertyRepository");
        this.teamMemberRepository = Objects.requireNonNull(teamMemberRepository, "teamMemberRepository");
        this.companyInfoRepository = Objects.requireNonNull(companyInfoRepository, "companyInfoRepository");
        this.pdfGenerationService = pdfGenerationService;
    }

    public MediaService(
            FileStoragePort fileStoragePort,
            MediaFileRepository mediaFileRepository,
            CacheManager cacheManager,
            ProjectRepository projectRepository,
            PropertyRepository propertyRepository,
            TeamMemberRepository teamMemberRepository,
            CompanyInfoRepository companyInfoRepository) {
        this(fileStoragePort, mediaFileRepository, cacheManager,
            projectRepository, propertyRepository, teamMemberRepository, companyInfoRepository, null);
    }

    @Autowired
    public void configurePersistence(UploadIntentRepository intents,
                                     PlatformTransactionManager manager) {
        this.uploadIntents = intents;
        if (manager != null) {
            TransactionTemplate template = new TransactionTemplate(manager);
            template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.transactions = template;
        } else {
            this.transactions = null;
        }
    }

    /**
     * Genera URL prefirmada para subida directa desde el navegador (cero consumo de RAM en servidor).
     */
    public PresignedUploadResponse createPresignedUpload(CustomUserDetails currentUser, PresignedUploadRequest request) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new UnauthorizedException("Autenticación requerida.");
        }
        String normalizedContentType = normalizeContentType(request.contentType());
        validateMetadata(request.fileName(), normalizedContentType, request.fileSize());

        MediaType mediaType = MediaType.valueOf(request.mediaType());
        EntityType entityType = EntityType.valueOf(request.entityType());
        if ("image/svg+xml".equals(normalizedContentType) || "application/pdf".equals(normalizedContentType)) {
            throw new BusinessRuleException("SVG y PDF requieren validación mediante subida multipart.");
        }
        if (!directUploadEnabled) {
            throw new BusinessRuleException("Subida directa deshabilitada; use la subida multipart.");
        }
        assertEntityExists(entityType, request.entityId());

        UUID uploadId = UUID.randomUUID();
        String name = sanitizeFileName(request.fileName());
        String key = "pending/" + uploadId + "/" + name;
        var signed = fileStoragePort.createPresignedUploadUrl(key, normalizedContentType, 15);
        uploadIntents.save(UploadIntent.builder()
            .id(uploadId)
            .userId(currentUser.getId())
            .fileKey(key)
            .originalName(name)
            .contentType(normalizedContentType)
            .fileSize(request.fileSize())
            .mediaType(mediaType)
            .entityType(entityType)
            .entityId(request.entityId())
            .status(UploadIntent.Status.PENDING)
            .expiresAt(Instant.now().plusSeconds(900))
            .build());
        return new PresignedUploadResponse(uploadId, key, signed.uploadUrl(), signed.publicUrl(), signed.httpMethod(), signed.headers());
    }

    /**
     * Confirma una subida directa en 3 fases sin mantener bloqueos ni transacciones de BD durante el I/O de Storage:
     * TX1 (corta): bloquea y valida el UploadIntent, pasa a PROCESSING y libera el lock.
     * Fuera de TX: lee bytes desde staging, valida firmas/contenido y sube a la clave final no prefirmada.
     * TX2 (corta): persiste MediaFile, reemplaza slot único tras commit, marca intent COMPLETED y limpia staging tras commit.
     */
    public MediaFileResponse completeDirectUpload(CustomUserDetails currentUser, CompleteDirectUploadRequest request) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new UnauthorizedException("Autenticación requerida.");
        }
        if (request == null || request.uploadId() == null) {
            throw new BusinessRuleException("Comprobante de subida requerido.");
        }
        int displayOrder = request.displayOrder() == null ? 0 : request.displayOrder();
        if (displayOrder < 0 || (request.altText() != null && request.altText().length() > 300)) {
            throw new BusinessRuleException("Metadatos de archivo inválidos.");
        }
        String normalizedRequestContentType = normalizeContentType(request.contentType());

        // TX1: Validar comprobante con PESSIMISTIC_WRITE y pasar a PROCESSING
        IntentSnapshot snapshot = transactions.execute(status -> {
            UploadIntent intent = uploadIntents.findForCompletion(request.uploadId())
                .orElseThrow(() -> new BusinessRuleException("Comprobante de subida inválido o ya utilizado."));
            if (intent.getStatus() != UploadIntent.Status.PENDING) {
                throw new BusinessRuleException("Comprobante de subida inválido o ya utilizado.");
            }
            if (!currentUser.getId().equals(intent.getUserId())) {
                throw new AccessDeniedException("No tiene permiso para confirmar esta autorización de subida.");
            }
            if (intent.getExpiresAt() == null || intent.getExpiresAt().isBefore(Instant.now())) {
                throw new BusinessRuleException("La autorización de subida ha expirado.");
            }
            String normalizedIntentContentType = normalizeContentType(intent.getContentType());
            if (!Objects.equals(intent.getFileKey(), request.fileKey())
                || !Objects.equals(intent.getEntityId(), request.entityId())
                || intent.getEntityType() == null || !intent.getEntityType().name().equals(request.entityType())
                || intent.getMediaType() == null || !intent.getMediaType().name().equals(request.mediaType())
                || !Objects.equals(normalizedIntentContentType, normalizedRequestContentType)
                || !Objects.equals(intent.getFileSize(), request.fileSize())) {
                throw new BusinessRuleException("Los datos no coinciden con la autorización de subida.");
            }
            assertEntityExists(intent.getEntityType(), intent.getEntityId());

            intent.setStatus(UploadIntent.Status.PROCESSING);
            uploadIntents.save(intent);

            return new IntentSnapshot(
                intent.getId(),
                intent.getFileKey(),
                intent.getOriginalName(),
                normalizedIntentContentType,
                intent.getFileSize(),
                intent.getMediaType(),
                intent.getEntityType(),
                intent.getEntityId()
            );
        });

        // Fuera de TX: lectura de staging, validación de contenido y publicación a clave final
        byte[] rawBytes;
        try {
            rawBytes = fileStoragePort.read(snapshot.fileKey(), snapshot.fileSize());
        } catch (BusinessRuleException e) {
            if ("UPLOAD_SIZE_EXCEEDED".equals(e.getErrorCode())) {
                deleteQuietly(snapshot.fileKey());
                deleteIntentQuietly(snapshot.id());
            } else {
                resetIntentToPending(snapshot.id());
            }
            throw e;
        } catch (RuntimeException e) {
            resetIntentToPending(snapshot.id());
            throw e;
        }

        if (rawBytes == null || rawBytes.length != snapshot.fileSize()) {
            deleteQuietly(snapshot.fileKey());
            deleteIntentQuietly(snapshot.id());
            throw new BusinessRuleException("Tamaño de archivo almacenado inválido.");
        }

        byte[] validatedBytes;
        try {
            validatedBytes = MediaContentValidator.validate(rawBytes, snapshot.contentType());
        } catch (RuntimeException e) {
            deleteQuietly(snapshot.fileKey());
            deleteIntentQuietly(snapshot.id());
            throw e;
        }

        String finalKey = String.format("%s/%s/%s-%s",
            snapshot.entityType().name().toLowerCase(Locale.ROOT),
            snapshot.entityId(),
            UUID.randomUUID(),
            snapshot.originalName());

        String finalUrl;
        try {
            finalUrl = fileStoragePort.upload(
                finalKey,
                new ByteArrayInputStream(validatedBytes),
                validatedBytes.length,
                snapshot.contentType()
            );
        } catch (RuntimeException e) {
            resetIntentToPending(snapshot.id());
            throw e;
        }

        // TX2: Persistir MediaFile, reemplazar slot único y marcar UploadIntent COMPLETED
        AtomicBoolean rollbackCleanedUp = new AtomicBoolean(false);
        try {
            return transactions.execute(status -> {
                onRollback(() -> {
                    rollbackCleanedUp.set(true);
                    deleteQuietly(finalKey);
                });
                assertEntityExists(snapshot.entityType(), snapshot.entityId());

                MediaFileResponse saved = saveUploadedMediaFile(
                    finalKey,
                    finalUrl,
                    snapshot.originalName(),
                    snapshot.contentType(),
                    validatedBytes.length,
                    snapshot.mediaType().name(),
                    snapshot.entityType().name(),
                    snapshot.entityId(),
                    request.altText(),
                    displayOrder
                );

                uploadIntents.findForCompletion(snapshot.id()).ifPresent(intent -> {
                    intent.setStatus(UploadIntent.Status.COMPLETED);
                    uploadIntents.save(intent);
                });
                afterCommit(() -> deleteQuietly(snapshot.fileKey()));
                return saved;
            });
        } catch (RuntimeException e) {
            if (!rollbackCleanedUp.get()) {
                deleteQuietly(finalKey);
            }
            resetIntentToPending(snapshot.id());
            throw e;
        }
    }

    /**
     * Subida tradicional vía API. El I/O de red ocurre FUERA de la transacción para no agotar el pool de Hikari.
     * Si el archivo es un PDF (Brochure), se comprime automáticamente antes de subirlo a Supabase.
     */
    public MediaFileResponse upload(MultipartFile file, String mediaType, String entityType,
                                    UUID entityId, String altText, int displayOrder) {
        if (file == null || file.isEmpty()) {
            throw new BusinessRuleException("El archivo está vacío.");
        }
        String normalizedContentType = normalizeContentType(file.getContentType());
        validateMetadata(file.getOriginalFilename(), normalizedContentType, file.getSize());
        MediaType.valueOf(mediaType);
        EntityType entityTypeEnum = EntityType.valueOf(entityType);
        if (entityId == null || displayOrder < 0 || (altText != null && altText.length() > 300)) {
            throw new BusinessRuleException("Metadatos de archivo inválidos.");
        }
        assertEntityExists(entityTypeEnum, entityId);

        String sanitizedName = sanitizeFileName(file.getOriginalFilename());
        String key = String.format("%s/%s/%s-%s",
            entityType.toLowerCase(Locale.ROOT), entityId, UUID.randomUUID(), sanitizedName);

        String url;
        long finalSize = file.getSize();
        try {
            byte[] validatedBytes = MediaContentValidator.validate(file.getBytes(), normalizedContentType);
            InputStream streamToUpload;
            if ("application/pdf".equals(normalizedContentType) && pdfGenerationService != null) {
                byte[] compressedBytes = pdfGenerationService.compressPdf(validatedBytes);
                finalSize = compressedBytes.length;
                streamToUpload = new ByteArrayInputStream(compressedBytes);
            } else if ("image/svg+xml".equals(normalizedContentType)) {
                finalSize = validatedBytes.length;
                streamToUpload = new ByteArrayInputStream(validatedBytes);
            } else {
                streamToUpload = new ByteArrayInputStream(validatedBytes);
            }
            url = fileStoragePort.upload(key, streamToUpload, finalSize, normalizedContentType);
        } catch (IOException e) {
            throw new FileStorageException("Error reading uploaded file", e);
        }

        try {
            final long storedSize = finalSize;
            java.util.function.Supplier<MediaFileResponse> save = () -> {
                onRollback(() -> deleteQuietly(key));
                return saveUploadedMediaFile(key, url, sanitizedName, normalizedContentType, storedSize,
                    mediaType, entityType, entityId, altText, displayOrder);
            };
            return transactions == null ? save.get() : transactions.execute(status -> save.get());
        } catch (Exception e) {
            // Limpieza en almacenamiento si falló el guardado en base de datos
            try {
                fileStoragePort.delete(key);
            } catch (Exception ex) {
                log.warn("Failed to delete orphaned storage file: {}", key);
            }
            throw e;
        }
    }

    @Transactional
    public MediaFileResponse saveUploadedMediaFile(String key, String url, String originalName,
                                                  String contentType, long fileSize,
                                                  String mediaType, String entityType,
                                                  UUID entityId, String altText, int displayOrder) {
        MediaType typeEnum = MediaType.valueOf(mediaType);
        EntityType entityTypeEnum = EntityType.valueOf(entityType);

        if (SINGLE_SLOT_TYPES.contains(typeEnum)) {
            List<MediaFile> existingFiles = mediaFileRepository.findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(
                entityTypeEnum, entityId
            ).stream().filter(m -> m.getMediaType() == typeEnum).toList();

            for (MediaFile oldFile : existingFiles) {
                afterCommit(() -> deleteQuietly(oldFile.getFileKey()));
                mediaFileRepository.delete(oldFile);
            }
        }

        MediaFile mediaFile = MediaFile.builder()
            .fileKey(key)
            .url(url)
            .originalName(originalName)
            .contentType(contentType)
            .fileSize(fileSize)
            .mediaType(typeEnum)
            .displayOrder(displayOrder)
            .altText(altText)
            .entityType(entityTypeEnum)
            .entityId(entityId)
            .build();

        MediaFile saved = mediaFileRepository.save(mediaFile);

        if (entityTypeEnum == EntityType.PROJECT) {
            evictProjectCaches();
        }

        log.info("File uploaded and saved: {} -> {}", key, url);
        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<MediaFileResponse> findByEntity(String entityType, UUID entityId) {
        return mediaFileRepository
            .findByEntityTypeAndEntityIdOrderByDisplayOrderAsc(EntityType.valueOf(entityType), entityId)
            .stream().map(this::toResponse).toList();
    }

    @Transactional
    public void delete(UUID id) {
        MediaFile file = mediaFileRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("MediaFile", "id", id));
        afterCommit(() -> deleteQuietly(file.getFileKey()));
        mediaFileRepository.delete(file);
        if (file.getEntityType() == EntityType.PROJECT) {
            evictProjectCaches();
        }
        log.info("File deleted: {}", file.getFileKey());
    }

    private void assertEntityExists(EntityType entityType, UUID entityId) {
        if (entityId == null) {
            throw new BusinessRuleException("Metadatos de archivo inválidos.");
        }
        switch (entityType) {
            case PROJECT -> {
                if (projectRepository.findByIdAndDeletedAtIsNull(entityId).isEmpty()) {
                    throw new ResourceNotFoundException("Proyecto", "id", entityId);
                }
            }
            case PROPERTY -> {
                if (propertyRepository.findByIdAndDeletedAtIsNull(entityId).isEmpty()) {
                    throw new ResourceNotFoundException("Propiedad", "id", entityId);
                }
            }
            case TEAM_MEMBER -> {
                if (teamMemberRepository.findById(entityId).filter(m -> m.getDeletedAt() == null).isEmpty()) {
                    throw new ResourceNotFoundException("Miembro del equipo", "id", entityId);
                }
            }
            case COMPANY -> {
                if (!companyInfoRepository.existsById(entityId)) {
                    throw new ResourceNotFoundException("CompanyInfo", "id", entityId);
                }
            }
        }
    }

    private void resetIntentToPending(UUID intentId) {
        if (transactions == null || uploadIntents == null) return;
        try {
            transactions.executeWithoutResult(status ->
                uploadIntents.findForCompletion(intentId)
                    .filter(i -> i.getStatus() == UploadIntent.Status.PROCESSING)
                    .ifPresent(i -> {
                        i.setStatus(UploadIntent.Status.PENDING);
                        uploadIntents.save(i);
                    })
            );
        } catch (Exception ex) {
            log.warn("Failed to reset UploadIntent {} back to PENDING: {}", intentId, ex.getMessage());
        }
    }

    private void deleteIntentQuietly(UUID intentId) {
        if (transactions == null || uploadIntents == null) return;
        try {
            transactions.executeWithoutResult(status ->
                uploadIntents.findForCompletion(intentId).ifPresent(uploadIntents::delete)
            );
        } catch (Exception ex) {
            log.warn("Failed to delete invalid UploadIntent {}: {}", intentId, ex.getMessage());
        }
    }

    private void evictProjectCaches() {
        if (cacheManager == null) return;
        for (String name : List.of("publicProjects", "featuredProjects", "projectBySlug")) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) afterCommit(cache::clear);
        }
    }

    static String normalizeContentType(String contentType) {
        if (contentType == null) {
            return null;
        }
        int semicolonIndex = contentType.indexOf(';');
        String baseType = semicolonIndex >= 0 ? contentType.substring(0, semicolonIndex) : contentType;
        return baseType.trim().toLowerCase(Locale.ROOT);
    }

    private void validateMetadata(String fileName, String normalizedContentType, Long fileSize) {
        if (fileName == null || fileName.isBlank()) {
            throw new BusinessRuleException("El nombre del archivo es obligatorio.");
        }
        if (normalizedContentType == null || !ALLOWED_MIME_TYPES.contains(normalizedContentType)) {
            throw new BusinessRuleException("Tipo de archivo no permitido: " + normalizedContentType);
        }
        if (fileSize == null || fileSize <= 0 || fileName.length() > 300) {
            throw new BusinessRuleException("Nombre o tamaño del archivo inválido.");
        }
        boolean isVideo = normalizedContentType.startsWith("video/");
        boolean isPdf = "application/pdf".equals(normalizedContentType);
        if (isVideo && fileSize > MAX_VIDEO_SIZE) {
            throw new BusinessRuleException("El video excede el tamaño máximo de 50 MB.");
        }
        if (isPdf && fileSize > MAX_PDF_SIZE) {
            throw new BusinessRuleException("El brochure PDF excede el tamaño máximo de 25 MB.");
        }
        if (!isVideo && !isPdf && fileSize > MAX_FILE_SIZE) {
            throw new BusinessRuleException("El archivo excede el tamaño máximo de 10 MB.");
        }
    }

    private String sanitizeFileName(String fileName) {
        if (fileName == null) return "unnamed";
        return fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    private void deleteQuietly(String key) {
        try { fileStoragePort.delete(key); }
        catch (Exception e) { log.warn("Storage cleanup pending for key {}", key); }
    }

    private void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) { action.run(); return; }
        TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override public void afterCommit() { action.run(); }
            });
    }

    private void onRollback(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) return;
        TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override public void afterCompletion(int status) { if (status == STATUS_ROLLED_BACK) action.run(); }
            });
    }

    private record IntentSnapshot(
        UUID id,
        String fileKey,
        String originalName,
        String contentType,
        long fileSize,
        MediaType mediaType,
        EntityType entityType,
        UUID entityId
    ) {}

    private MediaFileResponse toResponse(MediaFile m) {
        return new MediaFileResponse(
            m.getId(), m.getUrl(), m.getOriginalName(), m.getContentType(),
            m.getFileSize(), m.getMediaType().name(), m.getDisplayOrder(),
            m.getAltText(), m.getEntityType().name(), m.getEntityId()
        );
    }
}
