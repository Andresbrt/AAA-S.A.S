CREATE TABLE media_upload_intents (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_key VARCHAR(500) NOT NULL,
    original_name VARCHAR(300) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0),
    media_type VARCHAR(20) NOT NULL,
    entity_type VARCHAR(30) NOT NULL,
    entity_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX idx_media_upload_intents_expiry ON media_upload_intents(expires_at);
CREATE INDEX idx_media_upload_intents_user ON media_upload_intents(user_id);
ALTER TABLE public.media_upload_intents ENABLE ROW LEVEL SECURITY;
