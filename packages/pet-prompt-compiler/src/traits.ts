import type { SilhouetteAnchor } from './types';

export const TRAIT_CATEGORIES = [
  'body_proportion',
  'weapon_system',
  'back_structure',
  'headgear_crest',
  'outfit_armor',
  'palette_mode',
  'pose_trait',
  'expression_trait',
  'style_subtheme',
] as const;

export type TraitCategory = (typeof TRAIT_CATEGORIES)[number];

export interface TraitEntry {
  id: string;
  label: string;
  group: string;
  prompt: string;
  hasWings?: boolean;
  compactScale?: boolean;
  negative?: string[];
  builtin?: boolean;
}

export interface PetTraitRegistry {
  schema_version: '1.0.0';
  categories: Record<TraitCategory, TraitEntry[]>;
}

export type PetDesignTraitsSelection = Partial<Record<TraitCategory, string>>;

export interface SuggestedNewTrait extends TraitEntry {
  category: TraitCategory;
}

export const TRAIT_CATEGORY_META: Record<
  TraitCategory,
  { label: string; description: string }
> = {
  body_proportion: {
    label: '1. Tỷ lệ & Hình thể',
    description: 'Quyết định tỷ lệ đầu–thân và giải phẫu cốt lõi (SD, nhân hình, thú, rồng, thánh vật).',
  },
  weapon_system: {
    label: '2. Vũ khí & Trang bị',
    description: 'Độc lập hoàn toàn với cánh và lưng: đại kiếm, song pháo, giàn chữ X, kho binh khí...',
  },
  back_structure: {
    label: '3. Khung lưng & Cánh',
    description: 'Kiểm soát cấu trúc sau lưng và cờ hasWings (NO WINGS tự bật khi không chọn cánh).',
  },
  headgear_crest: {
    label: '4. Đầu, Sừng & Mũ',
    description: 'Điểm nhấn đỉnh đầu: bờm lửa, sừng trăng, mũ giáp cyber, mũ Kabuto, vương miện ấn...',
  },
  outfit_armor: {
    label: '5. Giáp & Trang phục',
    description: 'Lớp phủ thân chính: exo-suit, trọng giáp, đạo bào, váy dạ hội gothic, vảy tự nhiên...',
  },
  palette_mode: {
    label: '6. Phối màu Lõi',
    description: 'Cấu trúc tương phản màu sắc: đơn hệ hoặc song cực Nóng–Lạnh, Neon–Hắc diện thạch...',
  },
  pose_trait: {
    label: '7. Tư thế Mở rộng',
    description: 'Dáng đứng, lơ lửng khai hỏa, bổ nhào, ngồi ngai hay cuộn mình tấn công.',
  },
  expression_trait: {
    label: '8. Biểu cảm & Ánh mắt',
    description: 'Thần thái khuôn mặt: mặt nạ visor, gầm thét, mắt lõi thánh vật hay lạnh lùng kiêu kỳ.',
  },
  style_subtheme: {
    label: '9. Chủ đề Thẩm mỹ',
    description: 'Lớp gia vị thẩm mỹ bổ sung: Shogun, Hải vực, Đồng hồ hơi nước, Tinh tượng...',
  },
};

const TRAIT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;

