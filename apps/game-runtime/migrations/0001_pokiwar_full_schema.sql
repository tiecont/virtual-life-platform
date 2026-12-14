CREATE TABLE IF NOT EXISTS pokiwar_accounts (
  player_id TEXT PRIMARY KEY,
  username TEXT UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pokiwar_profiles (
  player_id TEXT PRIMARY KEY REFERENCES pokiwar_accounts(player_id) ON DELETE CASCADE,
  profile_json JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pokiwar_pve_sessions (
  match_id UUID PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES pokiwar_profiles(player_id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL,
  player_pet_id TEXT NOT NULL,
  seed BIGINT NOT NULL,
  config_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'completed_win', 'completed_loss')),
  final_state_hash BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_pve_sessions_player
  ON pokiwar_pve_sessions (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pokiwar_pvp_ratings (
  player_id TEXT PRIMARY KEY REFERENCES pokiwar_accounts(player_id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  rating_1v1 INTEGER NOT NULL DEFAULT 1000,
  wins_1v1 INTEGER NOT NULL DEFAULT 0,
  losses_1v1 INTEGER NOT NULL DEFAULT 0,
  rating_3v3 INTEGER NOT NULL DEFAULT 1000,
  wins_3v3 INTEGER NOT NULL DEFAULT 0,
  losses_3v3 INTEGER NOT NULL DEFAULT 0,
  rating_5v5 INTEGER NOT NULL DEFAULT 1000,
  wins_5v5 INTEGER NOT NULL DEFAULT 0,
  losses_5v5 INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_pvp_ratings_1v1
  ON pokiwar_pvp_ratings (rating_1v1 DESC, wins_1v1 DESC);

CREATE INDEX IF NOT EXISTS idx_pokiwar_pvp_ratings_3v3
  ON pokiwar_pvp_ratings (rating_3v3 DESC, wins_3v3 DESC);

CREATE INDEX IF NOT EXISTS idx_pokiwar_pvp_ratings_5v5
  ON pokiwar_pvp_ratings (rating_5v5 DESC, wins_5v5 DESC);

CREATE TABLE IF NOT EXISTS pokiwar_pvp_matches (
  match_id UUID PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('1v1', '3v3', '5v5')),
  player_a_id TEXT NOT NULL,
  player_b_id TEXT NOT NULL,
  winner_id TEXT,
  end_reason TEXT NOT NULL,
  rating_delta_a INTEGER NOT NULL DEFAULT 0,
  rating_delta_b INTEGER NOT NULL DEFAULT 0,
  turns_played INTEGER NOT NULL DEFAULT 0,
  final_state_hash BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_pvp_matches_created
  ON pokiwar_pvp_matches (created_at DESC);

-- Universal Game Assets Versioning & Domain Projection Tables (SOP v3.2 / v3.3)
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
