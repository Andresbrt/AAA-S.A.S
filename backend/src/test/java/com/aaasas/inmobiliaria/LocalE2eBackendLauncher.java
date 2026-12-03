package com.aaasas.inmobiliaria;

import com.aaasas.inmobiliaria.lead.domain.Lead;
import com.aaasas.inmobiliaria.lead.domain.LeadStatus;
import com.aaasas.inmobiliaria.lead.infrastructure.LeadRepository;
import com.aaasas.inmobiliaria.media.api.PresignedUploadResponse;
import com.aaasas.inmobiliaria.media.domain.FileStoragePort;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Map;

/**
 * Isolated local E2E launcher for running the real Spring Boot backend against
 * a disposable PostgreSQL 16 container with an isolated local FileStoragePort
 * (never touches Supabase or production).
 *
 * Lives strictly under src/test/java — never packaged into production artifacts.
 */
public class LocalE2eBackendLauncher {

    public static void main(String[] args) {
        SpringApplication app = new SpringApplication(AaaApplication.class, LocalE2eConfig.class);
        app.addInitializers(new LocalE2eEnvironmentGuard());
        app.setAdditionalProfiles("test");
        // High-precedence CLI arguments override application.yml and OS env vars
        String[] isolatedArgs = new String[] {
                "--spring.config.import=",
                "--spring.profiles.active=test",
                "--app.storage.direct-upload-enabled=false",
                "--spring.mail.host=localhost",
                "--app.cors.allowed-origins=http://127.0.0.1:3005,http://localhost:3005"
        };
        String[] mergedArgs = new String[isolatedArgs.length + args.length];
        System.arraycopy(isolatedArgs, 0, mergedArgs, 0, isolatedArgs.length);
        System.arraycopy(args, 0, mergedArgs, isolatedArgs.length, args.length);

        app.setDefaultProperties(Map.ofEntries(
                Map.entry("server.port", System.getProperty("e2e.port", "18080")),
                Map.entry("server.address", "127.0.0.1"),
                Map.entry("spring.datasource.url", System.getProperty("e2e.db.url", "jdbc:postgresql://127.0.0.1:15432/test_db")),
                Map.entry("spring.datasource.username", System.getProperty("e2e.db.user", "test")),
                Map.entry("spring.datasource.password", System.getProperty("e2e.db.pass", "test")),
                Map.entry("app.jwt.secret", System.getProperty("e2e.jwt.secret", "e2e-real-stack-jwt-secret-key-min-32-chars!!")),
                Map.entry("app.cors.allowed-origins", "http://127.0.0.1:3005,http://localhost:3005"),
                Map.entry("aws.s3.access-key", "test-key"),
                Map.entry("aws.s3.secret-key", "test-secret"),
                Map.entry("aws.s3.bucket", "test-bucket"),
                Map.entry("aws.s3.region", "us-east-1")
        ));
        app.run(mergedArgs);
    }

    @TestConfiguration
    static class LocalE2eConfig {

        @Bean
        Path localE2eStorageRoot() throws IOException {
            String configured = System.getProperty("e2e.storage.dir",
                    Path.of(System.getProperty("java.io.tmpdir"), "grupo-aaa-local-e2e-storage").toString());
            Path root = Path.of(configured).toAbsolutePath().normalize();
            Files.createDirectories(root);
            return root;
        }

        @Bean
        @Primary
        FileStoragePort isolatedLocalFileStoragePort(Path localE2eStorageRoot) {
            return new FileStoragePort() {
                @Override
                public String upload(String key, InputStream inputStream, long contentLength, String contentType) {
                    try {
                        Path target = localE2eStorageRoot.resolve(key).normalize();
                        if (!target.startsWith(localE2eStorageRoot)) {
                            throw new IllegalArgumentException("Invalid key path");
                        }
                        Files.createDirectories(target.getParent());
                        Files.copy(inputStream, target, StandardCopyOption.REPLACE_EXISTING);
                        return getPublicUrl(key);
                    } catch (IOException e) {
                        throw new RuntimeException("Error writing isolated test file: " + key, e);
                    }
                }

                @Override
                public void delete(String key) {
                    try {
                        Path target = localE2eStorageRoot.resolve(key).normalize();
                        if (target.startsWith(localE2eStorageRoot)) {
                            Files.deleteIfExists(target);
                        }
                    } catch (IOException ignored) {
                    }
                }

                @Override
                public byte[] read(String key, long maxBytes) {
                    try {
                        Path target = localE2eStorageRoot.resolve(key).normalize();
                        if (!target.startsWith(localE2eStorageRoot)) {
                            throw new IllegalArgumentException("Invalid key path");
                        }
                        return Files.readAllBytes(target);
                    } catch (IOException e) {
                        throw new RuntimeException("Error reading isolated test file: " + key, e);
                    }
                }

                @Override
                public String getPublicUrl(String key) {
                    return "http://127.0.0.1:8080/api/v1/public/local-storage/" + key;
                }

                @Override
                public String getPresignedUrl(String key, int expirationMinutes) {
                    return getPublicUrl(key);
                }

                @Override
                public PresignedUploadResponse createPresignedUploadUrl(String key, String contentType, int expirationMinutes) {
                    throw new UnsupportedOperationException("Direct upload disabled in local E2E");
                }
            };
        }

