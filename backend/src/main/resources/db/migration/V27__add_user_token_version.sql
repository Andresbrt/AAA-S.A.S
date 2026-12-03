-- ═══════════════════════════════════════════════════════════════
-- V27: Versionado de tokens por usuario (revocación inmediata de JWT)
-- ═══════════════════════════════════════════════════════════════
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version BIGINT NOT NULL DEFAULT 0;
