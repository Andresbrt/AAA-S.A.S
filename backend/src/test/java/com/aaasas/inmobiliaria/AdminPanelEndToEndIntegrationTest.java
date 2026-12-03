package com.aaasas.inmobiliaria;

import com.aaasas.inmobiliaria.auth.api.LoginRequest;
import com.aaasas.inmobiliaria.lead.domain.Lead;
import com.aaasas.inmobiliaria.lead.domain.LeadStatus;
import com.aaasas.inmobiliaria.lead.infrastructure.LeadRepository;
import com.aaasas.inmobiliaria.media.domain.FileStoragePort;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import com.aaasas.inmobiliaria.user.infrastructure.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("Admin Panel End-to-End Integration Tests (PostgreSQL 16 desechable)")
class AdminPanelEndToEndIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private LeadRepository leadRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @MockitoBean
    private FileStoragePort fileStoragePort;

    private String adminToken;

    @BeforeEach
    void setUp() throws Exception {
        if (adminToken != null) return;
        LoginRequest loginRequest = new LoginRequest("admin@test.com", "TestPassword123!");
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(loginRequest)))
            .andExpect(status().isOk())
            .andReturn();
        adminToken = objectMapper.readTree(result.getResponse().getContentAsString())
            .get("accessToken").asText();
    }

    @Test
    @DisplayName("Dashboard, Projects + Financing Calculator, Properties, Media multipart fallback, Leads & Company Settings persist and reflect publicly")
    void fullAdminPanelLifecyclePersistsAndReflectsPublicly() throws Exception {
        // 1. Dashboard stats
        mockMvc.perform(get("/api/v1/admin/dashboard/stats")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.activeProjects").isNumber())
            .andExpect(jsonPath("$.availableLots").isNumber());

        // 2. Projects + Financing Calculator CRUD & public reflection + cache invalidation
        String createProjectBody = objectMapper.writeValueAsString(Map.ofEntries(
            Map.entry("name", "Proyecto Admin E2E Test"),
            Map.entry("shortDescription", "Descripción corta de prueba"),
            Map.entry("longDescription", "Descripción larga de prueba"),
            Map.entry("status", "EN_PLANOS"),
            Map.entry("minPrice", 260000),
            Map.entry("published", true),
            Map.entry("featured", true),
            Map.entry("hasFinancingCalculator", true),
            Map.entry("reservationAmount", 1000000),
            Map.entry("downPaymentPercentage", 20),
            Map.entry("interestFreeMonths", 12),
            Map.entry("interestMonths", 24),
            Map.entry("monthlyInterestRate", 1.0)
        ));

        MvcResult createProjRes = mockMvc.perform(post("/api/v1/admin/projects")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProjectBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.hasFinancingCalculator").value(true))
            .andExpect(jsonPath("$.reservationAmount").value(1000000))
            .andReturn();

        JsonNode projJson = objectMapper.readTree(createProjRes.getResponse().getContentAsString());
        String projectId = projJson.get("id").asText();
        String slug = projJson.get("slug").asText();

        // Verify public reflection
        mockMvc.perform(get("/api/v1/public/projects/" + slug))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Proyecto Admin E2E Test"))
            .andExpect(jsonPath("$.hasFinancingCalculator").value(true))
            .andExpect(jsonPath("$.monthlyInterestRate").value(1.0));

        // 3. Properties CRUD & status transition DISPONIBLE -> VENDIDO reflected publicly
        String createPropBody = objectMapper.writeValueAsString(Map.of(
            "projectId", projectId,
            "name", "Lote E2E 99",
            "type", "LOTE",
            "privateArea", 200.0,
            "price", 52000000,
            "status", "DISPONIBLE",
            "floorOrTower", "Frente al Mar"
        ));

        MvcResult createPropRes = mockMvc.perform(post("/api/v1/admin/properties")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createPropBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("DISPONIBLE"))
            .andReturn();

        String propertyId = objectMapper.readTree(createPropRes.getResponse().getContentAsString())
            .get("id").asText();

        String updatePropBody = objectMapper.writeValueAsString(Map.of(
            "projectId", projectId,
            "name", "Lote E2E 99",
            "type", "LOTE",
            "privateArea", 200.0,
            "price", 52000000,
            "status", "VENDIDO",
            "floorOrTower", "Frente al Mar"
        ));

        mockMvc.perform(put("/api/v1/admin/properties/" + propertyId)
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(updatePropBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("VENDIDO"));

        mockMvc.perform(get("/api/v1/public/properties").param("projectId", projectId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].status").value("VENDIDO"));

        // 4. Media: presign rejected when direct upload disabled -> multipart upload persists metadata
        String presignBody = objectMapper.writeValueAsString(Map.of(
            "fileName", "foto.png",
            "contentType", "image/png",
            "mediaType", "GALLERY_IMAGE",
            "entityType", "PROJECT",
            "entityId", projectId,
            "fileSize", 1024
        ));
        mockMvc.perform(post("/api/v1/admin/media/presign")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(presignBody))
            .andExpect(status().isUnprocessableEntity());

        byte[] validPngHeader = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        when(fileStoragePort.upload(anyString(), any(), anyLong(), eq("image/png")))
            .thenReturn("https://storage.test.local/media/project/" + projectId + "/foto.png");

        MockMultipartFile pngFile = new MockMultipartFile("file", "foto.png", "image/png", validPngHeader);
        MvcResult uploadRes = mockMvc.perform(multipart("/api/v1/admin/media")
                .file(pngFile)
                .param("mediaType", "GALLERY_IMAGE")
                .param("entityType", "PROJECT")
                .param("entityId", projectId)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.originalName").value("foto.png"))
            .andReturn();

        String mediaId = objectMapper.readTree(uploadRes.getResponse().getContentAsString())
            .get("id").asText();

        mockMvc.perform(get("/api/v1/admin/media")
                .param("entityType", "PROJECT")
                .param("entityId", projectId)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(mediaId));

        mockMvc.perform(delete("/api/v1/admin/media/" + mediaId)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isNoContent());

        // 5. Leads: list + status transition NEW -> CONTACTED persists
        Lead lead = leadRepository.save(Lead.builder()
            .fullName("Ana Prueba Admin")
            .email("ana.admin.test@example.com")
            .phone("3001112233")
            .message("Interesada en lote")
            .status(LeadStatus.NUEVO)
            .build());

        mockMvc.perform(patch("/api/v1/admin/leads/" + lead.getId() + "/status")
                .param("status", "CONTACTADO")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isNoContent());

        Lead reloadedLead = leadRepository.findById(lead.getId()).orElseThrow();
        assertThat(reloadedLead.getStatus()).isEqualTo(LeadStatus.CONTACTADO);
        leadRepository.deleteById(lead.getId());

        // 6. Company Settings update & public reflection + restore
        MvcResult companyRes = mockMvc.perform(get("/api/v1/public/company"))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode companyNode = objectMapper.readTree(companyRes.getResponse().getContentAsString()).get("company");
        String companyId = companyNode.get("id").asText();
        String originalHeroTitle = companyNode.hasNonNull("heroTitle") ? companyNode.get("heroTitle").asText() : "";

        mockMvc.perform(put("/api/v1/admin/company/" + companyId)
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "name", "GRUPO AAA S.A.S.",
                    "heroTitle", "Título E2E Verificado"
                ))))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/public/company"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.company.heroTitle").value("Título E2E Verificado"));

        // Restore original heroTitle & cleanup property + project
        mockMvc.perform(put("/api/v1/admin/company/" + companyId)
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "name", "GRUPO AAA S.A.S.",
                    "heroTitle", originalHeroTitle
                ))))
            .andExpect(status().isOk());

        mockMvc.perform(delete("/api/v1/admin/properties/" + propertyId)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/v1/admin/projects/" + projectId)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isNoContent());

        // Verify public 404 after delete (cache evicted)
        mockMvc.perform(get("/api/v1/public/projects/" + slug))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("RBAC: EDITOR is denied Dashboard/Leads/Users (403) and allowed Projects; ADMIN is denied Users (403); SUPER_ADMIN allowed Users (200)")
    void roleRestrictionsAreEnforced() throws Exception {
        User editor = userRepository.save(User.builder()
            .email("editor.rbac.test@example.com")
            .password(passwordEncoder.encode("EditorPass123!"))
            .name("Editor Test")
            .role(Role.EDITOR)
            .active(true)
            .build());
        User admin = userRepository.save(User.builder()
            .email("admin.rbac.test@example.com")
            .password(passwordEncoder.encode("AdminPass123!"))
            .name("Admin Test")
            .role(Role.ADMIN)
            .active(true)
            .build());
        try {
            MvcResult editorLogin = mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(new LoginRequest("editor.rbac.test@example.com", "EditorPass123!"))))
                .andExpect(status().isOk())
                .andReturn();
            String editorToken = objectMapper.readTree(editorLogin.getResponse().getContentAsString()).get("accessToken").asText();

            MvcResult adminLogin = mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(new LoginRequest("admin.rbac.test@example.com", "AdminPass123!"))))
                .andExpect(status().isOk())
                .andReturn();
            String regularAdminToken = objectMapper.readTree(adminLogin.getResponse().getContentAsString()).get("accessToken").asText();

            // EDITOR denied Dashboard, Leads, Users; allowed Projects
            mockMvc.perform(get("/api/v1/admin/dashboard/stats").header("Authorization", "Bearer " + editorToken))
                .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/leads").header("Authorization", "Bearer " + editorToken))
                .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + editorToken))
                .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/projects").header("Authorization", "Bearer " + editorToken))
                .andExpect(status().isOk());

            // ADMIN allowed Dashboard & Leads; denied Users
            mockMvc.perform(get("/api/v1/admin/dashboard/stats").header("Authorization", "Bearer " + regularAdminToken))
                .andExpect(status().isOk());
            mockMvc.perform(get("/api/v1/admin/leads").header("Authorization", "Bearer " + regularAdminToken))
                .andExpect(status().isOk());
            mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + regularAdminToken))
                .andExpect(status().isForbidden());

            // SUPER_ADMIN allowed Users
            mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        } finally {
            userRepository.deleteById(editor.getId());
            userRepository.deleteById(admin.getId());
        }
    }

    @Test
    @DisplayName("Anonymous requests to admin endpoints are rejected with 401")
    void anonymousAdminRequestsAreRejected() throws Exception {
        mockMvc.perform(get("/api/v1/admin/dashboard/stats")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/admin/projects")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/admin/leads")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/admin/media")
                .param("entityType", "PROJECT")
                .param("entityId", UUID.randomUUID().toString()))
            .andExpect(status().isUnauthorized());
    }
}
