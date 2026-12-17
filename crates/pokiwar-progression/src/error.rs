use std::fmt;

/// Errors returned by catalog loading, validation, and progression transitions.
#[derive(Debug, Clone, Eq, PartialEq)]
pub enum ProgressionError {
    Io(String),
    Json(String),
    CatalogInvalid(Vec<String>),
    StageNotFound(String),
    StageLocked {
        stage_id: String,
        required_stage_id: String,
    },
    PetNotFound(String),
    PetNotOwned(String),
    PetAlreadyOwned(String),
    StarterMustBeBasic {
        pet_id: String,
    },
    InvalidLevel {
        pet_id: String,
        level: u8,
        max_level: u8,
    },
    AlreadyMaxLevel {
        pet_id: String,
        max_level: u8,
    },
    InsufficientResources {
        resource: String,
        required: u64,
        available: u64,
    },
    CannotEvolve {
        pet_id: String,
        reason: String,
    },
    LevelTooLowForEvolution {
        pet_id: String,
        current_level: u8,
        required_level: u8,
    },
    InvalidOrbTier(u8),
    InvalidBatchCount(u8),
    CardNotFound(String),
    CardNotOwned(String),
    CardAlreadyMaxLevel {
        card_id: String,
        max_level: u8,
    },
    InvalidSquad {
        mode: String,
        reason: String,
    },
    QuestNotFound(String),
    QuestNotCompleted {
        quest_id: String,
        progress: u64,
        target: u64,
    },
    QuestAlreadyClaimed(String),
    WorldBossAttemptsExhausted {
        max_attempts: u32,
    },
    WorldBossMilestoneNotFound(u32),
    WorldBossMilestoneNotReached {
        threshold: u32,
        total_damage: u64,
    },
    WorldBossMilestoneAlreadyClaimed(u32),
    InvalidOperation(String),
    BannerNotFound(String),
    ShopItemNotFound(String),
    ShopLimitReached {
        item_id: String,
        limit: u32,
    },
    RuneNotFound(String),
    TowerFloorLocked {
        tower_id: String,
        floor: u16,
        required_floor: u16,
    },
    MailNotFound(String),
    MailAlreadyClaimed(String),
}

impl fmt::Display for ProgressionError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(msg) => write!(f, "I/O error: {msg}"),
            Self::Json(msg) => write!(f, "JSON parse error: {msg}"),
            Self::CatalogInvalid(errors) => {
                write!(f, "invalid Pokiwar catalog ({} error(s)):", errors.len())?;
                for err in errors {
                    write!(f, "\n  - {err}")?;
                }
                Ok(())
            }
            Self::StageNotFound(stage_id) => write!(f, "unknown campaign stage: {stage_id}"),
            Self::StageLocked {
                stage_id,
                required_stage_id,
            } => write!(
                f,
                "stage '{stage_id}' is locked until '{required_stage_id}' has at least 1 win"
            ),
            Self::PetNotFound(pet_id) => write!(f, "unknown pet: {pet_id}"),
            Self::PetNotOwned(pet_id) => write!(f, "pet is not owned: {pet_id}"),
            Self::PetAlreadyOwned(pet_id) => write!(f, "target pet is already owned: {pet_id}"),
            Self::StarterMustBeBasic { pet_id } => {
                write!(f, "starter pet '{pet_id}' must be basic tier")
            }
            Self::InvalidLevel {
                pet_id,
                level,
                max_level,
            } => write!(
                f,
                "invalid level {level} for pet '{pet_id}' (expected 1..={max_level})"
            ),
            Self::AlreadyMaxLevel { pet_id, max_level } => {
                write!(f, "pet '{pet_id}' is already at max level {max_level}")
            }
            Self::InsufficientResources {
                resource,
                required,
                available,
            } => write!(
                f,
                "insufficient {resource}: required {required}, available {available}"
            ),
            Self::CannotEvolve { pet_id, reason } => {
                write!(f, "pet '{pet_id}' cannot evolve: {reason}")
            }
            Self::LevelTooLowForEvolution {
                pet_id,
                current_level,
                required_level,
            } => write!(
                f,
                "pet '{pet_id}' requires level {required_level} to evolve (current {current_level})"
            ),
            Self::InvalidOrbTier(tier) => write!(f, "invalid capture orb tier: {tier}"),
            Self::InvalidBatchCount(count) => {
                write!(f, "invalid batch count {count} (expected 1..=10)")
            }
            Self::CardNotFound(card_id) => write!(f, "unknown card: {card_id}"),
            Self::CardNotOwned(card_id) => write!(f, "card is not owned: {card_id}"),
            Self::CardAlreadyMaxLevel { card_id, max_level } => {
                write!(f, "card '{card_id}' is already at max level {max_level}")
            }
            Self::InvalidSquad { mode, reason } => {
                write!(f, "invalid {mode} squad: {reason}")
            }
            Self::QuestNotFound(quest_id) => write!(f, "unknown quest: {quest_id}"),
            Self::QuestNotCompleted {
                quest_id,
                progress,
                target,
            } => write!(
                f,
                "quest '{quest_id}' is not completed yet ({progress}/{target})"
            ),
            Self::QuestAlreadyClaimed(quest_id) => {
                write!(f, "quest '{quest_id}' reward has already been claimed")
            }
            Self::WorldBossAttemptsExhausted { max_attempts } => {
                write!(
                    f,
                    "daily world boss attempts exhausted ({max_attempts}/{max_attempts})"
                )
            }
            Self::WorldBossMilestoneNotFound(threshold) => {
                write!(f, "unknown world boss milestone threshold: {threshold}")
            }
            Self::WorldBossMilestoneNotReached {
                threshold,
                total_damage,
            } => write!(
                f,
                "world boss damage milestone {threshold} not reached ({total_damage}/{threshold})"
            ),
            Self::WorldBossMilestoneAlreadyClaimed(threshold) => {
                write!(f, "world boss milestone {threshold} already claimed")
            }
            Self::InvalidOperation(msg) => write!(f, "invalid operation: {msg}"),
            Self::BannerNotFound(id) => write!(f, "unknown gacha banner: {id}"),
            Self::ShopItemNotFound(id) => write!(f, "unknown shop item: {id}"),
            Self::ShopLimitReached { item_id, limit } => {
                write!(f, "shop item '{item_id}' daily limit reached ({limit})")
            }
            Self::RuneNotFound(uid) => write!(f, "unknown rune: {uid}"),
            Self::TowerFloorLocked {
                tower_id,
                floor,
                required_floor,
            } => write!(
                f,
                "tower '{tower_id}' floor {floor} is locked until floor {required_floor} is cleared"
            ),
            Self::MailNotFound(id) => write!(f, "unknown mail: {id}"),
            Self::MailAlreadyClaimed(id) => write!(f, "mail '{id}' already claimed"),
        }
    }
}

impl std::error::Error for ProgressionError {}
