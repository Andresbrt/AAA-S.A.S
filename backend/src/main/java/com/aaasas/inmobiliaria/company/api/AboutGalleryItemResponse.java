package com.aaasas.inmobiliaria.company.api;

import java.util.UUID;

public record AboutGalleryItemResponse(
    UUID id,
    UUID mediaFileId,
    String url,
    String originalName,
    String altText,
    int displayOrder
) {}
