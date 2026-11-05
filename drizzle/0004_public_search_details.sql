-- Index only human-readable detail fields from the current public projection.
-- An authored summary must not hide the description or source/status explanation.
ALTER TABLE public_content ADD COLUMN search_details text GENERATED ALWAYS AS (
 lower(normalize(
  COALESCE(payload->>'description','') || ' ' ||
  COALESCE(payload->>'sourceName','') || ' ' ||
  COALESCE(payload->>'unavailableReason','') || ' ' ||
  COALESCE(payload->>'author',''),NFKC))
) STORED;
