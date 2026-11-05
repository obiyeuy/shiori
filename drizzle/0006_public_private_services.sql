ALTER TABLE service_links
  ADD COLUMN host text NOT NULL DEFAULT '',
  ADD COLUMN deployment text NOT NULL DEFAULT '',
  ADD COLUMN compose_path text NOT NULL DEFAULT '',
  ADD COLUMN is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN public_name text,
  ADD COLUMN public_description text NOT NULL DEFAULT '',
  ADD COLUMN public_url text,
  ADD COLUMN public_category text NOT NULL DEFAULT '其他',
  ADD COLUMN sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN -100000 AND 100000);

ALTER TABLE service_links
  ADD CONSTRAINT service_links_public_fields
  CHECK (
    NOT is_public
    OR (
      public_name IS NOT NULL
      AND btrim(public_name) <> ''
      AND btrim(public_description) <> ''
      AND public_url IS NOT NULL
      AND public_url LIKE 'https://%'
    )
  );
