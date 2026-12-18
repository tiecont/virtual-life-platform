import type {
  CompositionGeometry,
  CulturalMotif,
  EntityArchetype,
  MotionRig,
  PetElement,
  PetForm,
  PetRank,
  PetTier,
} from '@aetheria/asset-manifest-core';
import type {
  AnchorForm,
  BodyPlan,
  DesignMaterial,
  ExpressionStyle,
  PoseArchetype,
  SilhouetteAnchor,
  VibeTone,
} from './types';

/**
 * SOP v3.3 streamlined WORLD_LOCK (Dark #0B0A18):
 * Locks ONLY 2D Flash Vector Gradient DNA + technical framing hygiene.
 * Camera stance / facing angle is governed by `composition_geometry`.
 */
export const WORLD_LOCK_V33_DARK =
  '2010s Asian Flash webgame RPG fantasy creature/spirit character sprite (AoQi Legend / Aola Star / Pokiwar aesthetic), razor-sharp color-matched ink lineart with ultra-fine facial lines and bold graphic outer contours, crisp 4-color hyper-saturated cel/vector flat color blocking with hard-edged cel-cut shadows and bold contrasting two-tone inner/outer drapery linings (clean graphic shapes with minimal metal trim clutter, zero muddy airbrushing, strictly no 3D render, no plastic/clay texture, no painterly oil, no realistic metal grit). Entire wide fantasy macro-silhouette including sweeping ribbons, hair waves, horns, and colossal ornamental scrollwork completely inside frame with at least 15% empty margin on all four sides, centered, zero floor/cast shadow, zero text or UI border, isolated on a clean flat solid deep midnight-navy background (#0B0A18) so neon/white-core cel highlights pop vividly.';

/**
 * SOP v3.3 streamlined WORLD_LOCK for `common_1` (Light #FFFFFF).
 */
const STARTER_WORLD_LOCK =
  'Original Pokiwar fantasy starter spirit sprite in crisp 2D Asian Flash vector style. Draw color-matched tapered ink, distinct hard-edged cel shadow shapes and selective compact highlights. Use at most three clear main colors and compact starter proportions. Full body centered inside frame with at least 15% empty margin on all four sides, no floor or cast shadow, no text or UI border, no 3D or painterly oil.';
export const WORLD_LOCK_V33_COMMON_1_LIGHT = STARTER_WORLD_LOCK + ' Isolated on a solid pure white background (#FFFFFF).';
export const WORLD_LOCK_V33_COMMON_1_DARK = STARTER_WORLD_LOCK + ' Isolated on a solid deep midnight-navy background (#0B0A18).';

export const WORLD_LOCK_V3_DARK = WORLD_LOCK_V33_DARK;
export const WORLD_LOCK_COMMON_1_LIGHT = WORLD_LOCK_V33_COMMON_1_LIGHT;

export const ELEMENT_SPECS: Record<
  PetElement,
  { label: string; palette: string; motifs: string; fallbackAudioVfx: 'metal' | 'wood' | 'water' | 'fire' | 'earth'; absorbColor: string }
> = {
  metal: {
    label: 'Kim',
    palette: 'steel silver, imperial gold, titanium slate, blinding white-gold core',
    motifs: 'lightning arcs, razor blades, geometric gears',
    fallbackAudioVfx: 'metal',
    absorbColor: '#FFE07A',
  },
  wood: {
    label: 'Mộc',
    palette: 'emerald jade, deep forest green, chartreuse-gold accents',
    motifs: 'glowing leaf veins, thorny vines, wind-scythe blades',
    fallbackAudioVfx: 'wood',
    absorbColor: '#50FFB0',
  },
  water: {
    label: 'Thủy',
    palette: 'cobalt blue, electric cyan, glacial white',
    motifs: 'faceted ice shards, undulating wave crests, glowing droplets',
    fallbackAudioVfx: 'water',
    absorbColor: '#66E3FF',
  },
  fire: {
    label: 'Hỏa',
    palette: 'crimson red, blazing orange, charcoal black, blinding white-yellow core',
    motifs: 'razor-tipped flame claws, molten magma veins, glowing embers',
    fallbackAudioVfx: 'fire',
    absorbColor: '#FF7D4D',
  },
  earth: {
    label: 'Thổ',
    palette: 'obsidian brown, sand gold, amber crystal, basalt gray',
    motifs: 'levitating stone shards, earthen monoliths, seismic cracks',
    fallbackAudioVfx: 'earth',
    absorbColor: '#E8B86B',
  },
  light: {
    label: 'Quang',
    palette: 'pearl white, sacred gold, pale celestial azure',
    motifs: 'geometric light beams, sun-moon sacred seals, radiant prism',
    fallbackAudioVfx: 'metal',
    absorbColor: '#FFF5B8',
  },
  dark: {
    label: 'Ám',
    palette: 'deep midnight indigo, abyssal violet-black, cold starlight silver, neon magenta-cyan luminous accents (or crimson highlights for fierce/brutal tones)',
    motifs: 'shadow silk ribbons, crescent moon charms, razor-edged dark mist, arcane starlight seals',
    fallbackAudioVfx: 'fire',
    absorbColor: '#D67BFF',
  },
};

export const MATERIAL_SPECS: Record<
  DesignMaterial,
  { label: string; visual: string; sfx: string }
