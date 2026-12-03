-- V29: Dedicated "Quiénes Somos" gallery table for company_info
-- Separates carousel membership, ordering and alt_text from underlying media_files
-- so retiring an image from the carousel never deletes the underlying file.

CREATE TABLE company_about_gallery (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES company_info(id) ON DELETE CASCADE,
    media_file_id UUID NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
    alt_text VARCHAR(300),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_about_gallery_media UNIQUE (company_id, media_file_id)
);

CREATE INDEX idx_company_about_gallery_order
    ON company_about_gallery(company_id, display_order);

ALTER TABLE public.company_about_gallery ENABLE ROW LEVEL SECURITY;
