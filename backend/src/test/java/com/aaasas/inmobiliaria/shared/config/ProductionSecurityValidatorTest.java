package com.aaasas.inmobiliaria.shared.config;

import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProductionSecurityValidatorTest {

    private static final String VALID_MFA_KEY = Base64.getEncoder().encodeToString(
        new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32}
    );
    private static final String VALID_JWT_SECRET = "prod-signing-secret-with-more-than-32-utf8-bytes-xyz-987654";

    @Mock
    private UserRepository userRepository;

    private ProductionSecurityValidator validatorWith(
        String dbUrl,
        String dbUser,
        String dbPass,
        String jwtSecret,
        String mfaKey,
        String turnstileKey,
        String storageProvider,
        String supabaseUrl,
        String supabaseKey,
        String s3Bucket,
        String s3Access,
        String s3Secret,
        String corsOrigins,
        String adminEmail,
        String adminPass,
        boolean seedRequired,
        String smtpHost,
        String smtpUser,
        String smtpPass
    ) {
        return new ProductionSecurityValidator(
            userRepository,
            dbUrl, dbUser, dbPass,
            jwtSecret, mfaKey, turnstileKey,
            storageProvider, supabaseUrl, supabaseKey,
            s3Bucket, s3Access, s3Secret,
            corsOrigins,
            adminEmail, adminPass, seedRequired,
            smtpHost, smtpUser, smtpPass
        );
    }

    private ProductionSecurityValidator validSupabaseConfig(long userCount, String adminPass, boolean seedRequired) {
        when(userRepository.count()).thenReturn(userCount);
        return validatorWith(
            "jdbc:postgresql://aws-0-us-east-2.pooler.supabase.com:5432/postgres",
            "postgres.project",
            "real-prod-db-password",
            VALID_JWT_SECRET,
            VALID_MFA_KEY,
            "0x4AAAAAAA_real_turnstile_secret",
            "supabase",
            "https://project.supabase.co",
            "sb_secret_prod_key",
            "", "", "",
            "https://aaa-s-a-s.onrender.com",
            "admin@aaasas.com",
            adminPass,
            seedRequired,
            "localhost", "", ""
        );
    }

    @Test
    @DisplayName("Valid production configuration passes without throwing")
    void validate_validConfig_passes() {
        ProductionSecurityValidator validator = validSupabaseConfig(0L, "Str0ng!Admin#Prod2026", false);
        assertThatNoException().isThrownBy(validator::validate);
    }

    @Test
    @DisplayName("Post-bootstrap production startup allows omitted ADMIN_PASSWORD when users already exist")
    void validate_existingUsers_allowsBlankAdminPassword() {
        ProductionSecurityValidator validator = validSupabaseConfig(2L, "", false);
        assertThatNoException().isThrownBy(validator::validate);
    }

    @Test
    @DisplayName("Initial bootstrap (empty users table) rejects blank or dummy ADMIN_PASSWORD")
    void validate_emptyUsers_rejectsDummyAdminPassword() {
        ProductionSecurityValidator validator = validSupabaseConfig(0L, "TestPassword123!", false);
        assertThatThrownBy(validator::validate)
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("ADMIN_PASSWORD")
            .hasMessageNotContaining("TestPassword123!");
    }

    @Test
    @DisplayName("Rejects Testcontainers JDBC URL, short JWT, all-zero MFA key, dummy Turnstile, wildcard CORS, and blank Supabase key without leaking values")
    void validate_invalidSecrets_throwsWithVariableNamesOnly() {
        when(userRepository.count()).thenReturn(0L);
        String shortJwt = "short-secret-value";
        String zeroMfa = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
        String dummyTurnstile = "1x0000000000000000000000000000000AA";
        String realDbPass = "super-secret-db-pass-999";

        ProductionSecurityValidator validator = validatorWith(
            "jdbc:tc:postgresql:16-alpine:///test_db",
            "",
            realDbPass,
            shortJwt,
            zeroMfa,
            dummyTurnstile,
            "supabase",
            "http://insecure.supabase.co",
            "",
            "", "", "",
            "*",
            "",
            "",
            false,
            "smtp.resend.com", "mock", "mock"
        );

        assertThatThrownBy(validator::validate)
            .isInstanceOf(IllegalStateException.class)
            .satisfies(ex -> {
                String msg = ex.getMessage();
                assertThat(msg).contains(
                    "DATABASE_URL",
                    "DATABASE_USERNAME",
                    "JWT_SECRET",
                    "MFA_ENCRYPTION_KEY",
                    "TURNSTILE_SECRET_KEY",
                    "SUPABASE_URL",
                    "SUPABASE_KEY",
                    "CORS_ALLOWED_ORIGINS",
                    "ADMIN_EMAIL",
                    "ADMIN_PASSWORD",
                    "SMTP_USERNAME",
                    "SMTP_PASSWORD"
                );
                assertThat(msg).doesNotContain(shortJwt, zeroMfa, dummyTurnstile, realDbPass);
            });
    }

    @Test
    @DisplayName("Validates S3 configuration when STORAGE_PROVIDER=s3")
    void validate_s3MissingCredentials_fails() {
        when(userRepository.count()).thenReturn(1L);
        ProductionSecurityValidator validator = validatorWith(
            "jdbc:postgresql://db.example.com:5432/prod",
            "postgres",
            "real-db-password",
            VALID_JWT_SECRET,
            VALID_MFA_KEY,
            "0x4AAAAAAA_real_turnstile_secret",
            "s3",
            "", "",
            "", "", "",
            "https://aaa-s-a-s.onrender.com",
            "admin@aaasas.com", "", false,
            "localhost", "", ""
        );

        assertThatThrownBy(validator::validate)
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("AWS_S3_BUCKET")
            .hasMessageContaining("AWS_S3_ACCESS_KEY")
            .hasMessageContaining("AWS_S3_SECRET_KEY");
    }
}