> = {
  crystal: {
    label: 'Tinh thể / Pha lê',
    visual: 'sharp angular faceted translucent crystal plates, internal glowing energy veins, crisp prismatic specular highlights',
    sfx: 'resonant crystal chime, sharp glass-blade slice, sparkling gem shatter',
  },
  organic: {
    label: 'Sinh học (Lông/Vảy/Lá)',
    visual: 'sleek stylized fur/scales/botanical plates, razor-pointed tufts, glossy natural vector shading',
    sfx: 'ferocious swift claw swipe, crisp elemental whoosh, nimble creature cry',
  },
  armored_metal: {
    label: 'Giáp cổ / Kim loại',
    visual: 'ornate segmented polished alloy armor with crisp metallic filigree trim, sharp beveled edges (no dirty scratches)',
    sfx: 'sharp metallic blade clang, heavy armored impact, resonant steel ring',
  },
  pure_energy: {
    label: 'Năng lượng thuần khiết',
    visual: 'luminous elemental spirit body formed of stylized hard-edged plasma/flame/water streams, blinding white-core luminance',
    sfx: 'crackling plasma surge, ethereal resonant chime, high-voltage energy burst',
  },
  mecha: {
    label: 'Cơ khí / Công nghệ',
    sfx: 'hydraulic servo punch, heavy bass mechanical slam, charging laser hum',
    visual: 'sleek glossy liquid-vector cyber-prism sculptures, bold clean geometric energy segments, translucent neon light-glass fins, crisp midnight-indigo contrast panels, and minimal glowing solar-gold star accents (never busy intricate gold trim or bulky armor)',
  },
  shadow_cloth: {
    label: 'Vải lụa / Bóng tối / Rối',
    visual: 'flowing elongated razor-tipped silk ribbons, ornate dark cloth folds, ethereal floating threads or spirit seals',
    sfx: 'eerie silk whip snap, hollow spectral echo, ominous mystical bell',
  },
};

const MATERIAL_BY_ELEMENT_DESCRIPTOR: Record<PetElement, Record<DesignMaterial, string>> = {
  metal: {
    crystal: 'prismatic gold-diamond crystal blades inlaid with crackling white-silver arcs',
    organic: 'razor-crested metallic silver fur-armor with gold lightning spines',
    armored_metal: 'polished chrome-titanium imperial war-plate trimmed with sharp gold filigree',
    pure_energy: 'hard-edged white-gold plasma blades coalescing around a forged thunder core',
    mecha: 'precision silver-gold alloy turbine armor with glowing amber optical visors',
    shadow_cloth: 'razor-edged silver-silk battle ribbons inscribed with metallic lightning runes',
  },
  wood: {
    crystal: 'faceted translucent emerald-jade crystal plates with glowing lime-gold leaf-vein cores',
    organic: 'glossy forest-emerald botanical scales and razor leaf plumes with gold-tipped thorns',
    armored_metal: 'jade-enameled bronze nature armor entwined with sharp luminous emerald vines',
    pure_energy: 'living emerald gale-plasma streams shaped like serrated monsoon leaves',
    mecha: 'sleek emerald bio-mechanical chitin plates powered by glowing chloroplast reactors',
    shadow_cloth: 'flowing emerald spirit ribbons trailing luminous lime pollen blades',
  },
  water: {
    crystal: 'faceted glacial cobalt ice-crystal plates refracting cyan highlights and white-core veins',
    organic: 'sleek abyssal sea-dragon scales and razor cyan fin membranes with pearl highlights',
    armored_metal: 'iridescent sea-steel cuirass with sharp frosted silver cresting and wave engravings',
    pure_energy: 'hard-edged rushing tidal plasma and sub-zero cyan water blades',
    mecha: 'hydro-turbine cobalt armor with pressurized cyan cryo-thrusters',
    shadow_cloth: 'translucent surging sea-silk sashes tipped with icy cobalt crescent blades',
  },
  fire: {
    crystal: 'jagged volcanic ruby-amber magma crystal shards with blinding white-hot fissures',
    organic: 'crimson-obsidian blaze mane and razor-tipped volcanic scale plates',
    armored_metal: 'charcoal-blackened forged armor with incandescent crimson-gold bevels',
    pure_energy: 'fierce hard-edged solar flame plumes and white-gold incandescent plasma arcs',
    mecha: 'crimson furnace-core mecha plating venting razor-sharp plasma exhaust blades',
    shadow_cloth: 'ember-licked crimson war-silks dissolving into crisp incandescent sparks',
  },
  earth: {
    crystal: 'faceted amber-quartz and obsidian-geode armor plates glowing with golden fault lines',
    organic: 'plated basalt hide and sand-gold horn crests with crisp vector bevels',
    armored_metal: 'colossal bronze-obsidian bastion armor etched with ancient tectonic runes',
    pure_energy: 'levitating sharp tectonic magma-sandstone energy monoliths around a dense core',
    mecha: 'heavy industrial seismic dreadnought plates with amber piston reactors',
    shadow_cloth: 'sand-gold and obsidian ceremonial wraps weighted by stone rune talismans',
  },
  light: {
    crystal: 'radiant pearl-diamond prism armor refracting sacred gold rays cleanly',
    organic: 'luminous ivory scales and golden solar crests with razor-clean vector shine',
    armored_metal: 'celestial pearl-white and sacred gold paladin armor with razor halo fins',
    pure_energy: 'pure geometric sun-gold and celestial azure hard-edged astral flame',
    mecha: 'high-orbital luminous cyan-white liquid-vector cyber-prism fins with crisp midnight-indigo contrast planes and minimal glowing gold star accents',
    shadow_cloth: 'long celestial white-gold Xianxia ribbons inscribed with sun-moon sigils',
  },
  dark: {
    crystal: 'sharp obsidian-amethyst void crystal shards pulsing with neon magenta veins',
    organic: 'midnight phantom fur/scales with blood-crimson razor claws and cold silver eyes',
    armored_metal: 'night-silver and abyssal-black cursed armor with neon violet core seams',
    pure_energy: 'hard-edged abyssal violet plasma tendrils and razor dark-matter crescents',
    mecha: 'stealth violet-black phantom mech frame with crimson hunter visors',
    shadow_cloth: 'flowing midnight-indigo and neon-magenta layered silk gowns or elongated shadow ribbons trailing luminous starlight/rune threads',
  },
};

