package com.aaasas.inmobiliaria.shared.config;

import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Validador fail-fast para el perfil de producción ({@code prod}).
 * Se ejecuta antes de abrir el puerto HTTP para abortar el arranque si falta
 * alguna variable crítica o si contiene valores inseguros de desarrollo/prueba.
 * NUNCA registra ni incluye valores reales de secretos en logs o excepciones.
 */
@Component
@Profile("prod")
public class ProductionSecurityValidator {

    private static final Logger log = LoggerFactory.getLogger(ProductionSecurityValidator.class);

    private static final Pattern CLOUDFLARE_DUMMY_KEY = Pattern.compile("^[123]x0{10,}.*$", Pattern.CASE_INSENSITIVE);
    private static final List<String> JWT_PLACEHOLDERS = List.of(
        "test-secret", "change-me", "changeme", "your-256-bit", "dev-secret"
    );
    private static final Set<String> DUMMY_ADMIN_PASSWORDS = Set.of(
        "testpassword123!", "password", "admin", "admin123", "123456", "12345678", "changeme"
    );

    private final UserRepository userRepository;
    private final String databaseUrl;
    private final String databaseUsername;
    private final String databasePassword;
    private final String jwtSecret;
    private final String mfaEncryptionKey;
    private final String turnstileSecretKey;
    private final String storageProvider;
    private final String supabaseUrl;
    private final String supabaseKey;
    private final String s3Bucket;
    private final String s3AccessKey;
    private final String s3SecretKey;
    private final String corsAllowedOrigins;
    private final String adminEmail;
    private final String adminPassword;
    private final boolean adminSeedRequired;
    private final String smtpHost;
    private final String smtpUsername;
    private final String smtpPassword;

    @Autowired
    public ProductionSecurityValidator(
        UserRepository userRepository,
        @Value("${spring.datasource.url:}") String databaseUrl,
        @Value("${spring.datasource.username:}") String databaseUsername,
        @Value("${spring.datasource.password:}") String databasePassword,
        @Value("${app.jwt.secret:}") String jwtSecret,
        @Value("${app.mfa.encryption-key:}") String mfaEncryptionKey,
        @Value("${app.turnstile.secret-key:}") String turnstileSecretKey,
        @Value("${app.storage.provider:supabase}") String storageProvider,
        @Value("${app.supabase.url:}") String supabaseUrl,
        @Value("${app.supabase.key:}") String supabaseKey,
        @Value("${aws.s3.bucket:}") String s3Bucket,
        @Value("${aws.s3.access-key:}") String s3AccessKey,
        @Value("${aws.s3.secret-key:}") String s3SecretKey,
        @Value("${app.cors.allowed-origins:}") String corsAllowedOrigins,
        @Value("${app.admin.email:}") String adminEmail,
        @Value("${app.admin.password:}") String adminPassword,
        @Value("${app.admin.seed-required:false}") boolean adminSeedRequired,
        @Value("${spring.mail.host:localhost}") String smtpHost,
        @Value("${spring.mail.username:}") String smtpUsername,
        @Value("${spring.mail.password:}") String smtpPassword
    ) {
        this.userRepository = userRepository;
        this.databaseUrl = safe(databaseUrl);
        this.databaseUsername = safe(databaseUsername);
        this.databasePassword = safe(databasePassword);
        this.jwtSecret = safe(jwtSecret);
        this.mfaEncryptionKey = safe(mfaEncryptionKey);
        this.turnstileSecretKey = safe(turnstileSecretKey);
        this.storageProvider = safe(storageProvider);
        this.supabaseUrl = safe(supabaseUrl);
        this.supabaseKey = safe(supabaseKey);
        this.s3Bucket = safe(s3Bucket);
        this.s3AccessKey = safe(s3AccessKey);
        this.s3SecretKey = safe(s3SecretKey);
        this.corsAllowedOrigins = safe(corsAllowedOrigins);
        this.adminEmail = safe(adminEmail);
        this.adminPassword = safe(adminPassword);
        this.adminSeedRequired = adminSeedRequired;
        this.smtpHost = safe(smtpHost);
        this.smtpUsername = safe(smtpUsername);
        this.smtpPassword = safe(smtpPassword);
    }

    @PostConstruct
    public void validate() {
        List<String> errors = new ArrayList<>();

        // 1. Base de datos
        if (databaseUrl.isEmpty() || databaseUrl.toLowerCase(Locale.ROOT).startsWith("jdbc:tc:")) {
            errors.add("DATABASE_URL (debe ser una URL JDBC productiva válida, no Testcontainers)");
        }
        if (databaseUsername.isEmpty()) {
            errors.add("DATABASE_USERNAME (requerido)");
        }
        if (databasePassword.isEmpty()) {
            errors.add("DATABASE_PASSWORD (requerido)");
        }

        // 2. JWT
        if (jwtSecret.isEmpty()) {
            errors.add("JWT_SECRET (requerido)");
        } else {
            byte[] secretBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);
            String lowerJwt = jwtSecret.toLowerCase(Locale.ROOT);
            boolean isPlaceholder = JWT_PLACEHOLDERS.stream().anyMatch(lowerJwt::contains);
            if (secretBytes.length < 32 || isPlaceholder) {
                errors.add("JWT_SECRET (debe tener >= 32 bytes UTF-8 y no usar valores de ejemplo/prueba)");
            }
        }

