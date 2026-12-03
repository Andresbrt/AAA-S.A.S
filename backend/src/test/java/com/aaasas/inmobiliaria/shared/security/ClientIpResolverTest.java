package com.aaasas.inmobiliaria.shared.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClientIpResolverTest {

    private static final String DEFAULT_TRUSTED =
        "127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10";

    @Test
    @DisplayName("Ignores all forwarding headers when trustProxyHeaders is false")
    void resolve_ignoresHeadersWhenTrustDisabled() {
        ClientIpResolver resolver = new ClientIpResolver(false, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.226.90.65");
        request.addHeader("CF-Connecting-IP", "203.0.113.195");
        request.addHeader("True-Client-IP", "203.0.113.195");
        request.addHeader("X-Forwarded-For", "1.2.3.4");

        assertEquals("10.226.90.65", resolver.resolve(request));
    }

    @Test
    @DisplayName("Blocks header spoofing when remoteAddr is not in trustedProxies")
    void resolve_blocksSpoofingFromUntrustedRemoteAddr() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("198.51.100.5");
        request.addHeader("CF-Connecting-IP", "1.2.3.4");
        request.addHeader("True-Client-IP", "1.2.3.4");
        request.addHeader("X-Forwarded-For", "1.2.3.4");

        assertEquals("198.51.100.5", resolver.resolve(request));
    }

    @Test
    @DisplayName("Uses True-Client-IP when request arrives from Render internal proxy")
    void resolve_usesTrueClientIpFromTrustedRenderProxy() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.226.90.65");
        request.addHeader("True-Client-IP", "203.0.113.195");
        request.addHeader("X-Forwarded-For", "1.2.3.4, 203.0.113.195, 10.0.0.2");

        assertEquals("203.0.113.195", resolver.resolve(request));
    }

    @Test
    @DisplayName("Prioritizes CF-Connecting-IP over True-Client-IP and X-Forwarded-For")
    void resolve_prioritizesCfConnectingIp() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("100.64.12.34");
        request.addHeader("CF-Connecting-IP", "203.0.113.200");
        request.addHeader("True-Client-IP", "203.0.113.195");

        assertEquals("203.0.113.200", resolver.resolve(request));
    }

    @Test
    @DisplayName("Walks X-Forwarded-For right-to-left skipping trusted proxies and ignoring spoofed leftmost IP")
    void resolve_walksXForwardedForRightToLeft() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.1");
        request.addHeader("X-Forwarded-For", "1.2.3.4, 203.0.113.195, 10.0.0.2");

        assertEquals("203.0.113.195", resolver.resolve(request));
    }

    @Test
    @DisplayName("Rejects invalid or multi-value CF-Connecting-IP/True-Client-IP and falls back safely")
    void resolve_rejectsMalformedProxyHeaders() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.1");
        request.addHeader("CF-Connecting-IP", "evil.example.com");
        request.addHeader("True-Client-IP", "1.2.3.4, 5.6.7.8");

        assertEquals("10.0.0.1", resolver.resolve(request));
    }

    @Test
    @DisplayName("Skips empty X-Forwarded-For segments and trailing commas instead of collapsing to remoteAddr")
    void resolve_skipsEmptyXffSegmentsAndTrailingCommas() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);

        MockHttpServletRequest emptyMiddle = new MockHttpServletRequest();
        emptyMiddle.setRemoteAddr("10.0.0.1");
        emptyMiddle.addHeader("X-Forwarded-For", "203.0.113.5, , 10.0.0.2");
        assertEquals("203.0.113.5", resolver.resolve(emptyMiddle));

        MockHttpServletRequest trailingComma = new MockHttpServletRequest();
        trailingComma.setRemoteAddr("10.0.0.1");
        trailingComma.addHeader("X-Forwarded-For", "203.0.113.5, ");
        assertEquals("203.0.113.5", resolver.resolve(trailingComma));
    }

    @Test
    @DisplayName("Unwraps IPv4:port, [IPv6], and [IPv6]:port safely in X-Forwarded-For")
    void resolve_unwrapsPortsAndIpv6Brackets() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);

        MockHttpServletRequest ipv4PortClient = new MockHttpServletRequest();
        ipv4PortClient.setRemoteAddr("10.0.0.1");
        ipv4PortClient.addHeader("X-Forwarded-For", "203.0.113.5:1234, 10.0.0.2:8080");
        assertEquals("203.0.113.5", resolver.resolve(ipv4PortClient));

        MockHttpServletRequest bracketedIpv6 = new MockHttpServletRequest();
        bracketedIpv6.setRemoteAddr("10.0.0.1");
        bracketedIpv6.addHeader("X-Forwarded-For", "[2001:db8::1], [::1]");
        assertEquals("2001:db8:0:0:0:0:0:1", resolver.resolve(bracketedIpv6));

        MockHttpServletRequest bracketedIpv6Port = new MockHttpServletRequest();
        bracketedIpv6Port.setRemoteAddr("10.0.0.1");
        bracketedIpv6Port.addHeader("X-Forwarded-For", "[2001:db8::1]:8443, 10.0.0.2");
        assertEquals("2001:db8:0:0:0:0:0:1", resolver.resolve(bracketedIpv6Port));
    }

    @Test
    @DisplayName("Breaks and falls back to remoteAddr on unparseable hostnames or invalid ports in X-Forwarded-For")
    void resolve_breaksOnUnparseableHostnames() {
        ClientIpResolver resolver = new ClientIpResolver(true, DEFAULT_TRUSTED);

        MockHttpServletRequest hostnameReq = new MockHttpServletRequest();
        hostnameReq.setRemoteAddr("10.0.0.1");
        hostnameReq.addHeader("X-Forwarded-For", "203.0.113.5, evil.host.local, 10.0.0.2");
        assertEquals("10.0.0.1", resolver.resolve(hostnameReq));

        MockHttpServletRequest invalidPortReq = new MockHttpServletRequest();
        invalidPortReq.setRemoteAddr("10.0.0.1");
        invalidPortReq.addHeader("X-Forwarded-For", "203.0.113.5, 1.2.3.4:99999, 10.0.0.2");
        assertEquals("10.0.0.1", resolver.resolve(invalidPortReq));
    }
}
