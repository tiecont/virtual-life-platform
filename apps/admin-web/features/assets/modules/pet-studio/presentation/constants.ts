import type { CompiledPromptBundle, PetDesignAxes } from '@aetheria/pet-prompt-compiler';

export type StudioTab = 'concept' | 'intake' | 'blueprint' | 'publish';

export type SandboxState =
  | 'idle'
  | 'attack'
  | 'absorb'
  | 'cutin'
  | 'hit'
  | 'faint'
  | 'victory';

export const PROMPT_FILES: ReadonlyArray<{
  key: keyof CompiledPromptBundle['prompts'];
  shortLabel: string;
}> = [
  { key: '01_concept.txt', shortLabel: '01 Concept' },
  { key: '02_clean_pass.txt', shortLabel: '02 Clean Pass' },
  { key: '03_evolution.txt', shortLabel: '03 Evolution' },
  { key: '04_skill_card.txt', shortLabel: '04 Skill Card' },
  { key: '05_audio_sfx.txt', shortLabel: '05 Audio SFX' },
  { key: '06_back_aura.txt', shortLabel: '06 Back Aura' },
];

export const STUDIO_STEPS: ReadonlyArray<{
  id: StudioTab;
  num: number;
  title: string;
  sub: string;
}> = [
  { id: 'concept', num: 1, title: 'Ý tưởng & Prompt', sub: '11 Bậc × 3 Dạng SOP v3.4' },
  { id: 'intake', num: 2, title: 'Ảnh & Âm thanh Raw', sub: 'Upload R2 + Soi 128/200px' },
  { id: 'blueprint', num: 3, title: 'Blueprint v3.4', sub: 'Rig Registry + Chỉ số' },
  { id: 'publish', num: 4, title: 'Build & Publish', sub: 'Sim 20 trận + Sandbox + R2' },
];

export const SANDBOX_BUTTONS: ReadonlyArray<{ id: SandboxState; label: string }> = [
  { id: 'idle', label: '1. Chờ lượt (Idle)' },
  { id: 'attack', label: '2. Đánh thường' },
  { id: 'absorb', label: '3. Hút ngọc' },
  { id: 'cutin', label: '4. Bật Thẻ Bài' },
  { id: 'hit', label: '5. Trúng đòn' },
  { id: 'faint', label: '6. Ngã gục' },
  { id: 'victory', label: '7. Chiến thắng' },
];

export const AUDIO_SLOTS = ['attack_normal', 'hit_voice', 'faint', 'victory', 'skill_sfx'] as const;
export const IMAGE_SLOTS = ['core_body_raw', 'back_aura_raw', 'card_art_raw', 'concept_raw'] as const;

export interface QuickFantasyPreset {
  id: string;
  label: string;
  petId: string;
  petName: string;
  attackStyle: 'melee' | 'ranged';
  skillName: string;
  skillDescription: string;
  axes: PetDesignAxes;
  seedWithoutWings?: string;
}

