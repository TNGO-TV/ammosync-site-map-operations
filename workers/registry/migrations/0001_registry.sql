CREATE TABLE registry_licenses (
  license_id TEXT PRIMARY KEY NOT NULL,
  license_number TEXT NOT NULL,
  license_name TEXT NOT NULL,
  business_name TEXT,
  premise_street TEXT NOT NULL,
  premise_city TEXT NOT NULL,
  premise_state TEXT NOT NULL CHECK (length(premise_state) = 2),
  premise_zip TEXT NOT NULL,
  website TEXT,
  source_period TEXT NOT NULL
);
CREATE INDEX registry_licenses_state_name ON registry_licenses (premise_state, license_name);
CREATE TABLE registry_snapshots (
  source_period TEXT PRIMARY KEY NOT NULL,
  record_count INTEGER NOT NULL,
  loaded_at TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 0 CHECK (current IN (0, 1))
);
