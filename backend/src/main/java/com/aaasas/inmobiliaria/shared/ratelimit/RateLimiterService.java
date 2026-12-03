package com.aaasas.inmobiliaria.shared.ratelimit;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;

/**
 * Servicio de limitación de peticiones en memoria (Bucket4j + Caffeine).
 * <p>
 * Los cachés están acotados por tamaño máximo ({@code maximumSize}) y expiración
 * por inactividad ({@code expireAfterAccess}) para evitar crecimiento ilimitado en memoria.
 * Limitación operativa: el estado es local por instancia JVM (se reinicia en despliegues
 * y no se comparte entre múltiples réplicas).
 */
@Service
public class RateLimiterService {

    public record RateLimitResult(boolean allowed, long retryAfterSeconds) {}

    private record LimitSpec(int capacity, int refillTokens, int refillSeconds) {}

    private final Cache<String, Bucket> loginBuckets;
    private final Cache<String, Bucket> mfaBuckets;
    private final Cache<String, Bucket> refreshBuckets;
    private final Cache<String, Bucket> logoutBuckets;
    private final Cache<String, Bucket> changePasswordBuckets;
    private final Cache<String, Bucket> leadBuckets;
    private final Cache<String, Bucket> brochureBuckets;

    private final LimitSpec loginSpec;
    private final LimitSpec mfaSpec;
    private final LimitSpec refreshSpec;
    private final LimitSpec logoutSpec;
    private final LimitSpec changePasswordSpec;
    private final LimitSpec leadSpec;
    private final LimitSpec brochureSpec;

    /** Constructor de compatibilidad para pruebas unitarias simples (3 buckets base). */
    public RateLimiterService(
        int loginCapacity, int loginRefillTokens, int loginRefillSeconds,
        int leadCapacity, int leadRefillTokens, int leadRefillSeconds,
        int brochureCapacity, int brochureRefillTokens, int brochureRefillSeconds
    ) {
        this(
            10_000L, 15L,
            loginCapacity, loginRefillTokens, loginRefillSeconds,
            loginCapacity, loginRefillTokens, loginRefillSeconds,
            Math.max(loginCapacity * 3, 30), Math.max(loginRefillTokens * 3, 30), loginRefillSeconds,
            Math.max(loginCapacity * 2, 20), Math.max(loginRefillTokens * 2, 20), loginRefillSeconds,
            Math.min(loginCapacity, 5), Math.min(loginRefillTokens, 5), loginRefillSeconds,
            leadCapacity, leadRefillTokens, leadRefillSeconds,
            brochureCapacity, brochureRefillTokens, brochureRefillSeconds
        );
    }