export const FANTASY_PRESETS: readonly QuickFantasyPreset[] = [
  {
    id: 'moon_maiden',
    label: 'Tiên Linh Dạ Hội',
    petId: 'dark_moon_maiden_mega_s',
    petName: 'Nguyệt Hoa Tinh Linh',
    attackStyle: 'ranged',
    skillName: 'Mộng Hoa Trăng Tàn',
    skillDescription: 'Summoning crescent night-blossom shockwaves that shred enemy formations.',
    axes: {
      element: 'dark',
      tier: 'mega_s',
      rank: 'mega_s',
      form: 3,
      material: 'shadow_cloth',
      entity_archetype: 'humanoid_avatar',
      motion_rig: 'floating_hover',
      cultural_motif: ['gothic_abyss', 'royal_celestial'],
      composition_geometry: 'asymmetric_dynamic',
      silhouette_anchor: 'flowing_ribbons_tails',
      anchor_form: 'ribbons_s_curve',
      vibe: 'ethereal_dreamy',
      pose_archetype: 'gentle_grace',
      expression: 'gentle_dreamy',
      seed: 'Wide zoomed-out distant full-stage shot showing a SMALL slender long-legged midnight fantasy spirit placed in the lower-center (tiny head less than 1/12 of image height, entire body height only ~45-50% of the canvas), fragile 7-head proportions with cool aloof face, oversized glossy black crescent horns and bold neon-magenta crystal rose crest towering above her tiny head, gravity-defying detached floating sky-blue lined sleeves suspended by glowing stars, sleeveless dark midnight-indigo couture dress with electric-cyan inner lining and jagged petal-cut long indigo stockings, cradling a glowing flower with drifting petals, dwarfed by ONE colossal thick glossy neon-magenta curling baroque scrollwork sculpture towering far above her head and extending 4x her body width to the far left, and massive silver-white billowing hair waves + wildly flared two-tone skirt tails exploding 4x her body width to the far right, zero circular halo and zero weapon.',
    },
  },
  {
    id: 'lumiflux_seraph',
    label: 'Quang Cơ Thánh Dực',
    petId: 'light_lumina_seraph_galaxy',
    petName: 'Thiên Cơ Lưu Quang',
    attackStyle: 'ranged',
    skillName: 'Lưu Quang Thiên Vũ',
    skillDescription: 'Unleashing sweeping prism ribbons and luminous celestial star-shards across the arena.',
    axes: {
      element: 'light',
      tier: 'galaxy',
      rank: 'galaxy',
      form: 3,
      material: 'mecha',
      entity_archetype: 'humanoid_avatar',
      motion_rig: 'floating_hover',
      cultural_motif: ['royal_celestial', 'cyber_mecha'],
      composition_geometry: 'asymmetric_dynamic',
      silhouette_anchor: 'winged_majesty',
      anchor_form: 'wings_floating_shards',
      vibe: 'regal_mystic',
      pose_archetype: 'sovereign_command',
      expression: 'aloof_regal',
      seed: 'Wide zoomed-out distant full-stage shot showing a SMALL slender cyber-seraph fantasy spirit placed in the lower-center (tiny head less than 1/12 of image height, entire humanoid body only ~45-50% of the canvas), fragile 7-head proportions, pale pearl-blush wind-swept hair waves, sleek crystal-prism spirit ear-fins and asymmetrical floating geometric shard crown, gravity-defying detached floating cyan-lined sleeves suspended by luminous prism nodes, sleeveless asymmetrical pearl-white and deep obsidian-indigo couture mantle with electric-cyan inner lining and sleek asymmetric thigh-high greaves (clean bold 4-color cel/vector shapes, minimal pale-gold mechanical accents), dwarfed by COLOSSAL multi-tiered cyber-mechanical crystal blade-wings, zero circular halo ring and zero handheld weapon.',
    },
    seedWithoutWings:
      'Wide zoomed-out distant full-stage shot showing a SMALL slender cyber-celestial fantasy spirit placed in the lower-center (tiny head less than 1/12 of image height, entire body height only ~45-50% of the canvas), fragile 7-head proportions, oversized glossy midnight-obsidian crescent cyber horns fused cleanly into hair, gravity-defying detached floating sky-blue sleeves suspended by glowing prism stars, sleeveless asymmetrical midnight-indigo and pearl-white high-fashion fantasy dress with electric-cyan inner lining and sleek thigh-high greaves (clean bold 4-color cel/vector shapes, minimal gold accents), dwarfed by ONE colossal thick glossy luminous cyan-and-white curling cyber-baroque scrollwork sculpture balanced by massive silver-white hair waves and wildly flared sky-blue-lined tail ribbons, zero wings, zero circular halo, and zero weapon.',
  },
  {
    id: 'solar_astrolabe',
    label: 'Nhật Luân Cổ Đại',
    petId: 'light_solar_astrolabe_ancient',
    petName: 'Thái Dương Tinh Bàn',
    attackStyle: 'ranged',
    skillName: 'Ấn Nhật Nguyệt Đồng Tâm',
    skillDescription: 'Xoay vòng Mandala thái cực chuyển hóa ngọc và giáng thiên ấn xuống đối thủ.',
    axes: {
      element: 'light',
      tier: 'ancient',
      rank: 'ancient',
      form: 3,
      material: 'armored_metal',
      entity_archetype: 'living_relic',
      motion_rig: 'radiant_emblem',
      cultural_motif: ['mythic_ancient', 'royal_celestial'],
      composition_geometry: 'sacred_symmetry',
      silhouette_anchor: 'orbiting_relics',
      anchor_form: 'relics_concentric_ring',
      vibe: 'ancient_divine',
      pose_archetype: 'sacred_meditation',
      expression: 'divine_stoic',
      seed: 'Thánh vật nhật luân cổ đại xoay đồng tâm với con mắt thiên cầu phát sáng ở lõi trung tâm và 6 mảnh ấn vàng kim lơ lửng đối xứng.',
    },
  },
  {
    id: 'jade_mantis',
    label: 'Bọ Ngựa Pha Lê',
    petId: 'wood_jade_mantis_s',
    petName: 'Bọ Ngựa Ngọc Bích',
    attackStyle: 'melee',
    skillName: 'Ngọc Liềm Đoạt Mệnh',
    skillDescription: 'Chuyển 3 ngọc Thổ sang Kiếm và chém xuyên giáp theo số ngọc Kiếm.',
    axes: {
      element: 'wood',
      tier: 'S',
      rank: 'S',
      form: 3,
      material: 'crystal',
      entity_archetype: 'beast_mythic',
      motion_rig: 'grounded_agile',
      cultural_motif: ['xuanhuan', 'tribal_primal'],
      composition_geometry: 'asymmetric_dynamic',
      silhouette_anchor: 'asymmetric_limb',
      anchor_form: 'limb_giant_scythe',
      vibe: 'fierce_agile',
      pose_archetype: 'predator_prowl',
      expression: 'fierce_battle',
      seed: 'Bọ ngựa tinh thể ngọc bích rừng cổ với 1 càng lưỡi liềm khổng lồ bất đối xứng',
    },
  },
  {
    id: 'sd_quad_x_cannon',
    label: 'Chiến Binh Tứ Pháo X',
    petId: 'fire_x_arsenal_mega_s',
    petName: 'Chiến Binh Tứ Pháo X',
    attackStyle: 'ranged',
    skillName: 'Thập Tự Trọng Pháo Hủy Diệt',
    skillDescription: 'Đồng bộ 4 khẩu trọng pháo song cực Nóng–Lạnh khai hỏa chữ X hủy diệt toàn sàn.',
    axes: {
      element: 'fire',
      tier: 'mega_s',
      rank: 'mega_s',
      form: 3,
      material: 'mecha',
      entity_archetype: 'humanoid_avatar',
      motion_rig: 'floating_hover',
      cultural_motif: ['cyber_mecha'],
      composition_geometry: 'asymmetric_dynamic',
      silhouette_anchor: 'oversized_weapon',
      anchor_form: 'weapon_back_cross',
      vibe: 'fierce_agile',
      pose_archetype: 'dynamic_strike',
      expression: 'fierce_battle',
      traits: {
        body_proportion: 'compact_sd_warrior',
        weapon_system: 'quad_x_cannon_arsenal',
        back_structure: 'mecha_thruster_backpack',
        headgear_crest: 'spiky_flame_mane',
        outfit_armor: 'sleek_mecha_exosuit',
        palette_mode: 'dual_hot_cold_contrast',
        pose_trait: 'hover_gunner_salvo',
        expression_trait: 'masked_glowing_visor',
        style_subtheme: 'cyber_neon_mecha',
      },
      seed: 'Chiến binh SD mecha giáp bạc-hắc diện thạch nhỏ gọn sắc cạnh với bờm tóc gai đỏ rực và mặt nạ giáp sáng, điều khiển 4 trọng pháo khổng lồ bay xếp chữ X phía sau đối lập 2 pháo cam magma và 2 pháo xanh lam điện tử.',
    },
  },
  {
    id: 'myriad_sword_dragon',
    label: 'Vạn Kiếm Long Đế',
    petId: 'wood_sword_dragon_galaxy',
    petName: 'Vạn Kiếm Long Thần',
    attackStyle: 'ranged',
    skillName: 'Vạn Kiếm Quy Tông',
    skillDescription: 'Triệu hồi trận phi kiếm ngọc bích xoay theo luồng song long càn quét đối thủ.',
    axes: {
      element: 'wood',
      tier: 'galaxy',
      rank: 'galaxy',
      form: 3,
      material: 'crystal',
      entity_archetype: 'beast_mythic',
      motion_rig: 'serpentine_coil',
      cultural_motif: ['xuanhuan', 'mythic_ancient'],
      composition_geometry: 'spiral_vortex',
      silhouette_anchor: 'orbiting_relics',
      anchor_form: 'relics_blade_fan',
      vibe: 'ancient_divine',
      pose_archetype: 'mighty_surge',
      expression: 'aloof_regal',
      traits: {
        body_proportion: 'eastern_serpent_dragon',
        weapon_system: 'floating_blade_swarm',
        back_structure: 'twin_dragon_streams',
        headgear_crest: 'dragon_antler_crown',
        outfit_armor: 'crystalline_carapace',
        palette_mode: 'emerald_jade_gold',
        pose_trait: 'coiled_spiral_rise',
        expression_trait: 'aloof_regal',
        style_subtheme: 'xianxia_immortal',
      },
      seed: 'Thanh Long Đông Á thân uốn chữ S giáp ngọc bích phát sáng và sừng rồng vàng cổ, bao quanh bởi trận vạn phi kiếm bay hình quạt phía sau.',
    },
  },
  {
    id: 'six_winged_seraph_stand',
    label: 'Lục Dực Thần Hộ Vệ',
    petId: 'water_seraph_stand_galaxy',
    petName: 'Thiên Dực Thần Hộ Vệ',
    attackStyle: 'ranged',
    skillName: 'Lục Dực Thánh Ấn Triệu Hồi',
    skillDescription: 'Mở rộng 6 cánh 3 tầng phân màu và triệu hồi bóng Thần Hộ Vệ giáng thánh kích.',
    axes: {
      element: 'water',
      tier: 'galaxy',
      rank: 'galaxy',
      form: 3,
      material: 'armored_metal',
      entity_archetype: 'duo_swarm',
      motion_rig: 'floating_hover',
      cultural_motif: ['royal_celestial'],
      composition_geometry: 'asymmetric_dynamic',
      silhouette_anchor: 'winged_majesty',
      anchor_form: 'wings_wide_spread',
      vibe: 'regal_mystic',
      pose_archetype: 'sovereign_command',
      expression: 'aloof_regal',
      traits: {
        body_proportion: 'commander_and_guardian',
        species_motif: 'valkyrie_seraph_angel',
        weapon_system: 'unarmed_arcane',
        back_structure: 'wings_six_tiered_seraph',
        companion_summon: 'spectral_guardian_stand',
        headgear_crest: 'dragon_antler_crown',
        outfit_armor: 'royal_paladin_mantle',
        elemental_fx_motif: 'solar_white_gold_flare',
        palette_mode: 'sapphire_white_navy_seraph',
        pose_trait: 'unleashing_stand_command',
        expression_trait: 'aloof_regal',
        style_subtheme: 'valkyrie_cathedral_holy',
      },
      seed: 'Kỵ sĩ giáp bạc hoàng gia đứng uy nghi triệu hồi một bóng Thần Hộ Vệ khổng lồ bán trong suốt phía sau, tỏa ra lục dực 3 tầng phân màu (cánh đỉnh trắng sáng, đôi cánh chính lam ngọc khổng lồ và cặp cánh phụ xanh đêm).',
    },
    seedWithoutWings:
      'Kỵ sĩ giáp bạc hoàng gia đứng uy nghi triệu hồi một bóng Thần Hộ Vệ khổng lồ bán trong suốt phía sau, bao quanh bởi vầng trăng khuyết pha lê lam ngọc rực sáng (không cánh).',
  },
];