        // 3. MFA AES-256-GCM key
        if (mfaEncryptionKey.isEmpty()) {
            errors.add("MFA_ENCRYPTION_KEY (requerido)");
        } else {
            try {
                byte[] decoded = Base64.getDecoder().decode(mfaEncryptionKey);
                if (decoded.length != 32 || Arrays.equals(decoded, new byte[32])) {
                    errors.add("MFA_ENCRYPTION_KEY (debe decodificar a 32 bytes Base64 distintos de cero)");
                }
            } catch (IllegalArgumentException ex) {
                errors.add("MFA_ENCRYPTION_KEY (formato Base64 inválido)");
            }
        }

        // 4. Cloudflare Turnstile
        if (turnstileSecretKey.isEmpty()
            || "bypass-test".equalsIgnoreCase(turnstileSecretKey)
            || CLOUDFLARE_DUMMY_KEY.matcher(turnstileSecretKey).matches()) {
            errors.add("TURNSTILE_SECRET_KEY (requerido y no puede ser clave ficticia ni 'bypass-test')");
        }

        // 5. Storage
        if ("supabase".equalsIgnoreCase(storageProvider)) {
            if (supabaseUrl.isEmpty() || !supabaseUrl.toLowerCase(Locale.ROOT).startsWith("https://")) {
                errors.add("SUPABASE_URL (requerido con prefijo https:// para STORAGE_PROVIDER=supabase)");
            }
            if (supabaseKey.isEmpty()) {
                errors.add("SUPABASE_KEY (requerido para STORAGE_PROVIDER=supabase)");
            }
        } else if ("s3".equalsIgnoreCase(storageProvider)) {
            if (s3Bucket.isEmpty()) {
                errors.add("AWS_S3_BUCKET (requerido para STORAGE_PROVIDER=s3)");
            }
            if (s3AccessKey.isEmpty()) {
                errors.add("AWS_S3_ACCESS_KEY (requerido para STORAGE_PROVIDER=s3)");
            }
            if (s3SecretKey.isEmpty()) {
                errors.add("AWS_S3_SECRET_KEY (requerido para STORAGE_PROVIDER=s3)");
            }
        } else {
            errors.add("STORAGE_PROVIDER (valor no soportado; use 'supabase' o 's3')");
        }

        // 6. CORS
        if (corsAllowedOrigins.isEmpty()) {
            errors.add("CORS_ALLOWED_ORIGINS (requerido)");
        } else {
            boolean hasWildcard = Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .anyMatch(origin -> origin.equals("*") || origin.contains("*"));
            if (hasWildcard) {
                errors.add("CORS_ALLOWED_ORIGINS (no se permiten comodines '*' con credenciales)");
            }
        }

        // 7. Bootstrap Admin (solo exigido si la tabla users está vacía o seed-required=true)
        long existingUsers = userRepository.count();
        if (existingUsers == 0 || adminSeedRequired) {
            if (adminEmail.isEmpty()) {
                errors.add("ADMIN_EMAIL (requerido para bootstrap inicial de administrador)");
            }
            if (adminPassword.isEmpty() || DUMMY_ADMIN_PASSWORDS.contains(adminPassword.toLowerCase(Locale.ROOT))) {
                errors.add("ADMIN_PASSWORD (requerido y no puede ser una contraseña de prueba/por defecto)");
            }
        } else if (adminPassword.isEmpty()) {
            log.info("Bootstrap admin omitted post-initial seed (existing users: {}).", existingUsers);
        }

        // 8. SMTP (solo valida si se configuró un servidor SMTP externo distinto de localhost)
        if (!smtpHost.isEmpty() && !"localhost".equalsIgnoreCase(smtpHost)) {
            if (smtpUsername.isEmpty() || "mock".equalsIgnoreCase(smtpUsername)) {
                errors.add("SMTP_USERNAME (requerido y distinto de 'mock' cuando SMTP_HOST está configurado)");
            }
            if (smtpPassword.isEmpty() || "mock".equalsIgnoreCase(smtpPassword)) {
                errors.add("SMTP_PASSWORD (requerido y distinto de 'mock' cuando SMTP_HOST está configurado)");
            }
        }

        if (!errors.isEmpty()) {
            String message = "Configuración de seguridad de producción inválida o incompleta. Variables afectadas: "
                + String.join("; ", errors);
            log.error(message);
            throw new IllegalStateException(message);
        }

        log.info("ProductionSecurityValidator: todas las validaciones de configuración crítica pasaron.");
    }

    private static String safe(String value) {
        return value == null ? "" : value.trim();
    }
}
