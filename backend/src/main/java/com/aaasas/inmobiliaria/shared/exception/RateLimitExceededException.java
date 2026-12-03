package com.aaasas.inmobiliaria.shared.exception;

import org.springframework.http.HttpStatus;

public class RateLimitExceededException extends BusinessException {

    private final long retryAfterSeconds;

    public RateLimitExceededException() {
        this(60L);
    }

    public RateLimitExceededException(long retryAfterSeconds) {
        super(
            "Demasiadas solicitudes. Intente de nuevo en " + Math.max(1L, retryAfterSeconds) + " segundos.",
            HttpStatus.TOO_MANY_REQUESTS,
            "RATE_LIMIT_EXCEEDED"
        );
        this.retryAfterSeconds = Math.max(1L, retryAfterSeconds);
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