export function lookupElementMaterialBlend(element: PetElement, material: DesignMaterial): string {
  return MATERIAL_BY_ELEMENT_DESCRIPTOR[element][material];
}

export const ENTITY_ARCHETYPE_SPECS: Record<
  EntityArchetype,
  { label: string; prompt: string }
> = {
  beast_mythic: {
    label: 'Thần Thú / Linh Điểu / Côn Trùng',
    prompt: 'mythic creature anatomy (ferocious beast, sacred bird, deep-sea leviathan, serpentine dragon, or armored insectoid champion)',
  },
  humanoid_avatar: {
    label: 'Nhân Hình / Thần Chiến / Tiên Linh',
    prompt: 'wide zoomed-out full-stage Pokiwar/AoQi fantasy spirit sprite: the slender 6.5-7 head humanoid figure is drawn SMALL and delicate in the lower-center of the canvas (tiny refined head occupying less than 1/12 of the image height, narrow waist and full slender limbs intact, entire humanoid body height only ~45-50% of the canvas), dwarfed like a small jewel at the center of colossal surrounding fantasy structures towering high above the head and expanding 3.5-4x wider than the body to the far left and far right (never a large close-up human portrait filling 70%+ of the height)',
  },
  elemental_cosmic: {
    label: 'Thực Thể Nguyên Tố / Hư Không',
    prompt: 'non-anatomical living elemental/void entity, radiant plasma wisp, slime core, or astral spirit coalescing into sharp blades',
  },
  living_relic: {
    label: 'Pháp Bảo / Thánh Vật Thành Tinh',
    prompt: 'sentient sacred artifact construct (floating solar-astrolabe dial, flying spirit-forged blades, ancient rune bell, or glowing soul lantern) animated by an inner core eye',
  },
  duo_swarm: {
    label: 'Hợp Thể / Kỵ Sĩ / Triệu Hồi',
    prompt: 'unified duo/swarm composition pairing a crisp miniature herald or commander with a looming spectral guardian or synchronized construct swarm',
  },
};

export const MOTION_RIG_SPECS: Record<
  MotionRig,
  { label: string; prompt: string; defaultIdleMotion: string }
> = {
  grounded_small: {
    label: 'Chân ngắn / Nhảy nhẹ (Critter)',
    prompt: 'compact low center-of-gravity nimble stance ready to hop cleanly from the ground anchor',
    defaultIdleMotion: 'grounded_small_idle',
  },
  grounded_agile: {
    label: 'Linh hoạt / Lao chém (Agile)',
    prompt: 'poised agile predator or swift martial stance balanced on slender limbs ready to dash and strike',
    defaultIdleMotion: 'grounded_agile_idle',
  },
  grounded_heavy: {
    label: 'Hạng nặng / Trụ vững (Titan)',
    prompt: 'planted immovable heavyweight stance with wide armored shoulders anchored firmly to the ground plane',
    defaultIdleMotion: 'grounded_heavy_idle',
  },
  floating_hover: {
    label: 'Lơ lửng trọng lực nhẹ (Hover)',
    prompt: 'weightless levitating posture hovering cleanly above the ground anchor with drifting ribbons or thrusters',
    defaultIdleMotion: 'floating_hover_idle',
  },
  serpentine_coil: {
    label: 'Uốn lượn chữ S (Serpent)',
    prompt: 'undulating S-curved serpentine coil wrapping dynamically around its vertical center axis',
    defaultIdleMotion: 'serpentine_coil_idle',
  },
  radiant_emblem: {
    label: 'Thánh vật xoay đồng tâm (Emblem)',
    prompt: 'rotating concentric sacred-relic emblem anchored at center screen with orbiting floating satellites',
    defaultIdleMotion: 'radiant_emblem_idle',
  },
};

export const CULTURAL_MOTIF_SPECS: Record<
  CulturalMotif,
  { label: string; prompt: string }
> = {
  xuanhuan: {
    label: 'Tiên Hiệp / Huyền Huyễn',
    prompt: 'Xianxia/Xuanhuan celestial cultivation ornaments, jade seals, windswept silk sashes, and flying spirit talismans',
  },
  mythic_ancient: {
    label: 'Thần Thoại Cổ Đại / Sa Mạc',
    prompt: 'timeless ancient temple reliefs, sacred sun-moon rings, obelisk geometry, and weathered gold rune carvings',
  },
  cyber_mecha: {
    label: 'Cơ Khí Tương Lai / Cyber',
    prompt: 'sleek high-tech cybernetic panels, glowing optical visors, hard-surface energy conduits, and precision thruster vents',
  },
  gothic_abyss: {
    label: 'Gothic / Hắc Ám Hư Không',
    prompt: 'oversized glossy crescent horns, extravagant curling neon-magenta/violet baroque filigree back-scrollwork, asymmetrical layered midnight-indigo drapery with electric-cyan inner lining, hanging star-and-crystal bead chains, and floating glowing petals',
  },
  royal_celestial: {
    label: 'Hoàng Gia / Thánh Kỵ Sĩ',
    prompt: 'surreal high-fashion celestial fantasy couture featuring gravity-defying detached floating sleeves suspended by glowing star ornaments, bold graphic two-tone ribbons, jagged asymmetric layered hems, and sleek luminous crests (clean graphic silhouettes, never busy gold-trimmed Xianxia robes)',
  },
  tribal_primal: {
    label: 'Bộ Lạc / Hoang Dã Nguyên Thủy',
    prompt: 'primal totem war-paint patterns, carved fang/horn ornaments, wild bone charms, and untamed elemental fury',
  },
};