export const DEFAULT_TRAIT_REGISTRY: PetTraitRegistry = {
  schema_version: '1.0.0',
  categories: {
    body_proportion: [
      {
        id: 'slender_epic_humanoid',
        label: 'Nhân hình Thanh mảnh (6.5–7 đầu)',
        group: 'Nhân hình',
        prompt:
          'slender 6.5-7 head aristocratic humanoid spirit framed at wide zoomed-out scale (tiny refined head < 1/12 canvas height, full body ~45-50% height) acting as the crisp jewel core inside expansive surrounding fantasy structures',
        builtin: true,
      },
      {
        id: 'compact_sd_warrior',
        label: 'Chiến binh SD Sắc cạnh (2.5–3.5 đầu)',
        group: 'Nhân hình',
        compactScale: true,
        prompt:
          'compact fierce 2.5-3.5 head sharp-edged anime SD mecha-fantasy fighter proportions (Pokiwar/Seer champion style) with angular gauntlets, tapered armored greaves, and bold sharp eye-visor silhouettes (never soft babyish anatomy)',
        negative: ['no soft baby toddler proportions', 'no cute round bubbly eyes'],
        builtin: true,
      },
      {
        id: 'heroic_martial_avatar',
        label: 'Thần Chiến Cân đối (4.5–5.5 đầu)',
        group: 'Nhân hình',
        prompt:
          'athletic 4.5-5.5 head martial avatar proportions with broad sharp shoulders, tapered waist, and agile warrior stance',
        builtin: true,
      },
      {
        id: 'colossal_armored_titan',
        label: 'Cự Nhân Trọng Giáp (Titan)',
        group: 'Nhân hình',
        prompt:
          'colossal heavyweight armored juggernaut silhouette with monumental shoulder-to-waist taper, massive gauntlets, and immovable citadel presence',
        builtin: true,
      },
      {
        id: 'mystic_doll_caster',
        label: 'Tiên Linh / Rối Ma (3.5–4.2 đầu)',
        group: 'Nhân hình',
        prompt:
          'delicate 3.5-4.2 head arcane doll-mage silhouette with stylized long sleeves or hovering poise centered inside surrounding mystic props',
        builtin: true,
      },
      {
        id: 'starter_critter_chibi',
        label: 'Thú Cưng Nhỏ Gọn (Chibi 1.5–2 đầu)',
        group: 'Nhân hình',
        compactScale: true,
        prompt:
          'compact charming 1.5-2.0 head starter creature proportions with clean readable silhouette, lively limbs, and crisp elemental charm',
        builtin: true,
      },
      {
        id: 'sleek_quadruped_beast',
        label: 'Mãnh Thú Bốn Chân Săn Mồi',
        group: 'Thú & Rồng',
        prompt:
          'lithe fierce quadruped predator anatomy (wolf, tiger, panther, or kirin) with muscular limbs, razor claws, and sweeping predatory spine',
        builtin: true,
      },
      {
        id: 'eastern_serpent_dragon',
        label: 'Long Thần Đông Á Uốn Chữ S',
        group: 'Thú & Rồng',
        prompt:
          'sinuous S-curved Eastern celestial dragon/serpent body with flowing dorsal fins, horned whiskered head, and dynamic looping tail inside frame',
        builtin: true,
      },
      {
        id: 'western_wyvern_drake',
        label: 'Ác Long / Phi Long Tây Phương',
        group: 'Thú & Rồng',
        prompt:
          'armored wyvern or horned drake physique with deep chest keel, spiked tail spear, and fierce reptilian jaw',
        builtin: true,
      },
      {
        id: 'avian_mythic_phoenix',
        label: 'Thần Điểu / Phượng Hoàng',
        group: 'Thú & Rồng',
        prompt:
          'regal raptor or mythic phoenix avian anatomy with aerodynamic crest-plumes, sharp talons, and sweeping tail feathers',
        builtin: true,
      },
      {
        id: 'armored_insectoid',
        label: 'Côn Trùng / Giáp Xác Chiến',
        group: 'Thú & Rồng',
        prompt:
          'segmented razor-edged mantis/beetle/scorpion exoskeleton anatomy with slender articulated legs and predatory thorax',
        builtin: true,
      },
      {
        id: 'abyssal_leviathan',
        label: 'Hải Thú / Thủy Quái Thâm Uyên',
        group: 'Thú & Rồng',
        prompt:
          'streamlined deep-sea leviathan or serpent-shark hybrid anatomy with sweeping hydro-fins and abyssal lantern tendrils',
        builtin: true,
      },
      {
        id: 'colossal_behemoth',
        label: 'Quái Thú Khổng Lồ Thiết Giáp',
        group: 'Thú & Rồng',
        prompt:
          'heavyweight siege-behemoth quadruped or gorilla-titan frame armored in tectonic plates and crest spikes',
        builtin: true,
      },
      {
        id: 'legless_elemental_spirit',
        label: 'Tinh Linh Nguyên Tố Không Chân',
        group: 'Nguyên tố & Hư không',
        prompt:
          'legless floating elemental/void phantom entity coalescing smoothly from a radiant armored bust down into razor-sharp swirling plasma tails',
        builtin: true,
      },
      {
        id: 'geometric_core_golem',
        label: 'Khối Kiến Tạo Lõi Năng Lượng',
        group: 'Nguyên tố & Hư không',
        prompt:
          'floating articulated construct formed from levitating angular stone/crystal armor shards orbiting a luminous glowing chest core',
        builtin: true,
      },
      {
        id: 'amorphous_slime_wisp',
        label: 'Sinh Thể Lỏng / Hồn Lửa Dị Hình',
        group: 'Nguyên tố & Hư không',
        prompt:
          'expressive viscous liquid-crystal or astral-slime silhouette sculpted with hard glossy cel-highlights and sharp floating droplet wisps',
        builtin: true,
      },
      {
        id: 'sentient_sacred_relic',
        label: 'Pháp Bảo / Thánh Vật Thành Tinh',
        group: 'Pháp bảo & Hợp thể',
        prompt:
          'non-biological sentient sacred artifact construct (floating astrolabe, spirit-bell, cursed blade, or lantern) animated by an inner glowing core eye',
        builtin: true,
      },
      {
        id: 'commander_and_guardian',
        label: 'Song Thể · Kỵ Sĩ & Thần Hộ Vệ',
        group: 'Pháp bảo & Hợp thể',
        prompt:
          'unified dual-entity composition pairing a crisp miniature herald/tamer in front with a towering spectral guardian construct looming directly behind',
        builtin: true,
      },
    ],
    weapon_system: [
      {
        id: 'unarmed_arcane',
        label: 'Không Vũ Khí · Thuần Pháp Thuật',
        group: 'Không vũ khí / Tự nhiên',
        prompt:
          'completely unarmed silhouette channeling pure energy, floating sparks, or sacred gestures in bare hands',
        negative: ['no handheld sword', 'no spear', 'no gun', 'no heavy blade'],
        builtin: true,
      },
      {
        id: 'natural_fangs_claws',
        label: 'Nanh Vuốt & Sừng Tự Nhiên',
        group: 'Không vũ khí / Tự nhiên',
        prompt:
          'relying purely on razor-sharp biological claws, fangs, horns, and spiked tail limbs without artificial handheld weapons',
        negative: ['no handheld sword', 'no gun'],
        builtin: true,
      },
      {
        id: 'greatblade_back_cross',
        label: 'Đại Kiếm Vắt Chéo Sau Lưng',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'one monumental oversized greatblade slung diagonally behind the back creating an unmistakable oblique X-silhouette across the torso',
        builtin: true,
      },
      {
        id: 'greatblade_forward_cleave',
        label: 'Cự Kiếm Vung Chém Phía Trước',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'oversized wide-profile rune greatsword brandished boldly forward in a dynamic sweeping slash arc',
        builtin: true,
      },
      {
        id: 'polearm_planted_pillar',
        label: 'Trường Thương / Kích Cắm Đất Trụ Lực',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'colossal ornate halberd or dragon-spear planted firmly at an anchor angle beside the wielder like a towering battle banner',
        builtin: true,
      },
      {
        id: 'colossal_scythe',
        label: 'Đại Lưỡi Hái Tử Thần',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'enormous crescent-bladed scythe arcing overhead with crisp geometric bevels and glowing energy edge',
        builtin: true,
      },
      {
        id: 'siege_hammer_mace',
        label: 'Cự Chùy / Búa Chiến Phá Thành',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'massive heavy-headed siege warhammer or flanged battle mace radiating kinetic weight and reactor vents',
        builtin: true,
      },
      {
        id: 'tower_shield_lance',
        label: 'Thuẫn Tháp & Thương Kỵ Sĩ',
        group: 'Cận chiến đơn ngoại cỡ',
        prompt:
          'formidable geometric fortress tower-shield paired with a sharp piercing jousting lance',
        builtin: true,
      },
      {
        id: 'dual_blades_daggers',
        label: 'Song Kiếm / Song Đao Sắc Lẹm',
        group: 'Song vũ khí & Bất đối xứng',
        prompt:
          'wielding matched twin jagged blades or twin reverse-grip plasma daggers positioned in aggressive X-stance angles',
        builtin: true,
      },
      {
        id: 'dual_heavy_cannons',
        label: 'Song Trọng Pháo Gắn Tay / Vai',
        group: 'Song vũ khí & Bất đối xứng',
        prompt:
          'twin heavy oversized mechanical/elemental energy cannons mounted symmetrically beside both forearms or shoulders with glowing muzzles',
        builtin: true,
      },
      {
        id: 'asymmetric_monster_claw',
        label: 'Một Tay Cự Trảo / Càng Quái Thú',
        group: 'Song vũ khí & Bất đối xứng',
        prompt:
          'one colossal oversized serrated monster claw or scythe-arm 2.5x larger than the agile off-hand creating stark left-right asymmetry',
        builtin: true,
      },
      {
        id: 'spectral_energy_limb',
        label: 'Cự Thủ Ma Thuật Bán Trong Suốt',
        group: 'Song vũ khí & Bất đối xứng',
        prompt:
          'one towering hard-edged translucent energy gauntlet or phantom arm projecting out from a rune cuff around the wielder',
        builtin: true,
      },
      {
        id: 'whip_chain_blade',
        label: 'Xích Đao / Roi Kiếm Uốn Lượn',
        group: 'Song vũ khí & Bất đối xứng',
        prompt:
          'segmented razor chain-blade or crystalline energy whip snaking dynamically in sweeping S-curves around the stance',
        builtin: true,
      },
      {
        id: 'quad_x_cannon_arsenal',
        label: 'Giàn 4 Trọng Pháo Xếp Chữ X (Đa Vũ Khí)',
        group: 'Đa vũ khí & Giàn pháo',
        prompt:
          'four colossal oversized articulated heavy energy cannons/rail-pods mounted behind and around the core figure in a wide diagonal X-formation (2 upper, 2 lower towering 2.5-3.5x larger than the core body), showcasing mismatched dual-energy barrel markings and glowing core vents',
        builtin: true,
      },
      {
        id: 'floating_blade_swarm',
        label: 'Trận Vạn Kiếm Bay Quanh Lưng',
        group: 'Đa vũ khí & Giàn pháo',
        prompt:
          'multi-tiered radial arsenal of sharp floating spirit-swords or elemental daggers fanned behind the figure like a lethal blade halo',
        builtin: true,
      },
      {
        id: 'orbital_funnel_bits',
        label: 'Cụm Drone / Funnel Pháo Bay Quỹ Đạo',
        group: 'Đa vũ khí & Giàn pháo',
        prompt:
          'swarm of sleek autonomous floating magitech drone pods and prism laser turrets hovering in precision formation around the character',
        builtin: true,
      },
      {
        id: 'mixed_floating_armory',
        label: 'Kho Binh Khí Hỗn Hợp (Kiếm–Thương–Pháo–Khiên)',
        group: 'Đa vũ khí & Giàn pháo',
        prompt:
          'asymmetrical floating weapon-rack aura combining varied greatswords, halberds, shields, and cannons levitating at dramatic diagonal angles behind the hero',
        builtin: true,
      },
      {
        id: 'astral_bow_greatbow',
        label: 'Cự Cung Tinh Tú / Nỏ Năng Lượng',
        group: 'Tầm xa & Pháp khí',
        prompt:
          'sweeping ornate crescent greatbow with taut glowing light-string and faceted elemental energy arrow poised to loose',
        builtin: true,
      },
      {
        id: 'railgun_sniper_lance',
        label: 'Siêu Pháo Trường Bắn Tỉa (Rail-Cannon)',
        group: 'Tầm xa & Pháp khí',
        prompt:
          'extra-long high-tech split-barrel magitech railgun/launcher braced forward with glowing accelerator coils',
        builtin: true,
      },
      {
        id: 'grimoire_orbs_lantern',
        label: 'Thánh Thư / Đèn Lồng / Châu Ngọc Bay',
        group: 'Tầm xa & Pháp khí',
        prompt:
          'levitating arcane grimoire, glowing spirit lantern, or orbiting crystal pearls channeled gracefully beside the figure',
        builtin: true,
      },
    ],
    back_structure: [
      {
        id: 'none_clean_silhouette',
        label: 'Trống Sau Lưng · Tôn Dáng Gốc',
        group: 'Tối giản',
        hasWings: false,
        prompt:
          'clean uncluttered back profile keeping complete visual focus on primary anatomy, armor, and held equipment without wings',
        builtin: true,
      },
      {
        id: 'wings_wide_feathered',
        label: 'Cánh Lông Vũ Xòe Rộng Uy Nghi',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'colossal stylized cel-vector feathered wings sweeping wide 3x torso width above and outward with crisp layered plumage silhouettes',
        builtin: true,
      },
      {
        id: 'wings_dragon_bat',
        label: 'Cánh Màng Rồng / Ác Quỷ Gai Sắc',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'broad jagged draconic/demon membrane wings framed by sharp armored wing-spurs and luminous elemental veins',
        builtin: true,
      },
      {
        id: 'wings_mecha_prism_shards',
        label: 'Cánh Cơ Khí / Pha Lê Tách Mảnh Rời',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'colossal multi-tiered cyber-crystal blade-wings built from detached articulated prism-feather modules and clean alloy struts fanning outward',
        builtin: true,
      },
      {
        id: 'wings_mantle_cocoon',
        label: 'Cánh Ôm Cuộn Như Áo Choàng Hoàng Gia',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'sculpted giant wings curving inward around the shoulders and lower body like a regal high-collared cloak-mantle or crescent cocoon',
        builtin: true,
      },
      {
        id: 'wings_asymmetric_broken',
        label: 'Cánh Bất Đối Xứng (1 Toàn Phần – 1 Vỡ Mảnh)',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'dramatic asymmetrical wing silhouette with one monumental full wing balanced against shattered floating crystal/energy wing shards on the opposite side',
        builtin: true,
      },
      {
        id: 'wings_insect_translucent',
        label: 'Cánh Côn Trùng Trong Suốt Ánh Kim',
        group: 'Cánh (<= 25%)',
        hasWings: true,
        prompt:
          'razor-crisp iridescent translucent insectoid wing blades veined with glowing geometric filigree',
        builtin: true,
      },
      {
        id: 'ribbons_baroque_scroll',
        label: 'Dải Lụa Uốn Sóng & Hoa Văn Baroque Lớn',
        group: 'Lụa, Đuôi & Choàng',
        hasWings: false,
        prompt:
          'colossal S-curved glossy decorative scrollwork crests and wide flowing two-tone silk ribbons framing the small core figure horizontally without wings',
        builtin: true,
      },
      {
        id: 'multi_tail_fan',
        label: 'Đa Đuôi Xòe Quạt / Đuôi Hồ Ly Khổng Lồ',
        group: 'Lụa, Đuôi & Choàng',
        hasWings: false,
        prompt:
          'lush multi-tiered spirit tails (3 to 9 sweeping armored/flaming tails) fanning cleanly upward and outward behind the figure without wings',
        builtin: true,
      },
      {
        id: 'billowing_war_cape',
        label: 'Áo Choàng Chiến Tung Bay Rách Mép',
        group: 'Lụa, Đuôi & Choàng',
        hasWings: false,
        prompt:
          'dramatic windswept tattered battle cape or high-collared scarf sweeping broadly to the side to anchor a wide heroic silhouette',
        builtin: true,
      },
      {
        id: 'concentric_mandala_rings',
        label: 'Ấn Trận / Vòng Thiên Cầu Đồng Tâm',
        group: 'Ấn trận, Vòng & Dây xích',
        hasWings: false,
        prompt:
          'crisp levitating geometric rune-rings and celestial astrolabe arcs revolving cleanly behind the back without bird/bat wings',
        builtin: true,
      },
      {
        id: 'hanging_crystal_chains',
        label: 'Dây Xích Tinh Thể & Chuông Sao Treo',
        group: 'Ấn trận, Vòng & Dây xích',
        hasWings: false,
        prompt:
          'ornate floating arches suspending dangling faceted crystal pendants, star-chains, and glowing talisman bells behind the figure',
        builtin: true,
      },
      {
        id: 'floating_monolith_pillars',
        label: 'Cột Đá Cổ / Thánh Bia Lơ Lửng Sau Lưng',
        group: 'Ấn trận, Vòng & Dây xích',
        hasWings: false,
        prompt:
          'heavy rune-carved floating monolith slabs or obsidian obelisk shards arranged in an imposing arch behind the shoulders',
        builtin: true,
      },
      {
        id: 'elemental_vortex_cyclone',
        label: 'Lốc Xoáy Nguyên Tố Sắc Cạnh Cuộn Đứng',
        group: 'Xoáy năng lượng & Cơ khí',
        hasWings: false,
        prompt:
          'sharp hard-edged rising elemental cyclone/plasma wave framing the silhouette from ground to shoulders without wings',
        builtin: true,
      },
      {
        id: 'twin_dragon_streams',
        label: 'Song Long Năng Lượng Quấn Hai Bên',
        group: 'Xoáy năng lượng & Cơ khí',
        hasWings: false,
        prompt:
          'twin contrasting ribbons of sculpted spirit dragons/elemental flames spiraling symmetrically or diagonally around the core figure',
        builtin: true,
      },
      {
        id: 'mecha_thruster_backpack',
        label: 'Động Cơ Phản Lực & Giá Treo Vũ Khí Sau Lưng',
        group: 'Xoáy năng lượng & Cơ khí',
        hasWings: false,
        prompt:
          'armored dorsal mecha-mount rig with angular booster vents and weapon-arm articulated pylons extending behind the shoulders (no feathered or bird wings)',
        builtin: true,
      },
    ],
    headgear_crest: [
      {
        id: 'none_natural_hair',
        label: 'Tóc / Đầu Tự Nhiên Không Mũ',
        group: 'Tự nhiên',
        prompt: 'swept expressive hair or sleek natural head crest cleanly framed without heavy headgear',
        builtin: true,
      },
      {
        id: 'spiky_flame_mane',
        label: 'Bờm Tóc Gai Sắc / Ngọn Lửa Bùng',
        group: 'Tự nhiên',
        prompt: 'dramatic wild spiky crimson/elemental hair-mane flaring sharply upward like stylized vector flames',
        builtin: true,
      },
      {
        id: 'crescent_demon_horns',
        label: 'Sừng Trăng Khuyết / Sừng Ác Quỷ Lớn',
        group: 'Sừng & Thú',
        prompt: 'oversized glossy curved crescent horns arching symmetrically from the brow/temples',
        builtin: true,
      },
      {
        id: 'dragon_antler_crown',
        label: 'Sừng Rồng Phân Nhánh Uy Nghi',
        group: 'Sừng & Thú',
        prompt: 'branching carved jade/coral dragon antlers crowning the head with glowing tips',
        builtin: true,
      },
      {
        id: 'beast_skull_mask',
        label: 'Mặt Nạ Đầu Lâu Thú / Bờm Hoang Dã',
        group: 'Sừng & Thú',
        prompt: 'sleek tribal bone skull-crest helm worn high on the brow with fierce glowing eyes beneath',
        builtin: true,
      },
      {
        id: 'cyber_visor_helm',
        label: 'Mũ Giáp Cyber Có Kính Visor Phát Sáng',
        group: 'Cơ khí & Chiến giáp',
        prompt: 'angular futuristic battle helmet with sleek illuminated V-crest fins and glowing optical visor slit',
        builtin: true,
      },
      {
        id: 'shogun_kabuto_crest',
        label: 'Mũ Chiến Tướng Quân (Kabuto Sừng Vàng)',
        group: 'Cơ khí & Chiến giáp',
        prompt: 'ornate armored shogun kabuto helmet crowned with wide sweeping crescent metal crest horns',
        builtin: true,
      },
      {
        id: 'celestial_halo_diadem',
        label: 'Vương Miện Thần Thánh / Trâm Ngọc',
        group: 'Hoàng gia & Thần bí',
        prompt: 'refined celestial gold-crystal diadem and sleek starlight hairpins accentuating noble poise',
        builtin: true,
      },
      {
        id: 'floral_crystal_tiara',
        label: 'Hoa Tinh Thể & Ruy-băng Cài Đầu',
        group: 'Hoàng gia & Thần bí',
        prompt: 'ornate luminous faceted crystal blossom and layered satin bow ornamenting one side of the crown',
        builtin: true,
      },
      {
        id: 'jester_witch_hat',
        label: 'Mũ Phù Thủy / Mũ Hề Bất Đối Xứng',
        group: 'Hoàng gia & Thần bí',
        prompt: 'dramatic oversized pointed witch or phantom-jester hat tilted rakishly with dangling star charms',
        builtin: true,
      },
      {
        id: 'floating_rune_crown',
        label: 'Vương Miện Mảnh Ấn Lơ Lửng Rời Đầu',
        group: 'Hoàng gia & Thần bí',
        prompt: 'detached geometric rune-crown shards hovering cleanly a few inches above the head',
        builtin: true,
      },
      {
        id: 'blindfold_mystic_veil',
        label: 'Băng Mắt Thần Bí / Mạng Che Mặt Tinh Tú',
        group: 'Hoàng gia & Thần bí',
        prompt: 'ornate rune-embroidered mystic blindfold or translucent star-veil framing serene diviner features',
        builtin: true,
      },
    ],
    outfit_armor: [
      {
        id: 'natural_fur_scales',
        label: 'Lông / Vảy Tự Nhiên & Phù Văn',
        group: 'Sinh vật',
        prompt: 'sleek natural fur, scales, or chitin ridges accented only by glowing elemental markings without human clothes',
        builtin: true,
      },
      {
        id: 'crystalline_carapace',
        label: 'Vỏ Giáp Tinh Thể Phản Chiếu',
        group: 'Sinh vật',
        prompt: 'faceted translucent gem-crystal carapace plates interlocked cleanly across shoulders, chest, and limbs',
        builtin: true,
      },
      {
        id: 'sleek_mecha_exosuit',
        label: 'Giáp Chiến Cơ Khí Gọn Sắc (Mecha Suit)',
        group: 'Chiến giáp & Cyber',
        prompt: 'segmented high-contrast futuristic exo-armor with crisp white/metallic bevels, glowing chest reactor, and articulated gauntlets',
        builtin: true,
      },
      {
        id: 'heavy_juggernaut_plate',
        label: 'Trọng Giáp Pháo Đài Siêu Dày',
        group: 'Chiến giáp & Cyber',
        prompt: 'towering heavy knight/citadel armor with colossal layered pauldrons, chest bulwark, and bolted iron plates',
        builtin: true,
      },
      {
        id: 'cyber_street_tactical',
        label: 'Áo Khoác Techwear & Dây Đai Cyber',
        group: 'Chiến giáp & Cyber',
        prompt: 'modern fantasy cropped cyber-jacket, asymmetric utility straps, and neon trim over sleek combat leggings',
        builtin: true,
      },
      {
        id: 'shogun_lamellar_armor',
        label: 'Chiến Giáp Võ Sĩ Đạo (Lamellar)',
        group: 'Chiến giáp & Cyber',
        prompt: 'layered Eastern warrior lamellar plates, spiked tassets, and bold knotted battle cord accents',
        builtin: true,
      },
      {
        id: 'xianxia_flowing_robes',
        label: 'Đạo Bào Tiên Hiệp Tà Rộng Bay',
        group: 'Lễ phục & Huyền huyễn',
        prompt: 'layered Xianxia martial cultivator tunic with crisp diagonal lapels, jade waist-pendant, and trailing hem tails',
        builtin: true,
      },
      {
        id: 'gothic_couture_gown',
        label: 'Váy Dạ Hội Gothic Hai Tông Màu',
        group: 'Lễ phục & Huyền huyễn',
        prompt: 'asymmetrical sleeveless high-fashion gothic fantasy dress with sharp petal-cut layered skirt revealing vivid contrasting inner lining',
        builtin: true,
      },
      {
        id: 'royal_paladin_mantle',
        label: 'Áo Choàng Thánh Kỵ Sĩ Hoàng Gia',
        group: 'Lễ phục & Huyền huyễn',
        prompt: 'regal asymmetric half-cloak mantle clasped over sleek ceremonial breastplate and long thigh-high greaves',
        builtin: true,
      },
      {
        id: 'detached_floating_sleeves',
        label: 'Tay Áo Rời Lơ Lửng (Tiên Linh)',
        group: 'Lễ phục & Huyền huyễn',
        prompt: 'gravity-defying wide detached sleeves suspended beside slender bare shoulders by glowing star/prism nodes',
        builtin: true,
      },
      {
        id: 'astral_ribbon_shroud',
        label: 'Lụa Tinh Vân Quấn Thân Siêu Thực',
        group: 'Lễ phục & Huyền huyễn',
        prompt: 'ethereal layered cosmic silk wraps dissolving outward into luminous geometric star-ribbons',
        builtin: true,
      },
      {
        id: 'tribal_bone_totem',
        label: 'Trang Phục Bộ Lạc · Xương & Lông Thú',
        group: 'Hoang dã',
        prompt: 'primal hunter wraps adorned with carved fangs, war-paint chevrons, and braided totem cords',
        builtin: true,
      },
    ],
    palette_mode: [
      {
        id: 'element_signature',
        label: 'Thuần Hệ Ngũ Hành (Theo Element)',
        group: 'Tiêu chuẩn',
        prompt: 'cohesive element-driven two-tone vector palette anchored in the Pet element hue with sharp white-hot core highlights',
        builtin: true,
      },
      {
        id: 'dual_hot_cold_contrast',
        label: 'Song Cực Nóng–Lạnh (Cam/Đỏ × Xanh/Tím)',
        group: 'Tương phản kép',
        prompt: 'high-impact dual-polarity color contrast pairing blazing magma orange-crimson accents on one weapon/side with electric cobalt-cyan energy on the opposite side over gunmetal steel',
        builtin: true,
      },
      {
        id: 'obsidian_neon_pop',
        label: 'Đen Tuyền Hắc Diện × Neon Rực',
        group: 'Tương phản kép',
        prompt: 'deep midnight-obsidian base armor sliced by razor-bright electric neon energy seams for intense figure-ground pop',
        builtin: true,
      },
      {
        id: 'pearl_gold_celestial',
        label: 'Trắng Ngọc Trai × Vàng Kim Hoàng Đạo',
        group: 'Thần thánh / Cao cấp',
        prompt: 'luminous pearl-ivory primary surfaces trimmed cleanly with crisp celestial gold bevels and cool azure highlights',
        builtin: true,
      },
      {
        id: 'abyssal_violet_cyan',
        label: 'Tím Thâm Uyên × Hồng Neon × Lam Điện',
        group: 'Thần thánh / Cao cấp',
        prompt: 'saturated midnight-indigo and deep plum tones offset by electric cyan inner linings and luminous magenta filigree highlights',
        builtin: true,
      },
      {
        id: 'crimson_charcoal_ember',
        label: 'Than Chì × Đỏ Thẫm × Vàng Than Hồng',
        group: 'Chiến đấu rực cháy',
        prompt: 'forged charcoal-steel shadows lit by deep scarlet plating and incandescent amber-gold glowing cracks',
        builtin: true,
      },
      {
        id: 'emerald_jade_gold',
        label: 'Ngọc Bích Lục × Xanh Bạc Hà × Vàng Cổ',
        group: 'Tự nhiên / Tiên hiệp',
        prompt: 'faceted translucent jade-emerald greens harmonized with crisp mint rim-lights and subtle antique gold accents',
        builtin: true,
      },
      {
        id: 'prismatic_iridescent',
        label: 'Lăng Kính Cầu Vồng (Galaxy Prism)',
        group: 'Thần thánh / Cao cấp',
        prompt: 'crisp holographic cel-blocked pastel cyan, violet, and pearl-pink prism facets anchored by dark indigo ink contours',
        builtin: true,
      },
    ],
    pose_trait: [
      {
        id: 'hover_gunner_salvo',
        label: 'Lơ Lửng Khai Hỏa Đa Hướng (X-Arsenal)',
        group: 'Tác chiến & Bùng nổ',
        prompt: 'mid-air battle hover bracing forward at a sharp dynamic tilt as dorsal cannons or floating weapons fan out ready to unleash a full salvo',
        builtin: true,
      },
      {
        id: 'aerial_dive_slash',
        label: 'Bổ Nhào Chém Xéo Từ Trên Cao',
        group: 'Tác chiến & Bùng nổ',
        prompt: 'high-speed diagonal aerial dive slash with swept-back limbs, trailing cape/ribbons, and leading weapon edge aimed forward',
        builtin: true,
      },
      {
        id: 'dynamic_strike',
        label: 'Lao Xung Kích / Vung Đòn Mạnh Mẽ',
        group: 'Tác chiến & Bùng nổ',
        prompt: 'explosive combat lunge mid-action with sharply twisted torso, sweeping limbs, and lethal offensive momentum',
        builtin: true,
      },
      {
        id: 'mighty_surge',
        label: 'Gồng Lực Bùng Nổ Uy Thế',
        group: 'Tác chiến & Bùng nổ',
        prompt: 'commanding power-surge stance with shoulders squared, head tilted proudly, and elemental aura erupting around the body',
        builtin: true,
      },
      {
        id: 'colossus_guard',
        label: 'Thế Trụ Vững Bất Khả Xâm Phạm',
        group: 'Phòng thủ & Thú săn',
        prompt: 'rooted heavyweight bastion stance planted solidly with lowered center of gravity and fortified guard readiness',
        builtin: true,
      },
      {
        id: 'predator_prowl',
        label: 'Rình Mồi Sát Đất Sẵn Sàng Vồ',
        group: 'Phòng thủ & Thú săn',
        prompt: 'low-crouched predatory prowl with spine arched in coiled tension ready to spring across the arena',
        builtin: true,
      },
      {
        id: 'coiled_spiral_rise',
        label: 'Cuộn Xoắn Thân Vươn Cao Chữ S',
        group: 'Phòng thủ & Thú săn',
        prompt: 'powerful S-curved body coiling upward around a vertical axis before rearing the head and claws toward the opponent',
        builtin: true,
      },
      {
        id: 'serene_drift',
        label: 'Thư Thái Thả Trôi Không Trọng Lực',
        group: 'Thư thái & Thanh tao',
        prompt: 'weightless relaxed mid-air drift with gently arched back and unhurried limbs trailing effortlessly in zero gravity',
        builtin: true,
      },
      {
        id: 'gentle_grace',
        label: 'Nhẹ Nhàng Thanh Tao / Nâng Pháp Khí',
        group: 'Thư thái & Thanh tao',
        prompt: 'poised graceful posture tilting gently with delicate finger gestures, cradling light or trailing silk effortlessly',
        builtin: true,
      },
      {
        id: 'perched_leisure',
        label: 'Tựa Nhàn Nhã Trên Vòng Ấn / Cánh',
        group: 'Thư thái & Thanh tao',
        prompt: 'casually perched or seated sideways in mid-air atop a crescent crest, ribbon loop, or floating orb with legs crossed relaxedly',
        builtin: true,
      },
      {
        id: 'throne_recline',
        label: 'Ngả Lưng Vương Giả Trên Ngai Lơ Lửng',
        group: 'Thư thái & Thanh tao',
        prompt: 'imperial sideways recline lounging fearlessly mid-air like an untouchable monarch surveying the battlefield',
        builtin: true,
      },
      {
        id: 'sovereign_command',
        label: 'Đứng Thẳng Uy Nghi Hạ Lệnh',
        group: 'Uy nghi & Huyền bí',
        prompt: 'towering regal upright posture hovering with chin slightly raised and commanding hand gesture radiating authority',
        builtin: true,
      },
      {
        id: 'acrobatic_twist',
        label: 'Xoay Người Nhào Lộn Tinh Quái',
        group: 'Uy nghi & Huyền bí',
        prompt: 'playful weightless mid-air twist or upside-down tilt full of trickster kinetic energy',
        builtin: true,
      },
      {
        id: 'sacred_meditation',
        label: 'Thiền Định / Xoay Đồng Tâm Thần Thánh',
        group: 'Uy nghi & Huyền bí',
        prompt: 'centered transcendent lotus/mandala stillness radiating serene geometric balance',
        builtin: true,
      },
    ],
    expression_trait: [
      {
        id: 'fierce_battle',
        label: 'Uy Mãnh · Chiến Đấu Sắc Bén',
        group: 'Chiến đấu',
        prompt: 'razor-sharp fierce narrowed eyes locked in fearless combat focus',
        builtin: true,
      },
      {
        id: 'masked_glowing_visor',
        label: 'Mặt Nạ Chiến Giáp · Mắt Visor Sáng',
        group: 'Chiến đấu',
        prompt: 'armored battle mask/visor concealing the lower face while piercing glowing cyber/crimson eyes gleam intensely beneath the brow crest',
        builtin: true,
      },
      {
        id: 'feral_roar',
        label: 'Gầm Thét Nanh Sắc Hung Hãn',
        group: 'Chiến đấu',
        prompt: 'snarling open-jaw roar baring crystalline fangs and blazing elemental fury inside the maw',
        builtin: true,
      },
      {
        id: 'aloof_regal',
        label: 'Lạnh Lùng · Kiêu Kỳ Hoàng Gia',
        group: 'Cao quý / Thần bí',
        prompt: 'cool aloof narrow almond eyes with untouchable aristocratic composure',
        builtin: true,
      },
      {
        id: 'gentle_dreamy',
        label: 'Dịu Dàng · Mộng Mơ Trầm Lắng',
        group: 'Cao quý / Thần bí',
        prompt: 'soft wistful half-lidded gaze radiating poetic warmth and serene calm',
        builtin: true,
      },
      {
        id: 'eyes_closed_serene',
        label: 'Nhắm Mắt · Bình Thản Siêu Thoát',
        group: 'Cao quý / Thần bí',
        prompt: 'eyes peacefully closed with crisp delicate lashes conveying timeless calm untouched by battle',
        builtin: true,
      },
      {
        id: 'divine_stoic',
        label: 'Thần Thánh · Vô Cảm Tối Cao',
        group: 'Cao quý / Thần bí',
        prompt: 'emotionless luminous deity gaze radiating cosmic stillness',
        builtin: true,
      },
      {
        id: 'single_core_eye',
        label: 'Một Con Mắt Lõi Ấn Trung Tâm (Relic Eye)',
        group: 'Cao quý / Thần bí',
        prompt: 'one intricate luminous geometric core-eye embedded cleanly at the center of the relic/helm',
        builtin: true,
      },
      {
        id: 'mischievous_smirk',
        label: 'Tinh Quái · Cười Nhếch Mép',
        group: 'Biểu cảm động',
        prompt: 'cunning asymmetrical smirk paired with sly gleaming narrowed eyes',
        builtin: true,
      },
      {
        id: 'playful_grin',
        label: 'Nhí Nhảnh · Tươi Vui Sảng Khoái',
        group: 'Biểu cảm động',
        prompt: 'bright energetic grin with expressive lively eyes brimming with heroic enthusiasm',
        builtin: true,
      },
    ],
    style_subtheme: [
      {
        id: 'none',
        label: 'Chuẩn Pokiwar (Không thêm sub-theme)',
        group: 'Tiêu chuẩn',
        prompt: 'pure signature Pokiwar/AoQi Asian Flash RPG aesthetic without extra sub-genre dressing',
        builtin: true,
      },
      {
        id: 'cyber_neon_mecha',
        label: 'Siêu Cơ Khí · Đèn Lõi Cyber',
        group: 'Sci-Fantasy',
        prompt: 'accented with high-precision cybernetic panel lines, illuminated energy gauges, and futuristic booster geometry',
        builtin: true,
      },
      {
        id: 'astral_star_seer',
        label: 'Tinh Tượng · Chiêm Tinh Vũ Trụ',
        group: 'Huyền huyễn',
        prompt: 'accented with celestial zodiac constellations, crescent moon dial motifs, and crisp starlight sparkles',
        builtin: true,
      },
      {
        id: 'samurai_shogun',
        label: 'Võ Sĩ Đạo · Tướng Quân Chiến Quốc',
        group: 'Á Đông',
        prompt: 'accented with sharp Edo warlord crests, braided armor cords, and windswept banner motifs',
        builtin: true,
      },
      {
        id: 'xianxia_immortal',
        label: 'Tiên Hiệp · Thần Tiên Cổ Kiếm',
        group: 'Á Đông',
        prompt: 'accented with jade cloud-scroll carvings, spirit talisman seals, and timeless sword-immortal elegance',
        builtin: true,
      },
      {
        id: 'baroque_dark_fantasy',
        label: 'Gothic Baroque · Dạ Hội Bóng Đêm',
        group: 'Huyền bí',
        prompt: 'accented with curling thorn-rose filigree, shattered stained-glass shards, and dramatic midnight ribbons',
        builtin: true,
      },
      {
        id: 'abyssal_nautical',
        label: 'Hải Vực Thâm Uyên · Thủy Quái',
        group: 'Thiên nhiên & Cổ đại',
        prompt: 'accented with bioluminescent deep-sea coral fins, hydro-vortex rings, and pearl-tipped barnacle armor',
        builtin: true,
      },
      {
        id: 'ancient_desert_pharaoh',
        label: 'Cổ Ai Cập · Sa Mạc Thái Dương',
        group: 'Thiên nhiên & Cổ đại',
        prompt: 'accented with golden scarab/sun-disk reliefs, stepped obelisk plates, and glowing turquoise hieroglyph lines',
        builtin: true,
      },
      {
        id: 'steampunk_clockwork',
        label: 'Bánh Răng Đồng Hồ · Hơi Nước Cổ Điển',
        group: 'Sci-Fantasy',
        prompt: 'accented with crisp brass escapement gears, luminous cyan clock hands, and stylized pressurized valves',
        builtin: true,
      },
      {
        id: 'primal_volcanic_beast',
        label: 'Nham Thạch Nguyên Thủy · Man Hoang',
        group: 'Thiên nhiên & Cổ đại',
        prompt: 'accented with jagged magma-fissure rock plating, tribal bone charms, and untamed primal fury',
        builtin: true,
      },
    ],
  },
};

