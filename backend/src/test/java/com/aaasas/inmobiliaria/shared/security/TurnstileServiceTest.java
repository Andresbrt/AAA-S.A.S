package com.aaasas.inmobiliaria.shared.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class TurnstileServiceTest {

    private static final String SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

    @Test
    @DisplayName("TurnstileService rejects verification when secretKey is blank (no prod fail-open bypass)")
    void verify_rejectsWhenSecretKeyIsBlank() {
        TurnstileService service = new TurnstileService(RestClient.builder(), "", "", "");
        assertFalse(service.verify("any-token", "127.0.0.1"));
        assertFalse(service.verify(null, "127.0.0.1"));
    }

    @Test
    @DisplayName("TurnstileService rejects 'bypass-test' token (no hardcoded bypass)")
    void verify_rejectsBypassTestToken() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withSuccess("{\"success\":false,\"error-codes\":[\"invalid-input-response\"]}", MediaType.APPLICATION_JSON));

        TurnstileService service = new TurnstileService(builder, "real-secret-key", "", "");
        assertFalse(service.verify("bypass-test", "127.0.0.1"));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService rejects null or blank token without hitting Cloudflare")
    void verify_rejectsNullOrBlankToken() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        TurnstileService service = new TurnstileService(builder, "real-secret-key", "", "");
        assertFalse(service.verify(null, "127.0.0.1"));
        assertFalse(service.verify("", "127.0.0.1"));
        assertFalse(service.verify("   ", "127.0.0.1"));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService sends secret, response, remoteip and validates hostname and action")
    void verify_validResponseWithHostnameAndAction() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(containsString("secret=real-secret-key")))
            .andExpect(content().string(containsString("response=cf-valid-token")))
            .andExpect(content().string(containsString("remoteip=203.0.113.10")))
            .andRespond(withSuccess(
                "{\"success\":true,\"hostname\":\"aaa-s-a-s.onrender.com\",\"action\":\"contact_form\"}",
                MediaType.APPLICATION_JSON
            ));

        TurnstileService service = new TurnstileService(
            builder,
            "real-secret-key",
            "aaa-s-a-s.onrender.com,localhost",
            "contact_form"
        );

        assertTrue(service.verify("cf-valid-token", "203.0.113.10"));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService omits remoteip when null/blank and ignores action if expectedAction is empty")
    void verify_omitsBlankRemoteIpAndAllowsEmptyExpectedAction() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andExpect(content().string(not(containsString("remoteip="))))
            .andRespond(withSuccess(
                "{\"success\":true,\"hostname\":\"AAA-S-A-S.onrender.com\"}",
                MediaType.APPLICATION_JSON
            ));

        TurnstileService service = new TurnstileService(
            builder,
            "real-secret-key",
            "aaa-s-a-s.onrender.com",
            ""
        );

        assertTrue(service.verify("cf-valid-token", " "));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService rejects mismatched hostname")
    void verify_rejectsMismatchedHostname() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andRespond(withSuccess(
                "{\"success\":true,\"hostname\":\"evil-phishing.example.com\",\"action\":\"contact_form\"}",
                MediaType.APPLICATION_JSON
            ));

        TurnstileService service = new TurnstileService(
            builder,
            "real-secret-key",
            "aaa-s-a-s.onrender.com",
            "contact_form"
        );

        assertFalse(service.verify("cf-valid-token", "203.0.113.10"));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService rejects mismatched action when expectedAction is configured")
    void verify_rejectsMismatchedAction() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andRespond(withSuccess(
                "{\"success\":true,\"hostname\":\"aaa-s-a-s.onrender.com\",\"action\":\"other_action\"}",
                MediaType.APPLICATION_JSON
            ));

        TurnstileService service = new TurnstileService(
            builder,
            "real-secret-key",
            "aaa-s-a-s.onrender.com",
            "contact_form"
        );

        assertFalse(service.verify("cf-valid-token", "203.0.113.10"));
        server.verify();
    }

    @Test
    @DisplayName("TurnstileService fails closed on HTTP/network error")
    void verify_failsClosedOnServerError() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(SITEVERIFY_URL))
            .andRespond(withServerError().body(HttpStatus.SERVICE_UNAVAILABLE.getReasonPhrase()));

        TurnstileService service = new TurnstileService(builder, "real-secret-key", "", "");

        assertFalse(service.verify("cf-valid-token", "203.0.113.10"));
        server.verify();
    }
}
