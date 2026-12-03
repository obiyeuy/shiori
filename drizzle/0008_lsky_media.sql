ALTER TABLE media_variants ADD COLUMN provider text NOT NULL DEFAULT 'local' CHECK(provider IN ('local','lsky'));
ALTER TABLE media_variants ADD COLUMN remote_key text;
ALTER TABLE media_variants ADD COLUMN remote_url text;
ALTER TABLE media_variants ADD COLUMN remote_album_id bigint;
ALTER TABLE media_variants ALTER COLUMN file_key DROP NOT NULL;
CREATE INDEX media_variants_lsky_key ON media_variants(provider,remote_key) WHERE provider='lsky' AND remote_key IS NOT NULL;
ALTER TABLE media_variants ADD CONSTRAINT media_variants_lsky_data CHECK (
  (provider='local' AND remote_key IS NULL AND remote_url IS NULL AND remote_album_id IS NULL)
  OR (provider='lsky' AND file_key IS NULL AND remote_key IS NOT NULL AND remote_url IS NOT NULL AND remote_album_id IS NOT NULL)
);
