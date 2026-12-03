package com.aaasas.inmobiliaria.media.api;

import java.util.Map;

public record PresignedUploadResponse(
    java.util.UUID uploadId,
    String fileKey,
    String uploadUrl,
    String publicUrl,
    String httpMethod,
    Map<String, String> headers
) {
    public PresignedUploadResponse(String fileKey, String uploadUrl, String publicUrl, String httpMethod, Map<String, String> headers) {
        this(null, fileKey, uploadUrl, publicUrl, httpMethod, headers);
    }
}
