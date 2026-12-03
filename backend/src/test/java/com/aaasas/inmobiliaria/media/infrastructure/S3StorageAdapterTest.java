package com.aaasas.inmobiliaria.media.infrastructure;

import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.FileStorageException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.http.AbortableInputStream;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class S3StorageAdapterTest {

    @Mock
    private S3Client s3Client;

    @Mock
    private S3Presigner presigner;

    @Test
    @DisplayName("init configura timeouts explícitos de API y por intento en S3Client")
    void init_configuresExplicitTimeouts() {
        S3StorageAdapter adapter = new S3StorageAdapter();
        ReflectionTestUtils.setField(adapter, "bucket", "aaasas-media");
        ReflectionTestUtils.setField(adapter, "region", "us-east-1");
        ReflectionTestUtils.setField(adapter, "accessKey", "test-access");
        ReflectionTestUtils.setField(adapter, "secretKey", "test-secret");
        ReflectionTestUtils.setField(adapter, "apiCallTimeoutSeconds", 45L);
        ReflectionTestUtils.setField(adapter, "apiCallAttemptTimeoutSeconds", 15L);

        adapter.init();
        try (S3Client created = adapter.getS3Client()) {
            ClientOverrideConfiguration config = created.serviceClientConfiguration().overrideConfiguration();
            assertThat(config.apiCallTimeout()).contains(Duration.ofSeconds(45));
            assertThat(config.apiCallAttemptTimeout()).contains(Duration.ofSeconds(15));
        }
    }

    @Test
    @DisplayName("read mapea NoSuchKeyException y S3Exception 404 a BusinessRuleException UPLOAD_OBJECT_NOT_FOUND")
    void read_maps404ToBusinessRuleException() {
        S3StorageAdapter adapter = new S3StorageAdapter(s3Client, presigner);
        ReflectionTestUtils.setField(adapter, "bucket", "aaasas-media");

        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenThrow(NoSuchKeyException.builder().message("NoSuchKey").statusCode(404).build());

        assertThatThrownBy(() -> adapter.read("pending/123/missing.png", 1024))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> assertThat(((BusinessRuleException) ex).getErrorCode()).isEqualTo("UPLOAD_OBJECT_NOT_FOUND"));

        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenThrow(S3Exception.builder().message("Not Found").statusCode(404).build());

        assertThatThrownBy(() -> adapter.read("pending/123/missing2.png", 1024))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> assertThat(((BusinessRuleException) ex).getErrorCode()).isEqualTo("UPLOAD_OBJECT_NOT_FOUND"));
    }

    @Test
    @DisplayName("read mapea S3Exception 500, errores SDK e IOException a FileStorageException")
    void read_mapsServerAndIoErrorsToFileStorageException() {
        S3StorageAdapter adapter = new S3StorageAdapter(s3Client, presigner);
        ReflectionTestUtils.setField(adapter, "bucket", "aaasas-media");

        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenThrow(S3Exception.builder().message("Internal Error").statusCode(500).build());
        assertThatThrownBy(() -> adapter.read("pending/123/err.png", 1024))
            .isInstanceOf(FileStorageException.class);

        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenThrow(SdkClientException.create("timeout"));
        assertThatThrownBy(() -> adapter.read("pending/123/timeout.png", 1024))
            .isInstanceOf(FileStorageException.class);

        InputStream failingStream = new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("stream broken");
            }
        };
        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenReturn(new ResponseInputStream<>(GetObjectResponse.builder().build(), AbortableInputStream.create(failingStream)));
        assertThatThrownBy(() -> adapter.read("pending/123/broken.png", 1024))
            .isInstanceOf(FileStorageException.class);
    }

    @Test
    @DisplayName("read retorna bytes dentro del límite y rechaza objetos que exceden maxBytes con BusinessRuleException UPLOAD_SIZE_EXCEEDED (422)")
    void read_validatesSizeLimit() {
        S3StorageAdapter adapter = new S3StorageAdapter(s3Client, presigner);
        ReflectionTestUtils.setField(adapter, "bucket", "aaasas-media");

        byte[] payload = "RIFF0000WEBP".getBytes();
        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenReturn(new ResponseInputStream<>(GetObjectResponse.builder().build(), AbortableInputStream.create(new ByteArrayInputStream(payload))));
        assertThat(adapter.read("pending/123/ok.webp", payload.length)).isEqualTo(payload);

        when(s3Client.getObject(any(GetObjectRequest.class)))
            .thenReturn(new ResponseInputStream<>(GetObjectResponse.builder().build(), AbortableInputStream.create(new ByteArrayInputStream(payload))));
        assertThatThrownBy(() -> adapter.read("pending/123/big.webp", 4))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> {
                BusinessRuleException bre = (BusinessRuleException) ex;
                assertThat(bre.getErrorCode()).isEqualTo("UPLOAD_SIZE_EXCEEDED");
                assertThat(bre.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
            })
            .hasMessageContaining("supera el tamaño autorizado");
    }
}
