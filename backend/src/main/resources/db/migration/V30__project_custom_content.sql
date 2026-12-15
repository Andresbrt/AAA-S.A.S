-- V30: Per-project customizable pricing unit, coastal/sea metadata, virtual room copy, and FAQs.
-- Safe, additive, and backwards-compatible with existing projects.

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS price_unit VARCHAR(50),
    ADD COLUMN IF NOT EXISTS sea_distance_label VARCHAR(150),
    ADD COLUMN IF NOT EXISTS is_beachfront BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS virtual_room_title VARCHAR(150),
    ADD COLUMN IF NOT EXISTS virtual_room_subtitle VARCHAR(500),
    ADD COLUMN IF NOT EXISTS virtual_room_banner VARCHAR(200),
    ADD COLUMN IF NOT EXISTS faqs_json TEXT;

ALTER TABLE projects_aud
    ADD COLUMN IF NOT EXISTS price_unit VARCHAR(50),
    ADD COLUMN IF NOT EXISTS sea_distance_label VARCHAR(150),
    ADD COLUMN IF NOT EXISTS is_beachfront BOOLEAN,
    ADD COLUMN IF NOT EXISTS virtual_room_title VARCHAR(150),
    ADD COLUMN IF NOT EXISTS virtual_room_subtitle VARCHAR(500),
    ADD COLUMN IF NOT EXISTS virtual_room_banner VARCHAR(200),
    ADD COLUMN IF NOT EXISTS faqs_json TEXT;

-- Preserve existing commercial data exclusively for Corales del Viento
UPDATE projects
SET
    price_unit = COALESCE(price_unit, 'm²'),
    sea_distance_label = COALESCE(sea_distance_label, 'A 5 min del mar Caribe'),
    is_beachfront = TRUE,
    virtual_room_banner = COALESCE(virtual_room_banner, 'OCÉANO CARIBE · A 5 MIN DEL MAR CARIBE (POR VÍA DE ACCESO)')
WHERE slug IN ('condominio-campestre-corales-del-viento', 'corales-del-viento');
