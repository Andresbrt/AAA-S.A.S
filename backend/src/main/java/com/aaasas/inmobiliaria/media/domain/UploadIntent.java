package com.aaasas.inmobiliaria.media.domain;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;

/** Server-owned metadata for a single-use signed storage upload. */
@Entity
@Table(name = "media_upload_intents")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class UploadIntent {

    public enum Status {
        PENDING,
        PROCESSING,
        COMPLETED
    }

    @Id private UUID id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false) private String fileKey;
    @Column(nullable = false) private String originalName;
    @Column(nullable = false) private String contentType;
    private long fileSize;
    @Enumerated(EnumType.STRING) private MediaType mediaType;
    @Enumerated(EnumType.STRING) private EntityType entityType;
    private UUID entityId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private Status status = Status.PENDING;
    private Instant expiresAt;
}
