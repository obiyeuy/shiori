-- Service entries link to existing applications, which manage their own login.
ALTER TABLE service_links DROP CONSTRAINT service_links_public_fields;
ALTER TABLE service_links ADD CONSTRAINT service_links_public_fields CHECK (
  NOT is_public OR (
    public_name IS NOT NULL AND btrim(public_name) <> ''
    AND btrim(public_description) <> ''
    AND public_url IS NOT NULL
    AND (public_url LIKE 'https://%' OR public_url LIKE 'http://%')
  )
);