export const COMPOSITION_GEOMETRY_SPECS: Record<
  CompositionGeometry,
  { label: string; prompt: string }
> = {
  asymmetric_dynamic: {
    label: 'Góc 3/4 Phải Bất Đối Xứng (Asymmetric Dynamic)',
    prompt: 'dramatic 3/4 asymmetrical composition facing RIGHT with wide horizontal visual sweep (1.3x wider than tall, never stiff flat front-facing symmetry)',
  },
  sacred_symmetry: {
    label: 'Đối Xứng Thần Thánh / Mandala (Sacred Symmetry)',
    prompt: 'iconic front-facing sacred symmetry and concentric Mandala circular geometry, balanced like a timeless celestial emblem (centered, no side profile requirement)',
  },
  spiral_vortex: {
    label: 'Xoáy Ly Tâm Uốn Lượn (Spiral Vortex)',
    prompt: 'dynamic centrifugal spiral-vortex composition sweeping limbs, tails, or energy streams around a glowing center',
  },
  dominant_monolith: {
    label: 'Khối Nặng Trụ Vững (Dominant Monolith)',
    prompt: 'imposing towering monolithic silhouette grounded with massive broad upper silhouette and unwavering structural weight',
  },
};

export const LEGACY_BODY_PLAN_MAP: Record<
  BodyPlan,
  { entity_archetype: EntityArchetype; motion_rig: MotionRig }
> = {
  starter_critter: { entity_archetype: 'beast_mythic', motion_rig: 'grounded_small' },
  agile_quadruped: { entity_archetype: 'beast_mythic', motion_rig: 'grounded_agile' },
  insectoid_armored: { entity_archetype: 'beast_mythic', motion_rig: 'grounded_agile' },
  celestial_humanoid: { entity_archetype: 'humanoid_avatar', motion_rig: 'floating_hover' },
  xuanhuan_avatar: { entity_archetype: 'humanoid_avatar', motion_rig: 'grounded_agile' },
  mystic_puppeteer: { entity_archetype: 'humanoid_avatar', motion_rig: 'floating_hover' },
  heavy_titan: { entity_archetype: 'humanoid_avatar', motion_rig: 'grounded_heavy' },
  serpentine_dragon: { entity_archetype: 'beast_mythic', motion_rig: 'serpentine_coil' },
  floating_entity: { entity_archetype: 'elemental_cosmic', motion_rig: 'floating_hover' },
  duo_rider: { entity_archetype: 'duo_swarm', motion_rig: 'grounded_agile' },
};

/** @deprecated Legacy SOP v3.2 body plan descriptors kept for backward compatibility. */
export const BODY_PLAN_SPECS: Record<
  BodyPlan,
  { label: string; prompt: string; motionPreset: string }
> = {
  starter_critter: {
    label: 'Thú nhỏ gọn (Chibi)',
    prompt: '1.5-1.8 head compact friendly creature proportions, expressive bright eyes, grounded 4-paw or nimble hop stance',
    motionPreset: 'motion_critter_hop',
  },
  agile_quadruped: {
    label: 'Dã thú bốn chân sắc bén',
    prompt: 'sleek predatory quadruped beast (tiger/wolf/lynx silhouette), non-chibi fierce anatomy, pouncing diagonal stance',
    motionPreset: 'motion_quadruped_prowl',
  },
  insectoid_armored: {
    label: 'Côn trùng / Giáp xác chiến',
    prompt: 'sharp segmented mantis/scorpion armored insectoid frame, poised slender legs, massive scythe limbs',
    motionPreset: 'motion_insect_dart',
  },
  celestial_humanoid: {
    label: 'Nhân hình Tinh Linh',
    prompt: '3.5-4.2 head sleek 2D JRPG spirit warrior proportions, hovering weightless poise, razor-sharp gauntlets',
    motionPreset: 'motion_hover_warrior',
  },
  xuanhuan_avatar: {
    label: 'Thần Chiến / Ma Thần Á Đông',
    prompt: '4.5-5.5 head Xianxia shadow-sword avatar proportions (sharp small head, windswept flowing hair, tapered V-tip armored greaves, wide combat stance)',
    motionPreset: 'motion_avatar_stance',
  },
  mystic_puppeteer: {
    label: 'Pháp sư / Tiên tử / Rối ma',
    prompt: '2.8-3.5 head mystic caster proportions, billowing ornate robes and silk, wielding floating lantern/relic/threads',
    motionPreset: 'motion_mystic_float',
  },
  heavy_titan: {
    label: 'Cự nhân / Hiệp sĩ trọng giáp',
    prompt: 'colossal heavy geometric silhouette, massive broad pauldrons, planted invincible stance with tower shield or shoulder cannons',
    motionPreset: 'motion_titan_heavy',
  },
  serpentine_dragon: {
    label: 'Rồng Đông Á / Linh xà',
    prompt: 'compact S-curved Eastern dragon/serpent coiled dynamically inside the square frame, razor fins and flowing mane',
    motionPreset: 'motion_serpent_coil',
  },
  floating_entity: {
    label: 'Thực thể nguyên tố lơ lửng',
    prompt: 'legless floating elemental spirit terminating in sharp swirling energy blades and hovering core',
    motionPreset: 'motion_entity_orbit',
  },
  duo_rider: {
    label: 'Song sinh / Kỵ sĩ & Rối',
    prompt: 'unified duo composition pairing a crisp sprite commander with a looming elemental guardian construct behind/beneath',
    motionPreset: 'motion_duo_sync',
  },
};

