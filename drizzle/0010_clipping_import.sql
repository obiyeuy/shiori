CREATE TABLE clipping_import_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '180 days',
  last_used_at timestamptz,
  revoked_at timestamptz,
  rate_window timestamptz NOT NULL DEFAULT now(),
  rate_count integer NOT NULL DEFAULT 0
);
CREATE TABLE clipping_import_uploads (
  id uuid PRIMARY KEY,
  token_id uuid NOT NULL REFERENCES clipping_import_tokens(id),
  source_url text NOT NULL,
  media_key uuid NOT NULL REFERENCES media(key),
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days'
);
CREATE INDEX clipping_upload_owner ON clipping_import_uploads(token_id,source_url,created_at DESC);
