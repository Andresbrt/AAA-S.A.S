package com.aaasas.inmobiliaria.media.infrastructure;

import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.FileStorageException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class SupabaseStorageAdapterTest {

    private SupabaseStorageAdapter adapter;
    private MockRestServiceServer server;

    @BeforeEach
    void setUp() {
        adapter = new SupabaseStorageAdapter();
        ReflectionTestUtils.setField(adapter, "supabaseUrl", "https://example.supabase.co");
        ReflectionTestUtils.setField(adapter, "supabaseKey", "service-key");
        ReflectionTestUtils.setField(adapter, "bucket", "media");
        ReflectionTestUtils.setField(adapter, "stagingBucket", "media-pending");
        server = MockRestServiceServer.bindTo(adapter.getRestTemplate()).build();
    }

    @Test
    @DisplayName("read mapea 404 NotFound a BusinessRuleException UPLOAD_OBJECT_NOT_FOUND")
    void read_maps404ToBusinessRuleException() {
        server.expect(requestTo("https://example.supabase.co/storage/v1/object/media-pending/pending/1/missing.png"))
            .andExpect(method(HttpMethod.GET))
            .andExpect(header("Authorization", "Bearer service-key"))
            .andExpect(header("apikey", "service-key"))
            .andRespond(withStatus(HttpStatus.NOT_FOUND));

        assertThatThrownBy(() -> adapter.read("pending/1/missing.png", 1024))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> assertThat(((BusinessRuleException) ex).getErrorCode()).isEqualTo("UPLOAD_OBJECT_NOT_FOUND"));
        server.verify();
    }

    @Test
    @DisplayName("read mapea 5xx de Supabase a FileStorageException")
    void read_maps5xxToFileStorageException() {
        server.expect(requestTo("https://example.supabase.co/storage/v1/object/media-pending/pending/1/err.png"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withServerError());

        assertThatThrownBy(() -> adapter.read("pending/1/err.png", 1024))
            .isInstanceOf(FileStorageException.class);
        server.verify();
    }

    @Test
    @DisplayName("read retorna bytes cuando el tamaño está dentro del límite")
    void read_returnsBytesWithinLimit() {
        byte[] payload = "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII);
        server.expect(requestTo("https://example.supabase.co/storage/v1/object/media-pending/pending/1/ok.webp"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess(payload, MediaType.APPLICATION_OCTET_STREAM));

        assertThat(adapter.read("pending/1/ok.webp", payload.length)).isEqualTo(payload);
        server.verify();
    }

    @Test
    @DisplayName("read rechaza archivos que superen maxBytes con BusinessRuleException UPLOAD_SIZE_EXCEEDED (422)")
    void read_rejectsOversizedObject() {
        byte[] payload = "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII);
        server.expect(requestTo("https://example.supabase.co/storage/v1/object/media-pending/pending/1/big.webp"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess(payload, MediaType.APPLICATION_OCTET_STREAM));

        assertThatThrownBy(() -> adapter.read("pending/1/big.webp", 4))
            .isInstanceOf(BusinessRuleException.class)
            .satisfies(ex -> {
                BusinessRuleException bre = (BusinessRuleException) ex;
                assertThat(bre.getErrorCode()).isEqualTo("UPLOAD_SIZE_EXCEEDED");
                assertThat(bre.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
            })
            .hasMessageContaining("supera el tamaño autorizado");
        server.verify();
    }
}
