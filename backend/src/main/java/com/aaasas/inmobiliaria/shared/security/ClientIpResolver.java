package com.aaasas.inmobiliaria.shared.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Resuelve de forma segura la IP real del cliente detrás de Cloudflare / Render.
 *
 * <ul>
 *   <li>Si {@code app.security.trust-proxy-headers} es {@code false}, o si {@code remoteAddr}
 *       no pertenece a {@code app.security.trusted-proxies}, se ignoran TODAS las cabeceras
 *       de reenvío para impedir suplantación (spoofing).</li>
 *   <li>Cuando {@code remoteAddr} sí es un proxy confiable, prioriza {@code CF-Connecting-IP}
 *       y {@code True-Client-IP} (IP única literal válida) para evitar el colapso de PoP de Cloudflare,
 *       y como respaldo recorre {@code X-Forwarded-For} de derecha a izquierda saltando proxies confiables.</li>
 * </ul>
 */
@Component
public class ClientIpResolver {

    private static final Pattern IPV4_LITERAL = Pattern.compile(
        "^(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(\\.(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)){3}$"
    );
    private static final Pattern IPV6_CHARS = Pattern.compile("^[0-9a-fA-F:.]{2,45}$");
    private static final Pattern HEX_GROUP = Pattern.compile("^[0-9a-fA-F]{1,4}$");
    private static final Pattern PORT_PATTERN = Pattern.compile("^\\d{1,5}$");

    private final boolean trustProxyHeaders;
    private final List<CidrBlock> trustedProxyCidrs;

    @Autowired
    public ClientIpResolver(
        @Value("${app.security.trust-proxy-headers:false}") boolean trustProxyHeaders,
        @Value("${app.security.trusted-proxies:127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10}")
        String trustedProxies
    ) {
        this.trustProxyHeaders = trustProxyHeaders;
        this.trustedProxyCidrs = parseCidrs(trustedProxies);
    }

    public String resolve(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        String remoteAddr = normalizeIp(request.getRemoteAddr());
        if (remoteAddr == null) {
            remoteAddr = request.getRemoteAddr() != null && !request.getRemoteAddr().isBlank()
                ? request.getRemoteAddr().trim()
                : "unknown";
        }

        if (!trustProxyHeaders || !isTrustedProxy(remoteAddr)) {
            return remoteAddr;
        }

        String cfConnectingIp = normalizeIp(request.getHeader("CF-Connecting-IP"));
        if (cfConnectingIp != null) {
            return cfConnectingIp;
        }

        String trueClientIp = normalizeIp(request.getHeader("True-Client-IP"));
        if (trueClientIp != null) {
            return trueClientIp;
        }

        String xForwardedFor = request.getHeader("X-Forwarded-For");
        if (xForwardedFor != null && !xForwardedFor.isBlank()) {
            String[] parts = xForwardedFor.split(",", -1);
            for (int i = parts.length - 1; i >= 0; i--) {
                String entry = parts[i].trim();
                if (entry.isEmpty()) {
                    continue;
                }
                String candidate = normalizeIp(entry);
                if (candidate == null) {
                    // Detener si aparece un valor inválido/no-IP al recorrer desde el borde confiable
                    break;
                }
                if (!isTrustedProxy(candidate)) {
                    return candidate;
                }
            }
        }

        return remoteAddr;
    }

    boolean isTrustedProxy(String ip) {
        InetAddress addr = parseNumericInetAddress(ip);
        if (addr == null) {
            return false;
        }
        for (CidrBlock cidr : trustedProxyCidrs) {
            if (cidr.matches(addr)) {
                return true;
            }
        }
        return false;
    }

    private static String normalizeIp(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }

        if (trimmed.startsWith("[")) {
            int closeBracket = trimmed.indexOf(']');
            if (closeBracket <= 1) {
                return null;
            }
            String inner = trimmed.substring(1, closeBracket).trim();
            String rest = trimmed.substring(closeBracket + 1).trim();
            if (!rest.isEmpty() && (!rest.startsWith(":") || !isValidPort(rest.substring(1)))) {
                return null;
            }
            if (!inner.contains(":")) {
                return null;
            }
            trimmed = stripIpv6Zone(inner);
        } else {
            int firstColon = trimmed.indexOf(':');
            if (firstColon > 0 && firstColon == trimmed.lastIndexOf(':')) {
                String hostPart = trimmed.substring(0, firstColon);
                String portPart = trimmed.substring(firstColon + 1);
                if (!IPV4_LITERAL.matcher(hostPart).matches() || !isValidPort(portPart)) {
                    return null;
                }
                trimmed = hostPart;
            } else {
                trimmed = stripIpv6Zone(trimmed);
            }
        }

