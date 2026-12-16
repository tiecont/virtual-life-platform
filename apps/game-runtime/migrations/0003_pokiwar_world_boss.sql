-- Phase 4 World Boss daily raid cycles, sessions, and replay match_kind support (idempotent)

ALTER TABLE pokiwar_match_replays
    DROP CONSTRAINT IF EXISTS pokiwar_match_replays_match_kind_check;

ALTER TABLE pokiwar_match_replays
    ADD CONSTRAINT pokiwar_match_replays_match_kind_check
    CHECK (match_kind IN ('pve', 'pvp_1v1', 'pvp_3v3', 'pvp_5v5', 'world_boss'));

CREATE TABLE IF NOT EXISTS pokiwar_world_boss_cycles (
    day_bucket BIGINT NOT NULL,
    player_id TEXT NOT NULL REFERENCES pokiwar_accounts(player_id) ON DELETE CASCADE,
    attempts_used INTEGER NOT NULL DEFAULT 0,
    best_single_damage BIGINT NOT NULL DEFAULT 0,
    total_damage BIGINT NOT NULL DEFAULT 0,
    claimed_milestones_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (day_bucket, player_id)
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_world_boss_cycles_rank
    ON pokiwar_world_boss_cycles (day_bucket, total_damage DESC, best_single_damage DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS pokiwar_world_boss_sessions (
    match_id UUID PRIMARY KEY,
    day_bucket BIGINT NOT NULL,
    player_id TEXT NOT NULL REFERENCES pokiwar_accounts(player_id) ON DELETE CASCADE,
    boss_pet_id TEXT NOT NULL,
    player_pet_id TEXT NOT NULL,
    seed BIGINT NOT NULL,
    config_json JSONB NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed_win', 'completed_loss')),
    damage_dealt BIGINT NOT NULL DEFAULT 0,
    final_state_hash BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_world_boss_sessions_cycle
    ON pokiwar_world_boss_sessions (day_bucket, player_id, status, completed_at DESC);