export const SILHOUETTE_ANCHOR_SPECS: Record<
  SilhouetteAnchor,
  { label: string; prompt: string; hasWings: boolean }
> = {
  oversized_weapon: {
    label: 'Vũ khí ngoại cỡ vắt chéo / cầm tay',
    prompt: 'bold asymmetrical silhouette anchored by an oversized weapon diagonally across the stance',
    hasWings: false,
  },
  asymmetric_limb: {
    label: 'Cự giáp / Tay quái thú bất đối xứng',
    prompt: 'bold asymmetrical silhouette featuring one colossal monster/scythe claw arm 2.5x larger than the off-hand',
    hasWings: false,
  },
  flowing_ribbons_tails: {
    label: 'Dải lụa dài / Đa đuôi uốn chữ S',
    prompt: 'wide zoomed-out horizontal macro-composition where the small core figure is dwarfed by colossal surrounding fantasy forms: sweeping thick glossy baroque scrollwork/crests towering high above the head and sweeping 3.5-4x wider than the torso, balanced by enormous billowing hair waves, multi-tails, or wildly flared two-tone drapery ribbons sweeping 3.5-4x wider to the opposite side (massive Big-Medium-Small graphic contrast, strictly no symmetrical circular halo ring or close-up portrait framing)',
    hasWings: false,
  },
  orbiting_relics: {
    label: 'Ấn trận / Pháp khí / Phi kiếm bay quanh',
    prompt: 'mystic geometric fantasy silhouette framed by floating ornate astral rings, luminous floral/star relics, hanging crystal chains, or flying spirit-talismans orbiting gracefully around the figure',
    hasWings: false,
  },
  low_predator_coil: {
    label: 'Dáng vồ sát đất / Cuộn thân chữ S',
    prompt: 'aggressive low-profile coiled predator silhouette ready to strike forward',
    hasWings: false,
  },
  spectral_vortex: {
    label: 'Xoáy năng lượng / Màn sương sắc cạnh',
    prompt: 'levitating silhouette rising cleanly out of a sharp hard-edged elemental vortex',
    hasWings: false,
  },
  winged_majesty: {
    label: 'Đôi cánh lớn sắc cạnh (<= 25%)',
    prompt: 'wide zoomed-out horizontal macro-composition where the small core figure is dwarfed by colossal asymmetric multi-tiered mechanical-crystal blade-wing arrays / luminous filigree wing-sculptures towering high above the head and spanning 3.5-4x wider than the core body to the far left and far right, composed of floating articulated geometric prism-feather segments, sleek cyber-alloy struts, and drifting razor-clean crystal light-feathers (bold graphic cel-vector shapes, strictly no stiff realistic bird wings, no circular halo ring, and no close-up portrait framing)',
    hasWings: true,
  },
};

export const ANCHOR_FORMS_BY_SILHOUETTE: Record<SilhouetteAnchor, readonly AnchorForm[]> = {
  winged_majesty: [
    'wings_wide_spread',
    'wings_mantle_wrap',
    'wings_asymmetric_pair',
    'wings_floating_shards',
  ],
  flowing_ribbons_tails: [
    'ribbons_s_curve',
    'ribbons_wide_fan',
    'ribbons_crown_arch',
  ],
  orbiting_relics: [
    'relics_concentric_ring',
    'relics_blade_fan',
    'relics_hanging_chains',
  ],
  oversized_weapon: [
    'weapon_back_cross',
    'weapon_planted_ground',
    'weapon_forward_sweep',
  ],
  asymmetric_limb: [
    'limb_giant_scythe',
    'limb_colossal_gauntlet',
    'limb_spectral_arm',
  ],
  low_predator_coil: [
    'coil_tight_ambush',
    'coil_serpent_spiral',
    'coil_pounce_arch',
  ],
  spectral_vortex: [
    'vortex_rising_cyclone',
    'vortex_twin_streams',
    'vortex_crescent_surge',
  ],
};

export const ANCHOR_FORM_SPECS: Record<
  AnchorForm,
  { label: string; anchor: SilhouetteAnchor; compactWrap?: boolean; prompt: string }
