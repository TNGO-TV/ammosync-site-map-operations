-- Read-only export of public premise fields for the Sep 2026 ATF batches. No phone, mail or expiry-derived profile fields.
SET default_transaction_read_only = on;
COPY (
  SELECT json_build_object(
    'batch', batch,
    'lic_regn', raw->>'lic_regn', 'lic_dist', raw->>'lic_dist', 'lic_cnty', raw->>'lic_cnty',
    'lic_type', raw->>'lic_type', 'lic_xprdte', raw->>'lic_xprdte', 'lic_seqn', raw->>'lic_seqn',
    'license_name', raw->>'license_name', 'business_name', raw->>'business_name',
    'premise_street', raw->>'premise_street', 'premise_city', raw->>'premise_city',
    'premise_state', raw->>'premise_state', 'premise_zip', raw->>'premise_zip_code',
    'website', profile->>'website')
  FROM base.records WHERE batch LIKE 'ATF FFL list Sep 2026 · %' ORDER BY id
) TO STDOUT;
