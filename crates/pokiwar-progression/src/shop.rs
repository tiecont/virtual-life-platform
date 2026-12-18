use pokiwar_combat_core::Element;
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{ProgressionCatalog, element_name},
    engine::{is_stage_unlocked, level_up_pet, record_stage_victory},
    error::ProgressionError,
    model::{PlayerProfile, StageWinOutcome},
    quests::{daily_bucket, record_nurture_activity, record_pve_win_activity},
};

pub const EXP_PER_BOOK: u32 = 120;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShopTab {
    BeriGeneral,
    ArenaMedal,
    TowerEmblem,
    SparkExchange,
    FriendshipShop,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShopCurrency {
    Beri,
    ArenaMedals,
    TowerEmblems,
    SparkTokens,
    FriendshipPoints,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ShopItemView {
    pub id: String,
    pub tab: ShopTab,
    pub name: String,
    pub description: String,
    pub reward_resource: String,
    pub reward_amount: u32,
    pub currency: ShopCurrency,
    pub unit_price: u64,
    pub daily_limit: u32,
    pub purchased_today: u32,
    pub remaining_today: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ShopBuyOutcome {
    pub item_id: String,
    pub quantity: u32,
    pub currency: ShopCurrency,
    pub total_cost: u64,
    pub reward_resource: String,
    pub total_reward_amount: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct SynthesizeRecipe {
    pub id: String,
    pub name: String,
    pub input_resource: String,
    pub input_amount: u32,
    pub output_resource: String,
    pub output_amount: u32,
    pub beri_fee: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct SynthesizeOutcome {
    pub recipe_id: String,
    pub quantity: u32,
    pub output_resource: String,
    pub output_gained: u32,
    pub beri_spent: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StageDropSource {
    pub stage_id: String,
    pub stage_name: String,
    pub region_id: String,
    pub unlocked: bool,
    pub can_sweep: bool,
    pub reward_preview: String,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ItemSourceReport {
    pub resource_key: String,
    pub display_name: String,
    pub current_balance: u64,
    pub deficit: u64,
    pub shop_offers: Vec<ShopItemView>,
    pub synthesis_recipes: Vec<SynthesizeRecipe>,
    pub stage_drops: Vec<StageDropSource>,
    pub hint: String,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ExpBookOutcome {
    pub pet_id: String,
    pub books_used: u32,
    pub exp_added: u32,
    pub levels_gained: u8,
    pub previous_level: u8,
    pub new_level: u8,
    pub beri_spent: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StageSweepOutcome {
    pub stage_id: String,
    pub count: u8,
    pub total_beri: u64,
    pub total_exp: u32,
    pub total_element_stones: u32,
    pub total_spirit_essence: u32,
    pub total_guardian_soul: u32,
    pub runs: Vec<StageWinOutcome>,
}

struct ShopItemDef {
    id: &'static str,
    tab: ShopTab,
    name: &'static str,
    description: &'static str,
    reward_resource: &'static str,
    reward_amount: u32,
    currency: ShopCurrency,
    unit_price: u64,
    daily_limit: u32,
}

const SHOP_ITEMS: &[ShopItemDef] = &[
    // Tab 1: Tạp Hóa Beri
    ShopItemDef {
        id: "beri_stone_metal",
        tab: ShopTab::BeriGeneral,
        name: "Đá Kim Tinh (x1)",
        description: "Đá Ngũ Hành hệ Kim dùng nâng cấp & tiến hóa Pet hệ Kim.",
        reward_resource: "element_stones_metal",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 45,
        daily_limit: 50,
    },
    ShopItemDef {
        id: "beri_stone_wood",
        tab: ShopTab::BeriGeneral,
        name: "Đá Mộc Tinh (x1)",
        description: "Đá Ngũ Hành hệ Mộc dùng nâng cấp & tiến hóa Pet hệ Mộc.",
        reward_resource: "element_stones_wood",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 45,
        daily_limit: 50,
    },
    ShopItemDef {
        id: "beri_stone_water",
        tab: ShopTab::BeriGeneral,
        name: "Đá Thủy Tinh (x1)",
        description: "Đá Ngũ Hành hệ Thủy dùng nâng cấp & tiến hóa Pet hệ Thủy.",
        reward_resource: "element_stones_water",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 45,
        daily_limit: 50,
    },
    ShopItemDef {
        id: "beri_stone_fire",
        tab: ShopTab::BeriGeneral,
        name: "Đá Hỏa Tinh (x1)",
        description: "Đá Ngũ Hành hệ Hỏa dùng nâng cấp & tiến hóa Pet hệ Hỏa.",
        reward_resource: "element_stones_fire",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 45,
        daily_limit: 50,
    },
    ShopItemDef {
        id: "beri_stone_earth",
        tab: ShopTab::BeriGeneral,
        name: "Đá Thổ Tinh (x1)",
        description: "Đá Ngũ Hành hệ Thổ dùng nâng cấp & tiến hóa Pet hệ Thổ.",
        reward_resource: "element_stones_earth",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 45,
        daily_limit: 50,
    },
    ShopItemDef {
        id: "beri_spirit_essence",
        tab: ShopTab::BeriGeneral,
        name: "Linh Thể Nguyên Tố (x1)",
        description: "Nguyên liệu cốt lõi để tiến hóa Pet & chế tạo Thẻ Ultimate.",
        reward_resource: "spirit_essence",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 90,
        daily_limit: 40,
    },
    ShopItemDef {
        id: "beri_guardian_soul",
        tab: ShopTab::BeriGeneral,
        name: "Hồn Hộ Vệ Cổ Đại (x1)",
        description: "Nguyên liệu quý hiếm để tiến hóa Dạng 2/3 và chế Thẻ Ultimate Hạng S+.",
        reward_resource: "guardian_soul",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 320,
        daily_limit: 15,
    },
    ShopItemDef {
        id: "beri_exp_books",
        tab: ShopTab::BeriGeneral,
        name: "Sách Kinh Nghiệm (x5)",
        description: "Cộng ngay 600 EXP cho Pet để lên cấp thần tốc.",
        reward_resource: "exp_books",
        reward_amount: 5,
        currency: ShopCurrency::Beri,
        unit_price: 150,
        daily_limit: 40,
    },
    ShopItemDef {
        id: "beri_astral_ticket",
        tab: ShopTab::BeriGeneral,
        name: "Vé Triệu Hồi Tinh Tú (x1)",
        description: "Dùng quay mọi Banner Pity Giới Hạn, Ngũ Hành & Tâm Nguyện.",
        reward_resource: "astral_tickets",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 260,
        daily_limit: 20,
    },
    ShopItemDef {
        id: "beri_orb_t1",
        tab: ShopTab::BeriGeneral,
        name: "Tinh Cầu Cấp 1 (x1)",
        description: "Mở Tinh Cầu ngoài trận tìm Pet & Mảnh Pet.",
        reward_resource: "capture_orb_tier_1",
        reward_amount: 1,
        currency: ShopCurrency::Beri,
        unit_price: 120,
        daily_limit: 15,
    },
    // Tab 2: Shop Đấu Trường PvP
    ShopItemDef {
        id: "arena_uni_shard_s",
        tab: ShopTab::ArenaMedal,
        name: "Mảnh Vạn Năng Hạng D–A (x5)",
        description: "Thay thế Mảnh Pet mọi dòng khi Đột Phá Sao 1★-6★ cho Pet Hạng D–A.",
        reward_resource: "universal_shards_s",
        reward_amount: 5,
        currency: ShopCurrency::ArenaMedals,
        unit_price: 40,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "arena_uni_shard_mega",
        tab: ShopTab::ArenaMedal,
        name: "Mảnh Vạn Năng Hạng S+ (x5)",
        description: "Thay thế Mảnh Pet mọi dòng khi Đột Phá Sao cho Pet Hạng S trở lên.",
        reward_resource: "universal_shards_mega",
        reward_amount: 5,
        currency: ShopCurrency::ArenaMedals,
        unit_price: 75,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "arena_astral_ticket",
        tab: ShopTab::ArenaMedal,
        name: "Vé Triệu Hồi Tinh Tú (x1)",
        description: "Đổi bằng Huy Hiệu Đấu Trường PvP.",
        reward_resource: "astral_tickets",
        reward_amount: 1,
        currency: ShopCurrency::ArenaMedals,
        unit_price: 60,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "arena_guardian_soul",
        tab: ShopTab::ArenaMedal,
        name: "Hồn Hộ Vệ (x2)",
        description: "Đổi bằng Huy Hiệu Đấu Trường PvP.",
        reward_resource: "guardian_soul",
        reward_amount: 2,
        currency: ShopCurrency::ArenaMedals,
        unit_price: 55,
        daily_limit: 10,
    },
    // Tab 3: Shop Tháp Chiến Thuật & Boss
    ShopItemDef {
        id: "tower_guardian_soul",
        tab: ShopTab::TowerEmblem,
        name: "Hồn Hộ Vệ Tháp Cổ (x2)",
        description: "Đổi bằng Ấn Ký Tháp thu được từ leo Tháp Chiến Thuật & Co-op Boss.",
        reward_resource: "guardian_soul",
        reward_amount: 2,
        currency: ShopCurrency::TowerEmblems,
        unit_price: 35,
        daily_limit: 15,
    },
    ShopItemDef {
        id: "tower_uni_shard_mega",
        tab: ShopTab::TowerEmblem,
        name: "Mảnh Vạn Năng Mega (x5)",
        description: "Đột phá sao cho Pet Mega chủ lực đi Tháp & Co-op.",
        reward_resource: "universal_shards_mega",
        reward_amount: 5,
        currency: ShopCurrency::TowerEmblems,
        unit_price: 50,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "tower_exp_pack",
        tab: ShopTab::TowerEmblem,
        name: "Bộ Sách Kinh Nghiệm (x10)",
        description: "Cộng 1,200 EXP nâng cấp nhanh đội hình leo Tháp.",
        reward_resource: "exp_books",
        reward_amount: 10,
        currency: ShopCurrency::TowerEmblems,
        unit_price: 25,
        daily_limit: 15,
    },
    // Tab 4: Shop Tinh Hoa Spark
    ShopItemDef {
        id: "spark_astral_ticket",
        tab: ShopTab::SparkExchange,
        name: "Vé Tinh Tú · Tinh Hoa (x1)",
        description: "Dùng 5 Điểm Spark đổi thêm 1 lượt quay Banner.",
        reward_resource: "astral_tickets",
        reward_amount: 1,
        currency: ShopCurrency::SparkTokens,
        unit_price: 5,
        daily_limit: 20,
    },
    ShopItemDef {
        id: "spark_uni_shard_mega",
        tab: ShopTab::SparkExchange,
        name: "Mảnh Vạn Năng Mega (x10)",
        description: "Đổi 10 Điểm Spark lấy 10 Mảnh Vạn Năng Mega.",
        reward_resource: "universal_shards_mega",
        reward_amount: 10,
        currency: ShopCurrency::SparkTokens,
        unit_price: 10,
        daily_limit: 10,
    },
    // Tab 5: Shop Tình Bạn
    ShopItemDef {
        id: "friend_exp_books",
        tab: ShopTab::FriendshipShop,
        name: "Sách Kinh Nghiệm (x5)",
        description: "Đổi bằng Điểm Tình Bạn từ tặng quà & Co-op Boss.",
        reward_resource: "exp_books",
        reward_amount: 5,
        currency: ShopCurrency::FriendshipPoints,
        unit_price: 80,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "friend_beri_pouch",
        tab: ShopTab::FriendshipShop,
        name: "Túi Beri Tình Bạn (+600 Beri)",
        description: "Nhận ngay 600 Beri miễn phí mỗi ngày.",
        reward_resource: "beri",
        reward_amount: 600,
        currency: ShopCurrency::FriendshipPoints,
        unit_price: 100,
        daily_limit: 10,
    },
    ShopItemDef {
        id: "friend_astral_ticket",
        tab: ShopTab::FriendshipShop,
        name: "Vé Triệu Hồi Tinh Tú (x1)",
        description: "Đổi 200 Điểm Tình Bạn lấy Vé Tinh Tú.",
        reward_resource: "astral_tickets",
        reward_amount: 1,
        currency: ShopCurrency::FriendshipPoints,
        unit_price: 200,
        daily_limit: 5,
    },
];

fn sync_shop_bucket(profile: &mut PlayerProfile, now_epoch_secs: u64) {
    let bucket = daily_bucket(now_epoch_secs);
    if profile.shop_daily_bucket != bucket {
        profile.shop_daily_bucket = bucket;
        profile.shop_purchases.clear();
    }
}

#[must_use]
pub fn list_shop_items(profile: &PlayerProfile, now_epoch_secs: u64) -> Vec<ShopItemView> {
    let bucket = daily_bucket(now_epoch_secs);
    SHOP_ITEMS
        .iter()
        .map(|def| {
            let purchased_today = if profile.shop_daily_bucket == bucket {
                profile.shop_purchases.get(def.id).copied().unwrap_or(0)
            } else {
                0
            };
            ShopItemView {
                id: def.id.to_string(),
                tab: def.tab,
                name: def.name.to_string(),
                description: def.description.to_string(),
                reward_resource: def.reward_resource.to_string(),
                reward_amount: def.reward_amount,
                currency: def.currency,
                unit_price: def.unit_price,
                daily_limit: def.daily_limit,
                purchased_today,
                remaining_today: def.daily_limit.saturating_sub(purchased_today),
            }
        })
        .collect()
}

fn credit_resource(
    profile: &mut PlayerProfile,
    key: &str,
    amount: u32,
) -> Result<(), ProgressionError> {
    match key {
        "beri" => profile.beri = profile.beri.saturating_add(u64::from(amount)),
        "exp_books" => profile.exp_books = profile.exp_books.saturating_add(amount),
        "astral_tickets" => profile.astral_tickets = profile.astral_tickets.saturating_add(amount),
        "spirit_essence" => profile.spirit_essence = profile.spirit_essence.saturating_add(amount),
        "guardian_soul" => profile.guardian_soul = profile.guardian_soul.saturating_add(amount),
        "arena_medals" => profile.arena_medals = profile.arena_medals.saturating_add(amount),
        "tower_emblems" => profile.tower_emblems = profile.tower_emblems.saturating_add(amount),
        "friendship_points" => {
            profile.friendship_points = profile.friendship_points.saturating_add(amount)
        }
        "universal_shards_s" => {
            profile.universal_shards_s = profile.universal_shards_s.saturating_add(amount)
        }
        "universal_shards_mega" => {
            profile.universal_shards_mega = profile.universal_shards_mega.saturating_add(amount)
        }
        "element_stones_metal" => profile.element_stones.add(Element::Metal, amount),
        "element_stones_wood" => profile.element_stones.add(Element::Wood, amount),
        "element_stones_water" => profile.element_stones.add(Element::Water, amount),
        "element_stones_fire" => profile.element_stones.add(Element::Fire, amount),
        "element_stones_earth" => profile.element_stones.add(Element::Earth, amount),
        "capture_orb_tier_1" => profile.capture_orbs.add(1, amount)?,
        "capture_orb_tier_2" => profile.capture_orbs.add(2, amount)?,
        "capture_orb_tier_3" => profile.capture_orbs.add(3, amount)?,
        _ => {
            return Err(ProgressionError::InvalidOperation(format!(
                "Không nhận diện được tài nguyên '{key}'"
            )));
        }
    }
    Ok(())
}

fn total_spark_tokens(profile: &PlayerProfile) -> u32 {
    profile.banner_pity.values().map(|p| p.spark_tokens).sum()
}

fn spend_spark_tokens(
    profile: &mut PlayerProfile,
    mut amount: u32,
) -> Result<(), ProgressionError> {
    let available = total_spark_tokens(profile);
    if available < amount {
        return Err(ProgressionError::InsufficientResources {
            resource: "spark_tokens".to_string(),
            required: u64::from(amount),
            available: u64::from(available),
        });
    }
    for pity in profile.banner_pity.values_mut() {
        let take = pity.spark_tokens.min(amount);
        pity.spark_tokens -= take;
        amount -= take;
        if amount == 0 {
            break;
        }
    }
    Ok(())
}

pub fn buy_shop_item(
    profile: &mut PlayerProfile,
    item_id: &str,
    quantity: u32,
    now_epoch_secs: u64,
) -> Result<ShopBuyOutcome, ProgressionError> {
    if quantity == 0 || quantity > 99 {
        return Err(ProgressionError::InvalidOperation(
            "Số lượng mua phải nằm trong khoảng 1..=99".to_string(),
        ));
    }
    let def = SHOP_ITEMS
        .iter()
        .find(|d| d.id == item_id)
        .ok_or_else(|| ProgressionError::ShopItemNotFound(item_id.to_string()))?;

    sync_shop_bucket(profile, now_epoch_secs);
    let bought = profile.shop_purchases.get(item_id).copied().unwrap_or(0);
    if bought.saturating_add(quantity) > def.daily_limit {
        return Err(ProgressionError::ShopLimitReached {
            item_id: item_id.to_string(),
            limit: def.daily_limit,
        });
    }

    let total_cost = def.unit_price.saturating_mul(u64::from(quantity));
    match def.currency {
        ShopCurrency::Beri => {
            if profile.beri < total_cost {
                return Err(ProgressionError::InsufficientResources {
                    resource: "beri".to_string(),
                    required: total_cost,
                    available: profile.beri,
                });
            }
            profile.beri -= total_cost;
        }
        ShopCurrency::ArenaMedals => {
            if u64::from(profile.arena_medals) < total_cost {
                return Err(ProgressionError::InsufficientResources {
                    resource: "arena_medals".to_string(),
                    required: total_cost,
                    available: u64::from(profile.arena_medals),
                });
            }
            profile.arena_medals -= total_cost as u32;
        }
        ShopCurrency::TowerEmblems => {
            if u64::from(profile.tower_emblems) < total_cost {
                return Err(ProgressionError::InsufficientResources {
                    resource: "tower_emblems".to_string(),
                    required: total_cost,
                    available: u64::from(profile.tower_emblems),
                });
            }
            profile.tower_emblems -= total_cost as u32;
        }
        ShopCurrency::SparkTokens => {
            spend_spark_tokens(profile, total_cost as u32)?;
        }
        ShopCurrency::FriendshipPoints => {
            if u64::from(profile.friendship_points) < total_cost {
                return Err(ProgressionError::InsufficientResources {
                    resource: "friendship_points".to_string(),
                    required: total_cost,
                    available: u64::from(profile.friendship_points),
                });
            }
            profile.friendship_points -= total_cost as u32;
        }
    }

    let total_reward_amount = def.reward_amount.saturating_mul(quantity);
    credit_resource(profile, def.reward_resource, total_reward_amount)?;
    *profile
        .shop_purchases
        .entry(item_id.to_string())
        .or_insert(0) += quantity;

    Ok(ShopBuyOutcome {
        item_id: item_id.to_string(),
        quantity,
        currency: def.currency,
        total_cost,
        reward_resource: def.reward_resource.to_string(),
        total_reward_amount,
    })
}

#[must_use]
pub fn list_synthesis_recipes() -> Vec<SynthesizeRecipe> {
    vec![
        SynthesizeRecipe {
            id: "synth_spirit_to_soul".to_string(),
            name: "Ngưng Tụ Hồn Hộ Vệ (4 Linh Thể → 1 Hồn Hộ Vệ)".to_string(),
            input_resource: "spirit_essence".to_string(),
            input_amount: 4,
            output_resource: "guardian_soul".to_string(),
            output_amount: 1,
            beri_fee: 80,
        },
        SynthesizeRecipe {
            id: "synth_shard_s_to_mega".to_string(),
            name: "Thăng Hoa Mảnh Mega (3 Mảnh Vạn Năng S → 1 Mảnh Mega)".to_string(),
            input_resource: "universal_shards_s".to_string(),
            input_amount: 3,
            output_resource: "universal_shards_mega".to_string(),
            output_amount: 1,
            beri_fee: 100,
        },
        SynthesizeRecipe {
            id: "synth_soul_to_spirit".to_string(),
            name: "Phân Giải Hồn Hộ Vệ (1 Hồn Hộ Vệ → 3 Linh Thể)".to_string(),
            input_resource: "guardian_soul".to_string(),
            input_amount: 1,
            output_resource: "spirit_essence".to_string(),
            output_amount: 3,
            beri_fee: 40,
        },
    ]
}

pub fn synthesize_material(
    profile: &mut PlayerProfile,
    recipe_id: &str,
    quantity: u32,
) -> Result<SynthesizeOutcome, ProgressionError> {
    if quantity == 0 || quantity > 50 {
        return Err(ProgressionError::InvalidOperation(
            "Số lần luyện kim phải từ 1..=50".to_string(),
        ));
    }
    let recipe = list_synthesis_recipes()
        .into_iter()
        .find(|r| r.id == recipe_id)
        .ok_or_else(|| {
            ProgressionError::InvalidOperation(format!("Không tìm thấy công thức '{recipe_id}'"))
        })?;

    let total_beri = recipe.beri_fee.saturating_mul(u64::from(quantity));
    if profile.beri < total_beri {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: total_beri,
            available: profile.beri,
        });
    }
    let total_input = recipe.input_amount.saturating_mul(quantity);
    match recipe.input_resource.as_str() {
        "spirit_essence" => {
            if profile.spirit_essence < total_input {
                return Err(ProgressionError::InsufficientResources {
                    resource: "spirit_essence".to_string(),
                    required: u64::from(total_input),
                    available: u64::from(profile.spirit_essence),
                });
            }
            profile.spirit_essence -= total_input;
        }
        "guardian_soul" => {
            if profile.guardian_soul < total_input {
                return Err(ProgressionError::InsufficientResources {
                    resource: "guardian_soul".to_string(),
                    required: u64::from(total_input),
                    available: u64::from(profile.guardian_soul),
                });
            }
            profile.guardian_soul -= total_input;
        }
        "universal_shards_s" => {
            if profile.universal_shards_s < total_input {
                return Err(ProgressionError::InsufficientResources {
                    resource: "universal_shards_s".to_string(),
                    required: u64::from(total_input),
                    available: u64::from(profile.universal_shards_s),
                });
            }
            profile.universal_shards_s -= total_input;
        }
        _ => {
            return Err(ProgressionError::InvalidOperation(
                "Công thức đầu vào chưa được hỗ trợ".to_string(),
            ));
        }
    }

    profile.beri -= total_beri;
    let output_gained = recipe.output_amount.saturating_mul(quantity);
    credit_resource(profile, &recipe.output_resource, output_gained)?;

    Ok(SynthesizeOutcome {
        recipe_id: recipe.id,
        quantity,
        output_resource: recipe.output_resource,
        output_gained,
        beri_spent: total_beri,
    })
}

fn resource_balance(profile: &PlayerProfile, key: &str) -> (String, u64) {
    match key {
        "beri" => ("Beri".to_string(), profile.beri),
        "exp_books" => ("Sách Kinh Nghiệm".to_string(), u64::from(profile.exp_books)),
        "astral_tickets" => (
            "Vé Triệu Hồi Tinh Tú".to_string(),
            u64::from(profile.astral_tickets),
        ),
        "spirit_essence" => (
            "Linh Thể Nguyên Tố".to_string(),
            u64::from(profile.spirit_essence),
        ),
        "guardian_soul" => (
            "Hồn Hộ Vệ Cổ Đại".to_string(),
            u64::from(profile.guardian_soul),
        ),
        "arena_medals" => (
            "Huy Hiệu Đấu Trường".to_string(),
            u64::from(profile.arena_medals),
        ),
        "tower_emblems" => (
            "Ấn Ký Tháp Chiến Thuật".to_string(),
            u64::from(profile.tower_emblems),
        ),
        "friendship_points" => (
            "Điểm Tình Bạn".to_string(),
            u64::from(profile.friendship_points),
        ),
        "universal_shards_s" => (
            "Mảnh Vạn Năng Bậc S".to_string(),
            u64::from(profile.universal_shards_s),
        ),
        "universal_shards_mega" => (
            "Mảnh Vạn Năng Bậc Mega".to_string(),
            u64::from(profile.universal_shards_mega),
        ),
        "element_stones_metal" => (
            "Đá Ngũ Hành · Kim".to_string(),
            u64::from(profile.element_stones.metal),
        ),
        "element_stones_wood" => (
            "Đá Ngũ Hành · Mộc".to_string(),
            u64::from(profile.element_stones.wood),
        ),
        "element_stones_water" => (
            "Đá Ngũ Hành · Thủy".to_string(),
            u64::from(profile.element_stones.water),
        ),
        "element_stones_fire" => (
            "Đá Ngũ Hành · Hỏa".to_string(),
            u64::from(profile.element_stones.fire),
        ),
        "element_stones_earth" => (
            "Đá Ngũ Hành · Thổ".to_string(),
            u64::from(profile.element_stones.earth),
        ),
        _ if key.starts_with("pet_shards_") => {
            let line = key.trim_start_matches("pet_shards_");
            (
                format!("Mảnh Pet dòng {line}"),
                u64::from(profile.shard_count(line)),
            )
        }
        _ => (key.to_string(), 0),
    }
}

/// Zero-Dead-End Inline Acquisition source finder for the Pet Upgrade / Evolution / Awakening UI.
#[must_use]
pub fn item_sources(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    resource_key: &str,
    deficit: u64,
    now_epoch_secs: u64,
) -> ItemSourceReport {
    let (display_name, current_balance) = resource_balance(profile, resource_key);
    let shop_offers: Vec<ShopItemView> = list_shop_items(profile, now_epoch_secs)
        .into_iter()
        .filter(|it| {
            it.reward_resource == resource_key
                || (resource_key.starts_with("pet_shards_")
                    && (it.reward_resource == "universal_shards_s"
                        || it.reward_resource == "universal_shards_mega"))
        })
        .collect();

    let synthesis_recipes: Vec<SynthesizeRecipe> = list_synthesis_recipes()
        .into_iter()
        .filter(|r| {
            r.output_resource == resource_key
                || (resource_key.starts_with("pet_shards_")
                    && r.output_resource == "universal_shards_mega")
        })
        .collect();

    let elem_filter: Option<Element> = match resource_key {
        "element_stones_metal" => Some(Element::Metal),
        "element_stones_wood" => Some(Element::Wood),
        "element_stones_water" => Some(Element::Water),
        "element_stones_fire" => Some(Element::Fire),
        "element_stones_earth" => Some(Element::Earth),
        _ => None,
    };

    let mut stage_drops = Vec::new();
    for stage in &catalog.stages {
        let matches = if let Some(el) = elem_filter {
            stage.per_win_rewards.element_stones.element == el
                && stage.per_win_rewards.element_stones.amount > 0
        } else if resource_key == "spirit_essence" {
            stage.per_win_rewards.spirit_essence > 0
        } else if resource_key == "guardian_soul" {
            stage.per_win_rewards.guardian_soul > 0
        } else if resource_key == "beri" || resource_key == "exp_books" {
            stage.per_win_rewards.beri > 0
        } else if let Some(line) = resource_key.strip_prefix("pet_shards_") {
            catalog
                .pet(&stage.milestone_pet_id)
                .is_some_and(|p| p.evolution_line == line)
        } else {
            false
        };
        if matches {
            let unlocked = is_stage_unlocked(catalog, profile, &stage.id).unwrap_or(false);
            let wins = profile.stage_progress.get(&stage.id).map_or(0, |s| s.wins);
            stage_drops.push(StageDropSource {
                stage_id: stage.id.clone(),
                stage_name: stage.name.clone(),
                region_id: stage.region_id.clone(),
                unlocked,
                can_sweep: unlocked && wins >= 1,
                reward_preview: format!(
                    "+{} Beri · +{} Đá {} · +{} Linh Thể{}",
                    stage.per_win_rewards.beri,
                    stage.per_win_rewards.element_stones.amount,
                    element_name(stage.per_win_rewards.element_stones.element),
                    stage.per_win_rewards.spirit_essence,
                    if stage.per_win_rewards.guardian_soul > 0 {
                        format!(" · +{} Hồn Hộ Vệ", stage.per_win_rewards.guardian_soul)
                    } else {
                        String::new()
                    }
                ),
            });
        }
    }
    stage_drops.truncate(5);

    let hint = if !shop_offers.is_empty() {
        "Có thể mua thẳng ngay tại đây (1 chạm) mà không cần rời màn hình Pet!".to_string()
    } else if !stage_drops.is_empty() {
        "Càn quét ải đã qua hoặc nhảy tới ải rơi nguyên liệu — hệ thống giữ nút quay lại màn hình nâng cấp Pet.".to_string()
    } else {
        "Thu thập qua Tháp Chiến Thuật, Boss Co-op, Banner Triệu Hồi hoặc Đấu Trường PvP."
            .to_string()
    };

    ItemSourceReport {
        resource_key: resource_key.to_string(),
        display_name,
        current_balance,
        deficit,
        shop_offers,
        synthesis_recipes,
        stage_drops,
        hint,
    }
}

/// Applies EXP Books and automatically levels a Pet up by `+1`, `+5`, or `Max` (`30`) levels.
pub fn use_exp_books(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
    target_levels: u8,
    now_epoch_secs: u64,
) -> Result<ExpBookOutcome, ProgressionError> {
    let steps = target_levels.clamp(1, catalog.progression.max_level);
    let initial = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?
        .level;
    if initial >= catalog.progression.max_level {
        return Err(ProgressionError::AlreadyMaxLevel {
            pet_id: pet_id.to_string(),
            max_level: catalog.progression.max_level,
        });
    }

    let mut books_used: u32 = 0;
    let mut exp_added: u32 = 0;
    let mut levels_gained: u8 = 0;
    let mut beri_spent: u64 = 0;

    for _ in 0..steps {
        let owned = profile.owned_pets.get(pet_id).expect("verified owned");
        if owned.level >= catalog.progression.max_level {
            break;
        }
        let lvl_entry = catalog
            .level_entry(owned.level)
            .ok_or(ProgressionError::InvalidLevel {
                pet_id: pet_id.to_string(),
                level: owned.level,
                max_level: catalog.progression.max_level,
            })?;
        if profile.beri < lvl_entry.beri_to_next {
            if levels_gained == 0 {
                return Err(ProgressionError::InsufficientResources {
                    resource: "beri".to_string(),
                    required: lvl_entry.beri_to_next,
                    available: profile.beri,
                });
            }
            break;
        }
        let exp_deficit = lvl_entry.exp_to_next.saturating_sub(owned.exp);
        let needed_books = exp_deficit.div_ceil(EXP_PER_BOOK);
        if needed_books > profile.exp_books {
            if levels_gained == 0 {
                return Err(ProgressionError::InsufficientResources {
                    resource: "exp_books".to_string(),
                    required: u64::from(needed_books),
                    available: u64::from(profile.exp_books),
                });
            }
            break;
        }
        if needed_books > 0 {
            profile.exp_books -= needed_books;
            let gained_exp = needed_books * EXP_PER_BOOK;
            profile.owned_pets.get_mut(pet_id).expect("verified").exp = profile
                .owned_pets
                .get(pet_id)
                .expect("verified")
                .exp
                .saturating_add(gained_exp);
            books_used += needed_books;
            exp_added += gained_exp;
        }
        let lvl_out = level_up_pet(catalog, profile, pet_id)?;
        levels_gained += 1;
        beri_spent += lvl_out.beri_spent;
        record_nurture_activity(profile, now_epoch_secs);
    }

    let new_level = profile.owned_pets.get(pet_id).expect("verified").level;
    Ok(ExpBookOutcome {
        pet_id: pet_id.to_string(),
        books_used,
        exp_added,
        levels_gained,
        previous_level: initial,
        new_level,
        beri_spent,
    })
}

/// Instant Stage Sweep (`x1 / x3 / x5`) for already-cleared PvE stages.
pub fn sweep_pve_stage(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    stage_id: &str,
    pet_id: &str,
    count: u8,
    now_epoch_secs: u64,
) -> Result<StageSweepOutcome, ProgressionError> {
    if count != 1 && count != 3 && count != 5 {
        return Err(ProgressionError::InvalidOperation(
            "Số lần Càn Quét phải là 1, 3 hoặc 5".to_string(),
        ));
    }
    let wins = profile.stage_progress.get(stage_id).map_or(0, |s| s.wins);
    if wins < 1 {
        return Err(ProgressionError::InvalidOperation(format!(
            "Cần thắng ải '{stage_id}' ít nhất 1 lần trước khi Càn Quét"
        )));
    }

    let mut total_beri = 0u64;
    let mut total_exp = 0u32;
    let mut total_element_stones = 0u32;
    let mut total_spirit_essence = 0u32;
    let mut total_guardian_soul = 0u32;
    let mut runs = Vec::with_capacity(usize::from(count));

    for _ in 0..count {
        let out = record_stage_victory(catalog, profile, stage_id, pet_id)?;
        record_pve_win_activity(profile, now_epoch_secs);
        total_beri += out.beri_gained;
        total_exp += out.exp_gained;
        total_element_stones += out.element_stones_gained;
        total_spirit_essence += out.spirit_essence_gained;
        total_guardian_soul += out.guardian_soul_gained;
        runs.push(out);
    }
    // Bonus EXP books for sweeping
    profile.exp_books = profile.exp_books.saturating_add(u32::from(count));

    Ok(StageSweepOutcome {
        stage_id: stage_id.to_string(),
        count,
        total_beri,
        total_exp,
        total_element_stones,
        total_spirit_essence,
        total_guardian_soul,
        runs,
    })
}