> = {
  // winged_majesty
  wings_wide_spread: {
    label: 'Cánh xòe rộng uy nghi',
    anchor: 'winged_majesty',
    prompt:
      'colossal multi-tiered radiant blade-wings unfurled wide to full span arching far above the head and sweeping 3.5-4x wider left and right in grand sweeping wing-plumes',
  },
  wings_mantle_wrap: {
    label: 'Cánh ôm cuộn áo choàng',
    anchor: 'winged_majesty',
    compactWrap: true,
    prompt:
      'colossal sculpted prism-wings folded and curving inward around the shoulders and torso like an enveloping royal cloak-mantle or crescent cocoon with towering high-collared wingtips rising above the head',
  },
  wings_asymmetric_pair: {
    label: 'Cánh bất đối xứng (1 lớn – 1 mảnh rời)',
    anchor: 'winged_majesty',
    prompt:
      'striking asymmetrical wing pair featuring one towering colossal main wing sweeping dramatically high to one side balanced by shattered floating crystal/mechanical wing-fragments hovering on the opposite side',
  },
  wings_floating_shards: {
    label: 'Cánh tách mảnh cơ khí / pha lê bay rời',
    anchor: 'winged_majesty',
    prompt:
      'multi-tiered mechanical-crystal blade-wing arrays composed of detached articulated prism-feather modules, levitating geometric struts, and crisp kinetic energy-feather wakes fanning cleanly outward without rigid meat-bird bones',
  },
  // flowing_ribbons_tails
  ribbons_s_curve: {
    label: 'Dải lụa / Đuôi uốn sóng chữ S',
    anchor: 'flowing_ribbons_tails',
    prompt:
      'sweeping S-curved giant curling baroque silk ribbons and twin-tone drapery waves looping sinuously around the figure and expanding 3.5-4x wider across the canvas',
  },
  ribbons_wide_fan: {
    label: 'Tỏa ngang kiểu cánh quạt',
    anchor: 'flowing_ribbons_tails',
    prompt:
      'layered tails, banner tassels, and flared hems fanning out horizontally to both left and right like an unfolded ceremonial fan spanning 3.5-4x wider than the core body',
  },
  ribbons_crown_arch: {
    label: 'Vòng cung dựng cao như vương miện',
    anchor: 'flowing_ribbons_tails',
    prompt:
      'sky-high billowing silk arches and stylized scrolls vaulting high overhead like an ornate celestial canopy before cascading cleanly toward both sides',
  },
  // orbiting_relics
  relics_concentric_ring: {
    label: 'Vòng ấn đồng tâm',
    anchor: 'orbiting_relics',
    prompt:
      'concentric levitating astral rune-rings and celestial astrolabe arcs orbiting symmetrically around the core silhouette with crisp geometric light nodes',
  },
  relics_blade_fan: {
    label: 'Phi kiếm / Pha lê xếp quạt',
    anchor: 'orbiting_relics',
    prompt:
      'array of sharp floating spirit-blades and faceted elemental talismans fanned behind the figure like a lethal halo-arsenal',
  },
  relics_hanging_chains: {
    label: 'Dây xích tinh thể rủ tầng',
    anchor: 'orbiting_relics',
    prompt:
      'elevated celestial filigree frames suspending dangling crystal chimes, star chains, and glowing relic pendulums swaying gently in depth',
  },
  // oversized_weapon
  weapon_back_cross: {
    label: 'Vũ khí vắt chéo sau lưng',
    anchor: 'oversized_weapon',
    prompt:
      'monumental oversized signature weapon slung or levitating diagonally behind the shoulders to create an unmistakable oblique X-silhouette',
  },
  weapon_planted_ground: {
    label: 'Cắm đất / Trụ lực hiên ngang',
    anchor: 'oversized_weapon',
    prompt:
      'colossal great-weapon planted vertically or at an anchor tilt beside the figure as a proud regal pillar of dominance',
  },
  weapon_forward_sweep: {
    label: 'Vung chéo sẵn sàng tung đòn',
    anchor: 'oversized_weapon',
    prompt:
      'oversized weapon swept outward in a crisp forward cleave arc trailing razor-edged vector energy ribbons',
  },
  // asymmetric_limb
  limb_giant_scythe: {
    label: 'Càng lưỡi liềm ngoại cỡ',
    anchor: 'asymmetric_limb',
    prompt:
      'one monstrous serrated scythe-blade limb 2.5x larger than the body arching menacingly forward beside a sleek balanced off-hand',
  },
  limb_colossal_gauntlet: {
    label: 'Thiết quyền / Cự giáp một tay',
    anchor: 'asymmetric_limb',
    prompt:
      'one massive armored siege-gauntlet or elemental smash-claw bristling with geometric bevels and core conduits',
  },
  limb_spectral_arm: {
    label: 'Tay ma thuật bán trong suốt',
    anchor: 'asymmetric_limb',
    prompt:
      'one colossal translucent hard-edged spirit/energy limb coalescing outward from a stylized cuff or rune-seal with crisp internal plasma lines',
  },
  // low_predator_coil
  coil_tight_ambush: {
    label: 'Cuộn gọn rình mồi sát đất',
    anchor: 'low_predator_coil',
    compactWrap: true,
    prompt:
      'tightly coiled spring-loaded ambush silhouette hugging the lower plane with tail, horns, and blades tucked cleanly for an instant pounce',
  },
  coil_serpent_spiral: {
    label: 'Xoắn ốc linh xà uyển chuyển',
    anchor: 'low_predator_coil',
    prompt:
      'sinuous looping S-coil wrapping horizontally and vertically around center screen with flared fins framing every turn',
  },
  coil_pounce_arch: {
    label: 'Uốn lưng vồ mồi vươn tới',
    anchor: 'low_predator_coil',
    prompt:
      'dramatically arched feline/predatory pounce spine with hind limbs coiled back and fore-claws stretching forward in tension',
  },
  // spectral_vortex
  vortex_rising_cyclone: {
    label: 'Lốc xoáy cuộn đứng từ dưới lên',
    anchor: 'spectral_vortex',
    prompt:
      'narrow sharp-edged spiral gale/energy cyclone swirling upward around the lower silhouette and flaring outward behind the shoulders',
  },
  vortex_twin_streams: {
    label: 'Song long năng lượng quấn hai bên',
    anchor: 'spectral_vortex',
    prompt:
      'two contrasting hard-edged elemental ribbons/streams spiraling asymmetrically up both left and right sides around the figure',
  },
  vortex_crescent_surge: {
    label: 'Sóng trăng khuyết bùng nổ phía sau',
    anchor: 'spectral_vortex',
    prompt:
      'sweeping crescent tidal surge of sharp stylized mist, embers, or astral shards bursting cleanly behind the figure',
  },
};

