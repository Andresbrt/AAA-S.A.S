package com.aaasas.inmobiliaria;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.mock.env.MockEnvironment;

import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LocalE2eDatabaseGuardTest {

    private MockEnvironment validLocalEnv() {
        return new MockEnvironment()
                .withProperty("spring.config.import", "")
                .withProperty("spring.profiles.active", "test")
                .withProperty("spring.datasource.url", "jdbc:postgresql://127.0.0.1:15432/test_db")
                .withProperty("spring.datasource.username", "test")
                .withProperty("app.storage.direct-upload-enabled", "false")
                .withProperty("spring.mail.host", "localhost");
    }

    @Test
    @DisplayName("Rechaza URL remota de Supabase antes de abrir cualquier conexión")
    void rejectsRemoteSupabaseUrl() {
        MockEnvironment env = validLocalEnv()
                .withProperty("spring.datasource.url",
                        "jdbc:postgresql://aws-0-us-east-2.pooler.supabase.com:5432/postgres?prepareThreshold=0");

        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(env))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Non-local, multi-host, or invalid JDBC authority");
    }

    @Test
    @DisplayName("Rechaza URL multi-host con destino alternativo remoto y parámetros no permitidos")
    void rejectsMultiHostFailoverAndDisallowedParams() {
        MockEnvironment multiHost = validLocalEnv()
                .withProperty("spring.datasource.url",
                        "jdbc:postgresql://127.0.0.1:15432,remote.supabase.com:5432/test_db");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(multiHost))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("multi-host");

        MockEnvironment badParam = validLocalEnv()
                .withProperty("spring.datasource.url",
                        "jdbc:postgresql://127.0.0.1:15432/test_db?targetServerType=primary");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(badParam))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Disallowed JDBC query parameter");
    }

    @Test
    @DisplayName("Rechaza spring.config.import no vacío (.env) y usuario postgres/pooler")
    void rejectsConfigImportAndProductionUser() {
        MockEnvironment withImport = validLocalEnv()
                .withProperty("spring.config.import", "optional:file:.env[.properties]");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(withImport))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("spring.config.import");

        MockEnvironment prodUser = validLocalEnv()
                .withProperty("spring.datasource.username", "postgres.projectref");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(prodUser))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Production/default PostgreSQL username rejected");
    }

    @Test
    @DisplayName("Rechaza SMTP externo y subida directa habilitada")
    void rejectsExternalMailAndDirectUpload() {
        MockEnvironment envMail = validLocalEnv().withProperty("spring.mail.host", "smtp.gmail.com");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(envMail))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Non-local spring.mail.host");

        MockEnvironment envUpload = validLocalEnv().withProperty("app.storage.direct-upload-enabled", "true");
        assertThatThrownBy(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(envUpload))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("direct-upload-enabled");
    }

    @Test
    @DisplayName("Prueba de inicialización controlada de SpringApplication: aborta antes de crear DataSource o Flyway")
    void controlledSpringInitializationAbortsBeforeDataSourceCreation() {
        CanaryConfig.dataSourceBeanCreated.set(false);

        SpringApplication app = new SpringApplication(CanaryConfig.class);
        app.setWebApplicationType(WebApplicationType.NONE);
        app.addInitializers(new LocalE2eEnvironmentGuard());

        assertThatThrownBy(() -> app.run(
                "--spring.config.import=",
                "--spring.profiles.active=test",
                "--spring.datasource.url=jdbc:postgresql://aws-0-us-east-2.pooler.supabase.com:5432/postgres",
                "--spring.datasource.username=test",
                "--app.storage.direct-upload-enabled=false",
                "--spring.mail.host=localhost"
        ))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Non-local, multi-host, or invalid JDBC authority");

        assertThat(CanaryConfig.dataSourceBeanCreated.get())
                .as("DataSource/Flyway beans must NEVER be instantiated when guard aborts")
                .isFalse();
    }

    @Test
    @DisplayName("Acepta configuración local estrictamente aislada")
    void acceptsIsolatedLocalConfiguration() {
        assertThatCode(() -> LocalE2eEnvironmentGuard.validateEffectiveEnvironment(validLocalEnv()))
                .doesNotThrowAnyException();
    }

    @Configuration
    static class CanaryConfig {
        static final AtomicBoolean dataSourceBeanCreated = new AtomicBoolean(false);

        @Bean
        Object canaryDataSource() {
            dataSourceBeanCreated.set(true);
            throw new AssertionError("DataSource bean MUST NOT be created for remote URL");
        }
    }
}
