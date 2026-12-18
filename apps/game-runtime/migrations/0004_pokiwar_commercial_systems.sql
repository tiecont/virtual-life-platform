-- Phase 3C: Pokiwar Commercial Systems (Friends, Co-op Boss Raid Rooms, Economy Ledger, System Mail)
-- Idempotent PostgreSQL schema appended cleanly to MIGRATION_SQL.

CREATE TABLE IF NOT EXISTS pokiwar_friendships (
    player_id TEXT NOT NULL REFERENCES pokiwar_accounts(player_id) ON DELETE CASCADE,
    friend_player_id TEXT NOT NULL,
    friend_display_name TEXT NOT NULL,
    support_pet_id TEXT NOT NULL,
    last_gift_bucket BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, friend_player_id)
);

CREATE TABLE IF NOT EXISTS pokiwar_coop_raids (
    room_id TEXT PRIMARY KEY,
    boss_id TEXT NOT NULL,
    host_player_id TEXT NOT NULL,
    state_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pokiwar_economy_ledger (
    id BIGSERIAL PRIMARY KEY,
    player_id TEXT NOT NULL,
    action_kind TEXT NOT NULL,
    delta_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokiwar_economy_ledger_player
    ON pokiwar_economy_ledger (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pokiwar_system_mail (
    mail_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    sender TEXT NOT NULL DEFAULT 'Ban Quản Trị Pokiwar',
    rewards_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