export const EXPRESSION_SPECS: Record<ExpressionStyle, { label: string; prompt: string }> = {
  aloof_regal: {
    label: 'Lạnh lùng · Kiêu kỳ',
    prompt:
      'cool aloof narrow almond eyes, serene aristocratic composure, untouchable noble gaze (never big round cute anime eyes)',
  },
  gentle_dreamy: {
    label: 'Dịu dàng · Mộng mơ',
    prompt:
      'soft wistful half-lidded gaze, gentle serene expression, poetic warmth and delicate composure',
  },
  fierce_battle: {
    label: 'Uy mãnh · Chiến đấu',
    prompt:
      'razor-sharp fierce narrowed eyes, intense commanding battle focus, fearless determined expression',
  },
  mischievous_smirk: {
    label: 'Tinh quái · Cười nhếch',
    prompt:
      'cunning asymmetrical smirk, gleaming sly narrowed eyes, eerie playful confidence',
  },
  eyes_closed_serene: {
    label: 'Nhắm mắt · Bình thản',
    prompt:
      'eyes peacefully closed with delicate crisp eyelashes, serene transcendent expression untouched by chaos',
  },
  divine_stoic: {
    label: 'Thần thánh · Vô cảm',
    prompt:
      'emotionless timeless deity expression, luminous glowing irises (or sacred core eye), absolute cosmic stillness',
  },
};

export const POSE_ARCHETYPE_SPECS: Record<
  PoseArchetype,
  { label: string; group: string; prompt: string }
> = {
  serene_drift: {
    label: 'Thư thái · Thả trôi',
    group: 'Thư thái',
    prompt:
      'weightless reclining or lazily drifting mid-air on silk ribbons, clouds, or astral currents; gently arched relaxed torso, unhurried dreamy posture, limbs trailing effortlessly in zero gravity',
  },
  gentle_grace: {
    label: 'Nhẹ nhàng · Thanh tao',
    group: 'Nhẹ nhàng',
    prompt:
      'gentle poised hover or soft delicate step, subtle graceful gesture channeling a small luminous spark, petal, or energy wisp with serene flowing elegance (never stiff upright symmetry)',
  },
  perched_leisure: {
    label: 'Ngồi vắt vẻo · Tựa pháp khí',
    group: 'Thư thái',
    prompt:
      'casually perched or lounging effortlessly atop a giant crescent, floating crystal shard, articulated wing-frame, lantern, or coiled tail with relaxed asymmetrical dangling posture and effortless poise',
  },
  sovereign_command: {
    label: 'Uy nghiêm · Hiệu lệnh',
    group: 'Mạnh mẽ',
    prompt:
      'commanding elevated sovereign posture — chin slightly raised, arms/limbs/crests gracefully extended outward in a sweeping authoritative gesture directing colossal surrounding blade-wings, orbiting relics, or energy constructs, staggered mid-air stance radiating imperial dominance',
  },
  mighty_surge: {
    label: 'Mạnh mẽ · Bùng nổ',
    group: 'Mạnh mẽ',
    prompt:
      'explosive power-unleash stance — chest braced forward, head raised fiercely, limbs and surrounding elemental crests erupting outward in raw kinetic force and overwhelming battle energy',
  },
  dynamic_strike: {
    label: 'Lao chéo · Tốc độ',
    group: 'Mạnh mẽ',
    prompt:
      'high-speed diagonal lunge or mid-air sweeping dash, torso twisted sharply in forward momentum with hair, ribbons, blades, or energy wakes streaming violently behind like a comet',
  },
  acrobatic_twist: {
    label: 'Xoay mình · Ngoái nhìn',
    group: 'Nhẹ nhàng',
    prompt:
      'theatrical mid-air spiral S-curve twist with back partially turned and an alluring sharp over-the-shoulder glance, swirling draperies, tail, or energy ribbons coiling dynamically around the body axis',
  },
  sacred_meditation: {
    label: 'Tọa thiền · Đồng tâm',
    group: 'Thần thánh',
    prompt:
      'still transcendent meditative hover or balanced sacred-throne alignment centered serenely inside geometric rings or Mandala arrays, poised in timeless divine calm',
  },
  predator_prowl: {
    label: 'Săn mồi · Khom thấp',
    group: 'Chiến đấu',
    prompt:
      'low-slung coiled predatory crouch or ambush stance hugging the lower plane, head lowered with razor-sharp focus, claws, blades, or horns angled forward ready to strike',
  },
  colossus_guard: {
    label: 'Trụ vững · Cự nhân',
    group: 'Mạnh mẽ',
    prompt:
      'immovable heavyweight bastion stance anchored firmly to the ground plane with broad towering shoulders, colossal shield/armor plates, and unshakable guardian weight',
  },
};

export const VIBE_SPECS: Record<VibeTone, { label: string; prompt: string }> = {
  fierce_agile: { label: 'Sắc lạnh – Nhanh nhẹn', prompt: 'fierce, sharp-eyed, razor-fast predatory focus' },
  regal_mystic: { label: 'Thần bí – Cao quý', prompt: 'regal, serene, mystical sovereign presence' },
  ethereal_dreamy: {
    label: 'Mộng ảo – Thanh tao',
    prompt: 'ethereal, dreamy, graceful noble elegance and poetic theatrical aura',
  },
  brutal_heavy: { label: 'Cuồng bạo – Nặng nề', prompt: 'overwhelming, immovable juggernaut intensity' },
  mischievous_dark: { label: 'Tinh quái – Hiểm ác', prompt: 'cunning, eerie, grinning abyssal trickster aura' },
  ancient_divine: { label: 'Cổ đại – Uy nghiêm', prompt: 'transcendent, sacred, timeless cosmic deity aura' },
  playful_bright: { label: 'Thân thiện – Tươi sáng', prompt: 'spirited, bright, energetic starter companion charm' },
};

