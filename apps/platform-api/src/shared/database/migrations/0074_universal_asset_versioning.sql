-- Universal Game Assets Versioning & Domain Projection Schema (SOP v3.2)

CREATE TABLE IF NOT EXISTS game_assets (
  id BIGSERIAL PRIMARY KEY,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('pet', 'vfx', 'audio', 'arena', 'board', 'ui', 'item')),
  asset_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('released', 'disabled')),
  active_version TEXT NOT NULL,
  active_r2_prefix TEXT NOT NULL,
  active_manifest JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL,
  UNIQUE (asset_type, asset_key)
);

CREATE TABLE IF NOT EXISTS game_asset_versions (
  id BIGSERIAL PRIMARY KEY,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('pet', 'vfx', 'audio', 'arena', 'board', 'ui', 'item')),
  asset_key TEXT NOT NULL,
  version TEXT NOT NULL,
  r2_prefix TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  manifest JSONB NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('released', 'superseded', 'rolled_back')),
  release_batch_id BIGINT,
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_by TEXT NOT NULL,
  release_notes TEXT NOT NULL DEFAULT '',
  UNIQUE (asset_type, asset_key, version)
);

CREATE TABLE IF NOT EXISTS asset_release_batches (
  id BIGSERIAL PRIMARY KEY,
  catalog_version BIGINT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('RELEASE', 'BATCH_RELEASE', 'ROLLBACK', 'UNPUBLISH')),
  actor TEXT NOT NULL,
  summary TEXT NOT NULL,
  items_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_catalog_state (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
  active_catalog_version BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO game_catalog_state (singleton, active_catalog_version)
VALUES (TRUE, 0)
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS pets (
  pet_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  element TEXT NOT NULL,
  tier TEXT NOT NULL,
  progression_type TEXT NOT NULL CHECK (progression_type IN ('evolvable', 'fixed_legendary')),
  active_version TEXT NOT NULL,
  r2_prefix TEXT NOT NULL,
  blueprint JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'released',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pet_skill_cards (
  card_id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pets(pet_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL,
  card_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_asset_versions_lookup
  ON game_asset_versions (asset_type, asset_key, released_at DESC);

CREATE INDEX IF NOT EXISTS idx_pet_skill_cards_pet_id
  ON pet_skill_cards (pet_id);