export function validateTraitEntry(
  input: unknown,
): { valid: true; entry: TraitEntry } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Trait entry must be an object'] };
  }
  const raw = input as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const group = typeof raw.group === 'string' && raw.group.trim() ? raw.group.trim() : 'Tùy chỉnh';
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';

  if (!TRAIT_ID_RE.test(id)) {
    errors.push('Trait id must match /^[a-z0-9][a-z0-9_-]{1,63}$/');
  }
  if (!label) {
    errors.push('Trait label is required');
  }
  if (!prompt) {
    errors.push('Trait prompt descriptor is required');
  }
  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const negative = Array.isArray(raw.negative)
    ? raw.negative
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : undefined;

  return {
    valid: true,
    entry: {
      id,
      label,
      group,
      prompt,
      ...(typeof raw.hasWings === 'boolean' ? { hasWings: raw.hasWings } : {}),
      ...(typeof raw.compactScale === 'boolean' ? { compactScale: raw.compactScale } : {}),
      ...(negative && negative.length > 0 ? { negative } : {}),
      ...(typeof raw.builtin === 'boolean' ? { builtin: raw.builtin } : {}),
    },
  };
}

export function mergeTraitRegistry(
  base: PetTraitRegistry,
  custom: Partial<{
    schema_version: string;
    categories: Partial<Record<TraitCategory, unknown[]>>;
  }> | null | undefined,
): PetTraitRegistry {
  const nextCategories = {} as Record<TraitCategory, TraitEntry[]>;
  for (const category of TRAIT_CATEGORIES) {
    const map = new Map<string, TraitEntry>();
    for (const item of base.categories[category] ?? []) {
      map.set(item.id, { ...item, builtin: item.builtin ?? true });
    }
    const rawList = custom?.categories?.[category];
    if (Array.isArray(rawList)) {
      for (const rawItem of rawList) {
        const checked = validateTraitEntry(rawItem);
        if (checked.valid) {
          const existing = map.get(checked.entry.id);
          map.set(checked.entry.id, {
            ...checked.entry,
            builtin: existing?.builtin ?? checked.entry.builtin ?? false,
          });
        }
      }
    }
    nextCategories[category] = Array.from(map.values());
  }
  return {
    schema_version: '1.0.0',
    categories: nextCategories,
  };
}

export function findTrait(
  registry: PetTraitRegistry,
  category: TraitCategory,
  id: string | undefined,
): TraitEntry | null {
  if (!id) return null;
  return registry.categories[category]?.find((item) => item.id === id) ?? null;
}

export function traitHasWings(
  registry: PetTraitRegistry,
  traits: PetDesignTraitsSelection | undefined,
  silhouetteAnchor: SilhouetteAnchor,
): boolean {
  const backTrait = findTrait(registry, 'back_structure', traits?.back_structure);
  if (backTrait && typeof backTrait.hasWings === 'boolean') {
    return backTrait.hasWings;
  }
  return silhouetteAnchor === 'winged_majesty';
}