    @Autowired
    public RateLimiterService(
        @Value("${app.rate-limit.cache.max-size:10000}") long cacheMaxSize,
        @Value("${app.rate-limit.cache.expire-after-access-minutes:15}") long cacheTtlMinutes,
        @Value("${app.rate-limit.login.capacity:10}") int loginCapacity,
        @Value("${app.rate-limit.login.refill-tokens:10}") int loginRefillTokens,
        @Value("${app.rate-limit.login.refill-duration-seconds:60}") int loginRefillSeconds,
        @Value("${app.rate-limit.mfa.capacity:10}") int mfaCapacity,
        @Value("${app.rate-limit.mfa.refill-tokens:10}") int mfaRefillTokens,
        @Value("${app.rate-limit.mfa.refill-duration-seconds:60}") int mfaRefillSeconds,
        @Value("${app.rate-limit.refresh.capacity:30}") int refreshCapacity,
        @Value("${app.rate-limit.refresh.refill-tokens:30}") int refreshRefillTokens,
        @Value("${app.rate-limit.refresh.refill-duration-seconds:60}") int refreshRefillSeconds,
        @Value("${app.rate-limit.logout.capacity:20}") int logoutCapacity,
        @Value("${app.rate-limit.logout.refill-tokens:20}") int logoutRefillTokens,
        @Value("${app.rate-limit.logout.refill-duration-seconds:60}") int logoutRefillSeconds,
        @Value("${app.rate-limit.change-password.capacity:5}") int changePasswordCapacity,
        @Value("${app.rate-limit.change-password.refill-tokens:5}") int changePasswordRefillTokens,
        @Value("${app.rate-limit.change-password.refill-duration-seconds:60}") int changePasswordRefillSeconds,
        @Value("${app.rate-limit.lead.capacity:5}") int leadCapacity,
        @Value("${app.rate-limit.lead.refill-tokens:5}") int leadRefillTokens,
        @Value("${app.rate-limit.lead.refill-duration-seconds:60}") int leadRefillSeconds,
        @Value("${app.rate-limit.brochure.capacity:5}") int brochureCapacity,
        @Value("${app.rate-limit.brochure.refill-tokens:5}") int brochureRefillTokens,
        @Value("${app.rate-limit.brochure.refill-duration-seconds:60}") int brochureRefillSeconds
    ) {
        long boundedSize = Math.max(1L, cacheMaxSize);
        long boundedTtl = Math.max(1L, cacheTtlMinutes);

        this.loginBuckets = buildCache(boundedSize, boundedTtl);
        this.mfaBuckets = buildCache(boundedSize, boundedTtl);
        this.refreshBuckets = buildCache(boundedSize, boundedTtl);
        this.logoutBuckets = buildCache(boundedSize, boundedTtl);
        this.changePasswordBuckets = buildCache(boundedSize, boundedTtl);
        this.leadBuckets = buildCache(boundedSize, boundedTtl);
        this.brochureBuckets = buildCache(boundedSize, boundedTtl);

        this.loginSpec = new LimitSpec(loginCapacity, loginRefillTokens, loginRefillSeconds);
        this.mfaSpec = new LimitSpec(mfaCapacity, mfaRefillTokens, mfaRefillSeconds);
        this.refreshSpec = new LimitSpec(refreshCapacity, refreshRefillTokens, refreshRefillSeconds);
        this.logoutSpec = new LimitSpec(logoutCapacity, logoutRefillTokens, logoutRefillSeconds);
        this.changePasswordSpec = new LimitSpec(changePasswordCapacity, changePasswordRefillTokens, changePasswordRefillSeconds);
        this.leadSpec = new LimitSpec(leadCapacity, leadRefillTokens, leadRefillSeconds);
        this.brochureSpec = new LimitSpec(brochureCapacity, brochureRefillTokens, brochureRefillSeconds);
    }

    public boolean tryConsumeLogin(String ip) {
        return tryConsumeLoginWithResult(ip).allowed();
    }

    public RateLimitResult tryConsumeLoginWithResult(String ip) {
        return consume(loginBuckets, ip, loginSpec);
    }

    public RateLimitResult tryConsumeMfaWithResult(String ip) {
        return consume(mfaBuckets, ip, mfaSpec);
    }

    public RateLimitResult tryConsumeRefreshWithResult(String ip) {
        return consume(refreshBuckets, ip, refreshSpec);
    }

    public RateLimitResult tryConsumeLogoutWithResult(String ip) {
        return consume(logoutBuckets, ip, logoutSpec);
    }

    public RateLimitResult tryConsumeChangePasswordWithResult(String ip) {
        return consume(changePasswordBuckets, ip, changePasswordSpec);
    }

    public boolean tryConsumeLead(String ip) {
        return tryConsumeLeadWithResult(ip).allowed();
    }

    public RateLimitResult tryConsumeLeadWithResult(String ip) {
        return consume(leadBuckets, ip, leadSpec);
    }

    public boolean tryConsumeBrochure(String ip) {
        return tryConsumeBrochureWithResult(ip).allowed();
    }

    public RateLimitResult tryConsumeBrochureWithResult(String ip) {
        return consume(brochureBuckets, ip, brochureSpec);
    }

    long estimatedLoginBucketCount() {
        loginBuckets.cleanUp();
        return loginBuckets.estimatedSize();
    }

    private RateLimitResult consume(Cache<String, Bucket> cache, String key, LimitSpec spec) {
        String safeKey = (key == null || key.isBlank()) ? "unknown" : key;
        Bucket bucket = cache.get(safeKey, k -> buildBucket(spec));
        ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            return new RateLimitResult(true, 0L);
        }
        long waitSeconds = Math.max(1L, (long) Math.ceil(probe.getNanosToWaitForRefill() / 1_000_000_000.0));
        return new RateLimitResult(false, waitSeconds);
    }

    private static Cache<String, Bucket> buildCache(long maxSize, long ttlMinutes) {
        return Caffeine.newBuilder()
            .maximumSize(maxSize)
            .expireAfterAccess(Duration.ofMinutes(ttlMinutes))
            .build();
    }

    private static Bucket buildBucket(LimitSpec spec) {
        Bandwidth limit = Bandwidth.builder()
            .capacity(spec.capacity())
            .refillGreedy(spec.refillTokens(), Duration.ofSeconds(spec.refillSeconds()))
            .build();
        return Bucket.builder().addLimit(limit).build();
    }
}
