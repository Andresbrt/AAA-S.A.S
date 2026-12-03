package com.aaasas.inmobiliaria.media.infrastructure;

import com.aaasas.inmobiliaria.media.domain.FileStoragePort;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.FileStorageException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import jakarta.annotation.PostConstruct;
import java.io.InputStream;
import java.time.Duration;

@Component
@ConditionalOnProperty(name = "app.storage.provider", havingValue = "s3")
public class S3StorageAdapter implements FileStoragePort {

    private static final Logger log = LoggerFactory.getLogger(S3StorageAdapter.class);
    static final Duration DEFAULT_API_CALL_TIMEOUT = Duration.ofSeconds(60);
    static final Duration DEFAULT_API_CALL_ATTEMPT_TIMEOUT = Duration.ofSeconds(30);

    @Value("${aws.s3.bucket:aaasas-media}")
    private String bucket = "aaasas-media";

    @Value("${aws.s3.region:us-east-1}")
    private String region = "us-east-1";

    @Value("${aws.s3.access-key:}")
    private String accessKey = "";

    @Value("${aws.s3.secret-key:}")
    private String secretKey = "";

    @Value("${aws.s3.api-call-timeout-seconds:60}")
    private long apiCallTimeoutSeconds = 60;

    @Value("${aws.s3.api-call-attempt-timeout-seconds:30}")
    private long apiCallAttemptTimeoutSeconds = 30;

    private S3Client s3Client;
    private S3Presigner presigner;

    @Autowired
    public S3StorageAdapter() {
    }

    S3StorageAdapter(S3Client s3Client, S3Presigner presigner) {
        this.s3Client = s3Client;
        this.presigner = presigner;
    }

    @PostConstruct
    public void init() {
        var credentials = StaticCredentialsProvider.create(
            AwsBasicCredentials.create(accessKey, secretKey)
        );
        ClientOverrideConfiguration overrideConfig = ClientOverrideConfiguration.builder()
            .apiCallTimeout(Duration.ofSeconds(apiCallTimeoutSeconds > 0 ? apiCallTimeoutSeconds : DEFAULT_API_CALL_TIMEOUT.toSeconds()))
            .apiCallAttemptTimeout(Duration.ofSeconds(apiCallAttemptTimeoutSeconds > 0 ? apiCallAttemptTimeoutSeconds : DEFAULT_API_CALL_ATTEMPT_TIMEOUT.toSeconds()))
            .build();
        this.s3Client = S3Client.builder()
            .region(Region.of(region))
            .credentialsProvider(credentials)
            .overrideConfiguration(overrideConfig)
            .build();
        this.presigner = S3Presigner.builder()
            .region(Region.of(region))
            .credentialsProvider(credentials)
            .build();
        log.info("S3 Storage Adapter initialized for bucket: {} (apiCallTimeout={}s, attemptTimeout={}s)",
            bucket, apiCallTimeoutSeconds, apiCallAttemptTimeoutSeconds);
    }

    S3Client getS3Client() {
        return s3Client;
    }

    @Value("${app.storage.staging-bucket:}")
    private String stagingBucket;

    private String bucketFor(String key) {
        return key.startsWith("pending/")
            ? (stagingBucket == null || stagingBucket.isBlank() ? bucket + "-pending" : stagingBucket)
            : bucket;
    }

    @Override
    public String upload(String key, InputStream inputStream, long contentLength, String contentType) {
        try {
            PutObjectRequest putRequest = PutObjectRequest.builder()
                .bucket(bucketFor(key))
                .key(key)
                .contentType(contentType)
                .build();

            s3Client.putObject(putRequest, RequestBody.fromInputStream(inputStream, contentLength));
            return getPublicUrl(key);
        } catch (Exception e) {
            throw new FileStorageException("Error uploading file to S3: " + key, e);
        }
    }

    @Override
    public byte[] read(String key, long maxBytes) {
        try (var stream = s3Client.getObject(GetObjectRequest.builder().bucket(bucketFor(key)).key(key).build())) {
            byte[] bytes = stream.readNBytes(Math.toIntExact(maxBytes + 1));
            if (bytes.length > maxBytes) {
                throw new BusinessRuleException(
                    "El archivo almacenado supera el tamaño autorizado.",
                    "UPLOAD_SIZE_EXCEEDED"
                );
            }
            return bytes;
        } catch (NoSuchKeyException e) {
            throw new BusinessRuleException(
                "El archivo temporal no existe en el almacenamiento.",
                "UPLOAD_OBJECT_NOT_FOUND"
            );
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {
                throw new BusinessRuleException(
                    "El archivo temporal no existe en el almacenamiento.",
                    "UPLOAD_OBJECT_NOT_FOUND"
                );
            }
            throw new FileStorageException("No se pudo leer el archivo almacenado en S3: " + key, e);
        } catch (SdkException | java.io.IOException e) {
            throw new FileStorageException("No se pudo verificar el archivo almacenado", e);
        }
    }

    @Override
    public void delete(String key) {
        try {
            s3Client.deleteObject(DeleteObjectRequest.builder().bucket(bucketFor(key)).key(key).build());
        } catch (Exception e) {
            throw new FileStorageException("Error deleting file from S3: " + key, e);
        }
    }

    @Override
    public String getPublicUrl(String key) {
        if (key.startsWith("pending/")) return "";
        return String.format("https://%s.s3.%s.amazonaws.com/%s", bucket, region, key);
    }

    @Override
    public String getPresignedUrl(String key, int expirationMinutes) {
        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
            .signatureDuration(Duration.ofMinutes(expirationMinutes))
            .getObjectRequest(r -> r.bucket(bucketFor(key)).key(key))
            .build();
        return presigner.presignGetObject(presignRequest).url().toString();
    }

    @Override
    public com.aaasas.inmobiliaria.media.api.PresignedUploadResponse createPresignedUploadUrl(String key, String contentType, int expirationMinutes) {
        try {
            PutObjectRequest objectRequest = PutObjectRequest.builder()
                .bucket(bucketFor(key))
                .key(key)
                .contentType(contentType)
                .build();

            PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(expirationMinutes))
                .putObjectRequest(objectRequest)
                .build();

            software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest presigned = presigner.presignPutObject(presignRequest);
            String uploadUrl = presigned.url().toString();
            String publicUrl = getPublicUrl(key);

            log.info("Generated S3 presigned upload URL for key: {}", key);
            return new com.aaasas.inmobiliaria.media.api.PresignedUploadResponse(
                key,
                uploadUrl,
                publicUrl,
                "PUT",
                java.util.Map.of("Content-Type", contentType)
            );
        } catch (Exception e) {
            log.error("Error al generar URL firmada de S3 para {}: {}", key, e.getMessage(), e);
            throw new FileStorageException("No fue posible generar la URL de subida directa en S3: " + e.getMessage(), e);
        }
    }
}

