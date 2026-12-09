CREATE TABLE IF NOT EXISTS pokiwar_profiles (
  player_id TEXT PRIMARY KEY,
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