        @Bean
        OncePerRequestFilter legacyE2eStorageUrlRewriteFilter() {
            return new OncePerRequestFilter() {
                @Override
                protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
                        throws ServletException, IOException {
                    ContentCachingResponseWrapper wrapped = new ContentCachingResponseWrapper(response);
                    filterChain.doFilter(request, wrapped);
                    String contentType = wrapped.getContentType();
                    if (contentType != null && contentType.contains("application/json")) {
                        String body = new String(wrapped.getContentAsByteArray(), StandardCharsets.UTF_8);
                        if (body.contains("https://storage.e2e.local/")) {
                            String rewritten = body.replace(
                                    "https://storage.e2e.local/",
                                    "http://127.0.0.1:8080/api/v1/public/local-storage/");
                            byte[] out = rewritten.getBytes(StandardCharsets.UTF_8);
                            wrapped.resetBuffer();
                            response.setContentLength(out.length);
                            response.getOutputStream().write(out);
                            return;
                        }
                    }
                    wrapped.copyBodyToResponse();
                }
            };
        }

        @RestController
        static class LocalE2eStorageController {
            private final Path root;

            LocalE2eStorageController(Path localE2eStorageRoot) {
                this.root = localE2eStorageRoot;
            }

            @GetMapping("/api/v1/public/local-e2e-status")
            Map<String, Object> localE2eStatus() {
                return Map.of(
                        "isolatedLocalE2e", true,
                        "storage", "temporary-local"
                );
            }

            @GetMapping("/api/v1/public/local-storage/**")
            ResponseEntity<Resource> serveLocalFile(HttpServletRequest request) throws IOException {
                String prefix = "/api/v1/public/local-storage/";
                String uri = request.getRequestURI();
                if (!uri.startsWith(prefix)) {
                    return ResponseEntity.notFound().build();
                }
                String key = uri.substring(prefix.length());
                Path target = root.resolve(key).normalize();
                if (!target.startsWith(root) || !Files.isRegularFile(target)) {
                    // Read-only fallback to previous local temp directories without deleting/moving original files
                    Path tmpBase = Path.of(System.getProperty("java.io.tmpdir"));
                    target = null;
                    try (var stream = Files.list(tmpBase)) {
                        for (Path dir : stream.filter(p -> p.getFileName().toString().startsWith("grupo-aaa-e2e-storage-")).toList()) {
                            Path candidate = dir.resolve(key).normalize();
                            if (candidate.startsWith(dir) && Files.isRegularFile(candidate)) {
                                target = candidate;
                                break;
                            }
                        }
                    }
                    if (target == null) {
                        return ResponseEntity.notFound().build();
                    }
                }
                String probe = Files.probeContentType(target);
                MediaType mediaType = probe != null ? MediaType.parseMediaType(probe) : MediaType.APPLICATION_OCTET_STREAM;
                return ResponseEntity.ok()
                        .contentType(mediaType)
                        .body(new ByteArrayResource(Files.readAllBytes(target)));
            }
        }

        @Bean
        CommandLineRunner seedLocalE2eData(
                UserRepository userRepository,
                LeadRepository leadRepository,
                PasswordEncoder passwordEncoder
        ) {
            return args -> {
                if (userRepository.findAll().stream().noneMatch(u -> "admin@e2e.local".equalsIgnoreCase(u.getEmail()))) {
                    userRepository.save(User.builder()
                            .name("Admin E2E Local")
                            .email("admin@e2e.local")
                            .password(passwordEncoder.encode("AdminPass123!"))
                            .role(Role.ADMIN)
                            .active(true)
                            .build());
                }
                if (leadRepository.findAll().stream().noneMatch(l -> "lead.e2e@example.com".equals(l.getEmail()))) {
                    leadRepository.save(Lead.builder()
                            .fullName("Lead E2E Real")
                            .email("lead.e2e@example.com")
                            .phone("3001234567")
                            .message("Interesado en lote de prueba E2E")
                            .status(LeadStatus.NUEVO)
                            .build());
                }
            };
        }
    }
}
