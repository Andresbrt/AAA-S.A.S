package com.aaasas.inmobiliaria;

import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;

import java.util.Arrays;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Hard safety guard for local E2E runs.
 * Executes as an ApplicationContextInitializer AFTER Spring resolves all property sources
 * (OS env vars, .env, application*.yml, JVM -D properties, CLI args) and BEFORE any
 * DataSource, HikariCP pool, or Flyway bean is instantiated.
 */
public class LocalE2eEnvironmentGuard implements ApplicationContextInitializer<ConfigurableApplicationContext> {

    private static final Pattern STRICT_LOCAL_AUTHORITY = Pattern.compile("^(127\\.0\\.0\\.1|localhost)(:\\d{1,5})?$");
    private static final Pattern STRICT_DB_NAME = Pattern.compile("^[a-zA-Z0-9_-]+$");
    private static final Set<String> ALLOWED_JDBC_PARAMS = Set.of("loggerLevel", "currentSchema", "sslmode");

    @Override
    public void initialize(ConfigurableApplicationContext applicationContext) {
        validateEffectiveEnvironment(applicationContext.getEnvironment());
    }

    public static void validateEffectiveEnvironment(Environment env) {
        String configImport = env.getProperty("spring.config.import", "").trim();
        if (!configImport.isEmpty()) {
            throw new IllegalStateException(
                    "ABORTED: spring.config.import must be empty in isolated local E2E (blocks .env/external imports).");
        }

        boolean hasTestProfile = Arrays.stream(env.getActiveProfiles()).anyMatch("test"::equals)
                || Arrays.stream(env.getProperty("spring.profiles.active", "").split(","))
                .map(String::trim)
                .anyMatch("test"::equals);
        if (!hasTestProfile) {
            throw new IllegalStateException("ABORTED: Local E2E requires active profile 'test'.");
        }

        validateStrictLocalJdbcUrl(env.getProperty("spring.datasource.url", "").trim());

        String dbUser = env.getProperty("spring.datasource.username", "").trim();
        if (dbUser.isEmpty() || dbUser.equalsIgnoreCase("postgres") || dbUser.toLowerCase().startsWith("postgres.")) {
            throw new IllegalStateException(
                    "ABORTED: Production/default PostgreSQL username rejected; use a disposable test username.");
        }

        boolean directUploadEnabled = Boolean.parseBoolean(
                env.getProperty("app.storage.direct-upload-enabled", "true"));
        if (directUploadEnabled) {
            throw new IllegalStateException(
                    "ABORTED: app.storage.direct-upload-enabled must be false in isolated local E2E.");
        }

        String mailHost = env.getProperty("spring.mail.host", "localhost").trim();
        if (!mailHost.equals("localhost") && !mailHost.equals("127.0.0.1")) {
            throw new IllegalStateException(
                    "ABORTED: Non-local spring.mail.host rejected in isolated local E2E.");
        }
    }

    static void validateStrictLocalJdbcUrl(String jdbcUrl) {
        if (jdbcUrl.isEmpty() || !jdbcUrl.startsWith("jdbc:postgresql://")) {
            throw new IllegalStateException(
                    "ABORTED: spring.datasource.url must use jdbc:postgresql:// targeting localhost/127.0.0.1.");
        }

        String remainder = jdbcUrl.substring("jdbc:postgresql://".length());
        int slashIdx = remainder.indexOf('/');
        if (slashIdx <= 0) {
            throw new IllegalStateException("ABORTED: Malformed JDBC URL (missing database path).");
        }

        String authority = remainder.substring(0, slashIdx);
        // Reject multi-host failover (comma) and embedded credentials (@)
        if (authority.contains(",") || authority.contains("@") || !STRICT_LOCAL_AUTHORITY.matcher(authority).matches()) {
            throw new IllegalStateException(
                    "ABORTED: Non-local, multi-host, or invalid JDBC authority rejected before any DB connection.");
        }

        String pathAndQuery = remainder.substring(slashIdx + 1);
        String dbName = pathAndQuery;
        String query = "";
        int qIdx = pathAndQuery.indexOf('?');
        if (qIdx >= 0) {
            dbName = pathAndQuery.substring(0, qIdx);
            query = pathAndQuery.substring(qIdx + 1);
        }

        if (!STRICT_DB_NAME.matcher(dbName).matches()) {
            throw new IllegalStateException("ABORTED: Invalid database name in JDBC URL.");
        }

        if (!query.isEmpty()) {
            for (String param : query.split("&")) {
                if (param.isEmpty()) continue;
                int eq = param.indexOf('=');
                String key = eq >= 0 ? param.substring(0, eq) : param;
                String val = eq >= 0 ? param.substring(eq + 1) : "";
                if (!ALLOWED_JDBC_PARAMS.contains(key)) {
                    throw new IllegalStateException(
                            "ABORTED: Disallowed JDBC query parameter '" + key + "' in isolated local E2E.");
                }
                if ("sslmode".equals(key) && !"disable".equals(val)) {
                    throw new IllegalStateException(
                            "ABORTED: Only sslmode=disable is permitted for local disposable PostgreSQL.");
                }
            }
        }
    }
}