        InetAddress addr = parseNumericInetAddress(trimmed);
        return addr != null ? addr.getHostAddress() : null;
    }

    private static String stripIpv6Zone(String value) {
        int zoneIdx = value.indexOf('%');
        if (zoneIdx > 0 && value.contains(":")) {
            return value.substring(0, zoneIdx);
        }
        return value;
    }

    private static boolean isValidPort(String port) {
        if (port == null || !PORT_PATTERN.matcher(port).matches()) {
            return false;
        }
        int parsed = Integer.parseInt(port);
        return parsed >= 1 && parsed <= 65535;
    }

    private static InetAddress parseNumericInetAddress(String candidate) {
        if (candidate == null || candidate.isEmpty()) {
            return null;
        }
        boolean isIpv4 = IPV4_LITERAL.matcher(candidate).matches();
        boolean isIpv6 = !isIpv4 && isValidIpv6Syntax(candidate);
        if (!isIpv4 && !isIpv6) {
            return null;
        }
        try {
            return InetAddress.getByName(candidate);
        } catch (UnknownHostException e) {
            return null;
        }
    }

    private static boolean isValidIpv6Syntax(String candidate) {
        if (!candidate.contains(":") || !IPV6_CHARS.matcher(candidate).matches()) {
            return false;
        }
        int doubleColon = candidate.indexOf("::");
        if (doubleColon >= 0) {
            if (candidate.indexOf("::", doubleColon + 2) >= 0) {
                return false;
            }
            String left = candidate.substring(0, doubleColon);
            String right = candidate.substring(doubleColon + 2);
            int leftCount = countIpv6Groups(left, false);
            int rightCount = countIpv6Groups(right, true);
            return leftCount >= 0 && rightCount >= 0 && (leftCount + rightCount) < 8;
        }
        int count = countIpv6Groups(candidate, true);
        return count == 8;
    }

    private static int countIpv6Groups(String segment, boolean allowTrailingIpv4) {
        if (segment.isEmpty()) {
            return 0;
        }
        String[] parts = segment.split(":", -1);
        int count = 0;
        for (int i = 0; i < parts.length; i++) {
            String part = parts[i];
            boolean isLast = i == parts.length - 1;
            if (isLast && allowTrailingIpv4 && IPV4_LITERAL.matcher(part).matches()) {
                count += 2;
            } else if (HEX_GROUP.matcher(part).matches()) {
                count += 1;
            } else {
                return -1;
            }
        }
        return count;
    }

    private static List<CidrBlock> parseCidrs(String rawCidrs) {
        List<CidrBlock> result = new ArrayList<>();
        if (rawCidrs == null || rawCidrs.isBlank()) {
            return result;
        }
        for (String entry : rawCidrs.split(",")) {
            String trimmed = entry.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            CidrBlock block = CidrBlock.parse(trimmed);
            if (block != null) {
                result.add(block);
            }
        }
        return result;
    }

    private static final class CidrBlock {
        private final byte[] networkBytes;
        private final int prefixLength;

        private CidrBlock(byte[] networkBytes, int prefixLength) {
            this.networkBytes = networkBytes;
            this.prefixLength = prefixLength;
        }

        static CidrBlock parse(String cidr) {
            String[] parts = cidr.split("/", 2);
            InetAddress addr = parseNumericInetAddress(parts[0].trim());
            if (addr == null) {
                return null;
            }
            byte[] bytes = addr.getAddress();
            int maxBits = bytes.length * 8;
            int prefix = maxBits;
            if (parts.length == 2) {
                try {
                    prefix = Integer.parseInt(parts[1].trim());
                } catch (NumberFormatException e) {
                    return null;
                }
                if (prefix < 0 || prefix > maxBits) {
                    return null;
                }
            }
            return new CidrBlock(bytes, prefix);
        }

        boolean matches(InetAddress candidate) {
            byte[] candidateBytes = candidate.getAddress();
            if (candidateBytes.length != networkBytes.length) {
                return false;
            }
            int fullBytes = prefixLength / 8;
            int remainingBits = prefixLength % 8;

            for (int i = 0; i < fullBytes; i++) {
                if (candidateBytes[i] != networkBytes[i]) {
                    return false;
                }
            }
            if (remainingBits > 0) {
                int mask = (0xFF << (8 - remainingBits)) & 0xFF;
                return (candidateBytes[fullBytes] & mask) == (networkBytes[fullBytes] & mask);
            }
            return true;
        }
    }
}