/**
 * SOP v3.4 11-Rank Visual Budget Pyramid (`D` -> `ancient`):
 * Humble, grounded, restrained silhouette budgets for Sub-S (`D/C/B/A`, NO Ultimate, NO cosmic sky-domes),
 * escalating monotonically through `S -> legendary -> mega -> mega_s -> galaxy -> titan -> ancient`.
 */
export const RANK_BUDGET_SPECS: Record<PetRank, string> = {
  D: 'humble grounded starter-grade fantasy creature with 3 clean flat colors, simple compact silhouette, zero armor clutter, zero giant rings or cosmic sky-domes',
  C: 'grounded novice-warrior spirit with crisp elemental crests or tufts, light natural markings, clean modest silhouette, strictly no heavy relic halos or cosmic aura',
  B: 'agile elite-grade combat spirit with distinct elemental blades or crests, sharpened vector lines, disciplined silhouette with no grand halo rings or cosmic clutter',
  A: 'high-command champion spirit with refined layered elemental plates and one bold signature weapon or crest, sharp focus, zero cosmic sky-domes or back halo rings',
  S: 'crisp S-rank champion silhouette with 1 unmistakable gilded focal crest motif and sleek dynamic trims; forbid giant cosmic galaxy halos',
  legendary: 'mythic sacred beast/champion with ancient amber rune markings and orbiting elemental motifs',
  mega: 'high-contrast combat-refined platinum blade armor and sharp biological blades, fierce edge',
  mega_s: 'wide zoomed-out grand stage composition: small core figure (~45-50% canvas height, tiny <1/12 head for humanoids) dwarfed by colossal towering astral silk crests, wings, scrollwork, or constructs arching far above and expanding 3.5-4x wider left and right (no circular back rings or busy gold trim)',
  galaxy: 'wide zoomed-out grand stage composition: small core figure (~45-50% canvas height, tiny <1/12 head for humanoids) dwarfed by colossal towering cosmic nebula crests, wings, scrollwork, or constructs arching far above and expanding 3.5-4x wider left and right (no circular back rings or busy gold trim)',
  titan: 'heavy broad-shouldered colossus silhouette with exposed reactor core and massive geometric seismic plates',
  ancient: 'surreal divine symmetrical/sacred geometry construct with concentric ancient mandala rings or celestial eyes',
};

/**
 * SOP v3.4 3-Form Evolutionary Visual Progression (applies to ALL 11 Ranks `D..ancient`,
 * sharing ONE unified Rank and ONE shared Level `Lv 1..30`).
 */
export const FORM_PROGRESSION_SPECS: Record<
  PetForm,
  { label: string; minLevel: number; prompt: string; scaleOffset: number }
> = {
  1: {
    label: 'Dạng 1 (Sơ Khởi · Lv 1–9)',
    minLevel: 1,
    prompt:
      'Form 1 initial evolutionary stage: compact charismatic base proportions preserving the unmistakable lineage motif and face/eye identity of its Rank, restrained ornament budget so Form 2 and Form 3 escalate cleanly',
    scaleOffset: -0.1,
  },
  2: {
    label: 'Dạng 2 (Trưởng Thành · Lv 10–19)',
    minLevel: 10,
    prompt:
      'Form 2 evolved intermediate stage (unlocked at Lv 10): sharper anatomical crests, expanded weapon or elemental silhouette, matured dynamic battle poise preserving exact Form 1 facial identity and core palette',
    scaleOffset: 0,
  },
  3: {
    label: 'Dạng 3 (Tối Thượng · Lv 20–30)',
    minLevel: 20,
    prompt:
      'Form 3 apex final evolutionary stage (unlocked at Lv 20): full commanding master silhouette expressing the complete visual budget of its Rank with matured armor, crests, and unmistakable focal silhouette',
    scaleOffset: 0.08,
  },
};

export const TIER_BUDGET_SPECS: Record<PetTier, string> = {
  D: RANK_BUDGET_SPECS.D,
  C: RANK_BUDGET_SPECS.C,
  B: RANK_BUDGET_SPECS.B,
  A: RANK_BUDGET_SPECS.A,
  common_1: 'minimalist three-color fantasy starter with one hallmark elemental shape in the silhouette, simple dark outlines, zero giant rings or heavy armor',
  common_2: 'evolved intermediate creature, sharper biological crests/fangs, clean vector gradients, still compact',
  common_3: 'final common evolution stage, sleek battle-ready plates and clear elemental accents',
  S: RANK_BUDGET_SPECS.S,
  legendary: RANK_BUDGET_SPECS.legendary,
  mega: RANK_BUDGET_SPECS.mega,
  mega_s: RANK_BUDGET_SPECS.mega_s,
  galaxy: RANK_BUDGET_SPECS.galaxy,
  galaxy_awakened: 'awakened transcendent fantasy silhouette with radiant crystalline energy fractures, expanded sweeping filigree crests, and intensified celestial star-aura',
  titan: RANK_BUDGET_SPECS.titan,
  ancient: RANK_BUDGET_SPECS.ancient,
  special_fantasy: 'thematic festival/Xianxia/cyberpunk costume flourish while preserving crisp Flash vector clarity',
};
