ALTER TABLE pokiwar_pve_sessions
  ADD COLUMN IF NOT EXISTS actions_json JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS pokiwar_match_replays (
  match_id UUID PRIMARY KEY,
  match_kind TEXT NOT NULL CHECK (match_kind IN ('pve', 'pvp_1v1', 'pvp_3v3', 'pvp_5v5')),
  player_a_id TEXT NOT NULL,
  player_b_id TEXT,
  player_a_name TEXT NOT NULL,
  player_b_name TEXT NOT NULL,
  winner_side TEXT,
  end_reason TEXT NOT NULL,
  turns_played INTEGER NOT NULL,
  final_state_hash BIGINT NOT NULL,
  replay_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_match_replays_player_a
  ON pokiwar_match_replays (player_a_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pokiwar_match_replays_player_b
  ON pokiwar_match_replays (player_b_id, created_at DESC)
  WHERE player_b_id IS NOT NULL;
