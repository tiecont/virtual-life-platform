//! Unified Pokiwar Pet Arena authoritative domain: replay validation, multi-pet PvP, and ELO rating.
#![forbid(unsafe_code)]

pub use pokiwar_combat_core;
pub use pokiwar_progression;

pub mod rating;
pub mod replay;
pub mod team_battle;

pub use rating::{
    DEFAULT_ELO_RATING, DEFAULT_K_FACTOR, EloOutcome, EloUpdate, MIN_ELO_RATING, PvpRewards,
    calculate_elo, pvp_rewards,
};
pub use replay::{
    ReplayError, ReplayResult, WorldBossReplayResult, verify_pve_replay,
    verify_pve_replay_with_transcript, verify_world_boss_replay_with_transcript,
};
pub use team_battle::{
    CardSlotView, ClientActionViews, PassiveSlotView, PetSwitchNotice, PvpMode, RageSkillSlotView,
    TeamBattleError, TeamBattleSession, TeamBattleView, TeamEndReason, TeamMatchFinished,
    TeamMemberSpec, TeamPetSummary, TeamReplayRound, TeamTurnOutput,
};
