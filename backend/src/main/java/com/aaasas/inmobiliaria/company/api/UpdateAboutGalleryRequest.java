package com.aaasas.inmobiliaria.company.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record UpdateAboutGalleryRequest(
    @NotNull @Size(max = 20) List<@Valid AboutGalleryItemInput> items
) {
    public record AboutGalleryItemInput(
        @NotNull UUID mediaFileId,
        @Size(max = 300) String altText
    ) {}
}
