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
