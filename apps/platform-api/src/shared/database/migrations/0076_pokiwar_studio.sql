-- Append-only revisions. A draft never changes what game clients read.
CREATE TABLE pokiwar_studio_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action text NOT NULL CHECK (action IN ('draft','publish','rollback')),
  origin bigint REFERENCES pokiwar_studio_versions(id),
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$')
);
CREATE TABLE pokiwar_studio_state (
  singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  latest bigint REFERENCES pokiwar_studio_versions(id),
  published bigint REFERENCES pokiwar_studio_versions(id)
);
INSERT INTO pokiwar_studio_state DEFAULT VALUES;
