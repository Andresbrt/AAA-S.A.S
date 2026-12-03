package com.aaasas.inmobiliaria.auth.api;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record LogoutRequest(
    String refreshToken
) {}
