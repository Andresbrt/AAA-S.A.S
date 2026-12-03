package com.aaasas.inmobiliaria.shared.security;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Getter;
import lombok.Setter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;

@Service
public class TurnstileService {

    private static final Logger log = LoggerFactory.getLogger(TurnstileService.class);
    private static final String TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

    private final String secretKey;
    private final List<String> allowedHostnames;
    private final String expectedAction;
    private final RestClient restClient;

    @Autowired
    public TurnstileService(
        @Value("${app.turnstile.secret-key:}") String secretKey,
        @Value("${app.turnstile.connect-timeout-ms:3000}") long connectTimeoutMs,
        @Value("${app.turnstile.read-timeout-ms:5000}") long readTimeoutMs,
        @Value("${app.turnstile.allowed-hostnames:}") String allowedHostnames,
        @Value("${app.turnstile.expected-action:}") String expectedAction
    ) {
        this(
            createDefaultBuilder(connectTimeoutMs, readTimeoutMs),
            secretKey,
            allowedHostnames,
            expectedAction
        );
    }

    public TurnstileService(
        RestClient.Builder restClientBuilder,
        String secretKey,
        String allowedHostnames,
        String expectedAction
    ) {
        this.secretKey = secretKey != null ? secretKey.trim() : "";
        this.allowedHostnames = parseHostnames(allowedHostnames);
        this.expectedAction = expectedAction != null ? expectedAction.trim() : "";
        this.restClient = restClientBuilder.build();
    }

    private static RestClient.Builder createDefaultBuilder(long connectTimeoutMs, long readTimeoutMs) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(Math.max(500L, connectTimeoutMs)));
        requestFactory.setReadTimeout(Duration.ofMillis(Math.max(500L, readTimeoutMs)));
        return RestClient.builder().requestFactory(requestFactory);
    }

    private static List<String> parseHostnames(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        return Arrays.stream(raw.split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .toList();
    }

    public boolean verify(String token, String remoteIp) {
        if (secretKey.isBlank()) {
            log.error("Turnstile verification rejected: TURNSTILE_SECRET_KEY is not configured.");
            return false;
        }

        if (token == null || token.isBlank()) {
            log.warn("Turnstile verification rejected: missing or blank token.");
            return false;
        }

        try {
            MultiValueMap<String, String> formData = new LinkedMultiValueMap<>();
            formData.add("secret", secretKey);
            formData.add("response", token);
            if (remoteIp != null && !remoteIp.isBlank()) {
                formData.add("remoteip", remoteIp.trim());
            }

            TurnstileResponse response = restClient.post()
                .uri(TURNSTILE_VERIFY_URL)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(formData)
                .retrieve()
                .body(TurnstileResponse.class);

            if (response == null || !response.isSuccess()) {
                log.warn("Turnstile captcha verification rejected: {}",
                    response != null ? response.getErrorCodes() : "null response");
                return false;
            }

            if (!allowedHostnames.isEmpty()) {
                String responseHost = response.getHostname() != null ? response.getHostname().trim() : "";
                boolean hostAllowed = !responseHost.isEmpty() && allowedHostnames.stream()
                    .anyMatch(allowed -> allowed.equalsIgnoreCase(responseHost));
                if (!hostAllowed) {
                    log.warn("Turnstile verification rejected: hostname '{}' not in allowlist.", responseHost);
                    return false;
                }
            }

            if (!expectedAction.isBlank()) {
                String responseAction = response.getAction() != null ? response.getAction().trim() : "";
                if (!expectedAction.equals(responseAction)) {
                    log.warn("Turnstile verification rejected: unexpected action '{}'.", responseAction);
                    return false;
                }
            }

            log.debug("Turnstile captcha verification succeeded.");
            return true;
        } catch (Exception e) {
            log.error("Error communicating with Cloudflare Turnstile service: {}", e.getMessage());
            return false;
        }
    }

    @Getter
    @Setter
    public static class TurnstileResponse {
        private boolean success;
        @JsonProperty("error-codes")
        private List<String> errorCodes;
        @JsonProperty("challenge_ts")
        private String challengeTs;
        private String hostname;
        private String action;
    }
}
