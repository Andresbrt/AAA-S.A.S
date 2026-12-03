package com.aaasas.inmobiliaria.shared.ratelimit;

import com.aaasas.inmobiliaria.shared.exception.RateLimitExceededException;
import com.aaasas.inmobiliaria.shared.ratelimit.RateLimiterService.RateLimitResult;
import com.aaasas.inmobiliaria.shared.security.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.regex.Pattern;

@Component
@RequiredArgsConstructor
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(RateLimitInterceptor.class);
    private static final Pattern PUBLIC_BROCHURE_PATH = Pattern.compile("^/api/v1/public/projects/[^/]+/brochure$");

    private final RateLimiterService rateLimiterService;
    private final ClientIpResolver clientIpResolver;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String clientIp = clientIpResolver.resolve(request);
        String path = normalizePath(request);
        String method = request.getMethod();

        if ("POST".equalsIgnoreCase(method)) {
            switch (path) {
                case "/api/v1/auth/login" -> enforce(rateLimiterService.tryConsumeLoginWithResult(clientIp), "auth/login", clientIp);
                case "/api/v1/auth/mfa/verify" -> enforce(rateLimiterService.tryConsumeMfaWithResult(clientIp), "auth/mfa/verify", clientIp);
                case "/api/v1/auth/refresh" -> enforce(rateLimiterService.tryConsumeRefreshWithResult(clientIp), "auth/refresh", clientIp);
                case "/api/v1/auth/logout" -> enforce(rateLimiterService.tryConsumeLogoutWithResult(clientIp), "auth/logout", clientIp);
                case "/api/v1/auth/change-password" -> enforce(rateLimiterService.tryConsumeChangePasswordWithResult(clientIp), "auth/change-password", clientIp);
                case "/api/v1/public/leads" -> enforce(rateLimiterService.tryConsumeLeadWithResult(clientIp), "public/leads", clientIp);
                default -> { }
            }
        } else if ("GET".equalsIgnoreCase(method) && PUBLIC_BROCHURE_PATH.matcher(path).matches()) {
            enforce(rateLimiterService.tryConsumeBrochureWithResult(clientIp), "public/projects/brochure", clientIp);
        }

        return true;
    }

    private static void enforce(RateLimitResult result, String endpoint, String clientIp) {
        if (!result.allowed()) {
            log.warn("Rate limit exceeded for {} from IP: {} (retryAfter={}s)", endpoint, clientIp, result.retryAfterSeconds());
            throw new RateLimitExceededException(result.retryAfterSeconds());
        }
    }

    private static String normalizePath(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null) {
            return "";
        }
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
            uri = uri.substring(contextPath.length());
        }
        return uri;
    }
}
