//! Deterministic, standalone Pokiwar duel rules.
#![forbid(unsafe_code)]

mod ai;
mod board;
mod config;
mod damage;
mod events;
pub mod lineage;
mod model;
mod reducer;

pub use ai::choose_ai_action;
pub use board::{BOARD_CELLS, BOARD_SIDE, Board, MatchCluster, MatchShape};
pub use config::{
    BoardImpact, BoardPatternAnchor, BoardPatternMode, BoardPatternShape, CardConfig, CardEffect,
    CombatConfig, Cost, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, LoadoutCard, LoadoutCardEffect, PassiveEffect,
    PassiveSkillConfig, PetConfig, RageSkillConfig, UltimateRule, default_crit_dmg_pm,
    default_pm_1000,
};
pub use damage::{ElementRelation, element_multiplier_pm, element_relation};
pub use events::*;
pub use model::*;
pub use reducer::{apply_action, start_match};

#[cfg(test)]
mod tests;
