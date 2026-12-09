import type {
  CompositionGeometry,
  CulturalMotif,
  EntityArchetype,
  MotionRig,
  PetElement,
  PetTier,
} from '@aetheria/asset-manifest-core';
import type { BodyPlan, DesignMaterial, SilhouetteAnchor, VibeTone } from './types';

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
export const WORLD_LOCK_V33_COMMON_1_LIGHT =
  '2010s Asian Flash webgame RPG starter creature sprite (AoQi Legend / Pokiwar aesthetic), clean bold dark ink outlines, crisp flat-to-soft Flash vector gradient shading, maximum 3 clear main colors, compact cute 1.5-1.8 head ratio (strictly no 3D render or painterly oil). Full body centered inside frame with at least 15% empty margin on all four sides, zero floor/cast shadow, zero text or UI border, isolated on a clean flat solid pure white background (#FFFFFF).';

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
    prompt: 'wide zoomed-out full-stage Pokiwar/AoQi fantasy spirit sprite: the slender long-legged 6.5-7 head humanoid figure herself is drawn SMALL and delicate in the lower-center of the canvas (tiny refined head occupying less than 1/12 of the image height, narrow delicate waist and long slender legs intact, entire human body height only ~45-50% of the canvas), dwarfed like a small jewel at the center of colossal surrounding fantasy structures — oversized horns/scrollwork towering high ABOVE her tiny head, and enormous billowing hair waves, gravity-defying detached sleeves, and jagged layered drapery exploding 3.5-4x wider than her body to the far left and far right (never a large close-up human portrait filling 70%+ of the height)',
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
    prompt: 'dramatic 3/4 tilted S-curve levitating composition facing RIGHT with wide horizontal asymmetrical sweep (1.3x wider than tall, never stiff front-facing upright symmetry)',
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
    prompt: 'wide zoomed-out horizontal macro-composition where the small slender figure is dwarfed by colossal surrounding fantasy forms: ONE giant thick glossy curling baroque scrollwork sculpture towering high above her tiny head and sweeping 3.5-4x wider than her torso to the far LEFT, balanced by impossibly enormous billowing hair waves and wildly flared two-tone skirt hems sweeping 3.5-4x wider to the far RIGHT, plus bold graphic ribbons looping across the front (massive Big-Medium-Small graphic contrast, strictly no symmetrical circular halo ring or close-up portrait framing)',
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
    prompt: 'extravagant asymmetrical fantasy silhouette anchored by stylized razor-tipped crystal/energy filigree blade-wings or floating articulated light-ribbon wing-sculptures sweeping widely behind the shoulders (ornate graphic vector shapes, never stiff realistic bird wings)',
    hasWings: true,
  },
};

export const VIBE_SPECS: Record<VibeTone, { label: string; prompt: string }> = {
  fierce_agile: { label: 'Sắc lạnh – Nhanh nhẹn', prompt: 'fierce, sharp-eyed, razor-fast predatory focus' },
  regal_mystic: { label: 'Thần bí – Cao quý', prompt: 'regal, serene, mystical sovereign presence' },
  ethereal_dreamy: {
    label: 'Mộng ảo – Thanh tao',
    prompt: 'ethereal, dreamy, graceful noble elegance with cool aloof narrow almond eyes, tilted 3/4 sideways glance, and poetic theatrical poise (never big round cute anime eyes)',
  },
  brutal_heavy: { label: 'Cuồng bạo – Nặng nề', prompt: 'overwhelming, immovable juggernaut intensity' },
  mischievous_dark: { label: 'Tinh quái – Hiểm ác', prompt: 'cunning, eerie, grinning abyssal trickster aura' },
  ancient_divine: { label: 'Cổ đại – Uy nghiêm', prompt: 'transcendent, sacred, timeless cosmic deity aura' },
  playful_bright: { label: 'Thân thiện – Tươi sáng', prompt: 'spirited, bright, energetic starter companion charm' },
};

export const TIER_BUDGET_SPECS: Record<PetTier, string> = {
  common_1: 'minimalist 3-color biological design, simple dark outlines, zero giant rings or heavy armor',
  common_2: 'evolved intermediate creature, sharper biological crests/fangs, clean vector gradients, still compact',
  common_3: 'final common evolution stage, sleek battle-ready plates and clear elemental accents',
  S: 'crisp S-rank fixed champion silhouette with 1 unmistakable focal motif and sleek dynamic trims; forbid giant galaxy halos',
  legendary: 'mythic sacred beast/champion with ancient rune markings and orbiting elemental motifs',
  mega: 'high-contrast combat-refined armor and sharp biological blades, fierce edge',
  mega_s: 'wide zoomed-out grand stage composition: SMALL slender long-legged figure (~45-50% canvas height, tiny <1/12 head) dwarfed by colossal towering glossy scrollwork arching far above her head and massive horizontal hair/drapery waves spanning 3.5-4x her body width left and right (no circular back rings or busy gold trim)',
  galaxy: 'wide zoomed-out grand stage composition: SMALL slender long-legged figure (~45-50% canvas height, tiny <1/12 head) dwarfed by colossal towering glossy scrollwork arching far above her head and massive horizontal hair/drapery waves spanning 3.5-4x her body width left and right (no circular back rings or busy gold trim)',
  galaxy_awakened: 'awakened transcendent fantasy silhouette with radiant crystalline energy fractures, expanded sweeping filigree crests, and intensified celestial star-aura',
  titan: 'heavy broad-shouldered colossus silhouette with exposed reactor core and massive geometric plates',
  ancient: 'surreal divine symmetrical/sacred geometry construct with concentric rings or celestial eyes',
  special_fantasy: 'thematic festival/Xianxia/cyberpunk costume flourish while preserving crisp Flash vector clarity',
};
