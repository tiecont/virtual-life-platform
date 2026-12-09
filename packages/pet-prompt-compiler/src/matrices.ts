import type { PetElement, PetTier } from '@aetheria/asset-manifest-core';
import type { BodyPlan, DesignMaterial, SilhouetteAnchor, VibeTone } from './types';

export const WORLD_LOCK_V3_DARK =
  '2010s Asian Flash webgame RPG monster/hero sprite (AoQi Legend / Aola Star / Pokiwar aesthetic), razor-sharp dynamic black/colored ink lineart with crisp tapered tips, sleek glossy hard-edged vector gradients, vibrant high-contrast colors, three-quarter dynamic combat stance facing RIGHT. Full body and all weapons/ribbons completely inside frame with at least 15% empty margin on all four sides, centered, isolated on a clean flat solid deep midnight-navy background (#0B0A18) so bright white-core highlights pop vividly.';

export const WORLD_LOCK_COMMON_1_LIGHT =
  '2010s Asian Flash webgame RPG starter creature sprite (AoQi Legend / Pokiwar aesthetic), clean bold dark ink outlines, crisp flat-to-soft Flash vector shading, maximum 3 clear main colors, compact cute 1.5-1.8 head ratio facing RIGHT. Full body centered inside frame with at least 15% empty margin on all four sides, isolated on a clean flat solid pure white background (#FFFFFF).';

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
    palette: 'abyssal violet-black, blood crimson, cold silver, neon magenta core',
    motifs: 'shadow puppeteer threads, razor-edged dark mist, arcane seals',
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
    visual: 'thick interlocking geometric mecha plates, visible precision joints, glowing reactor cores and visor optics',
    sfx: 'hydraulic servo punch, heavy bass mechanical slam, charging laser hum',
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
    mecha: 'high-orbital white-gold seraphic exo-frame with glowing solar lens',
    shadow_cloth: 'long celestial white-gold Xianxia ribbons inscribed with sun-moon sigils',
  },
  dark: {
    crystal: 'sharp obsidian-amethyst void crystal shards pulsing with neon magenta veins',
    organic: 'midnight phantom fur/scales with blood-crimson razor claws and cold silver eyes',
    armored_metal: 'night-silver and abyssal-black cursed armor with neon violet core seams',
    pure_energy: 'hard-edged abyssal violet plasma tendrils and razor dark-matter crescents',
    mecha: 'stealth violet-black phantom mech frame with crimson hunter visors',
    shadow_cloth: 'elongated blood-violet puppet-master silk ribbons trailing glowing rune threads',
  },
};

export function lookupElementMaterialBlend(element: PetElement, material: DesignMaterial): string {
  return MATERIAL_BY_ELEMENT_DESCRIPTOR[element][material];
}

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
    prompt: 'dynamic S-curved silhouette framed by sweeping elongated elemental ribbons and multi-tails',
    hasWings: false,
  },
  orbiting_relics: {
    label: 'Ấn trận / Pháp khí / Phi kiếm bay quanh',
    prompt: 'mystic geometric silhouette framed by floating sacred relics, flying blades, or rune talismans orbiting behind',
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
    prompt: 'dramatic silhouette anchored by razor-tipped crystalline/energy blade-wings spread cleanly behind the shoulders',
    hasWings: true,
  },
};

export const VIBE_SPECS: Record<VibeTone, { label: string; prompt: string }> = {
  fierce_agile: { label: 'Sắc lạnh – Nhanh nhẹn', prompt: 'fierce, sharp-eyed, razor-fast predatory focus' },
  regal_mystic: { label: 'Thần bí – Cao quý', prompt: 'regal, serene, mystical sovereign presence' },
  brutal_heavy: { label: 'Cuồng bạo – Nặng nề', prompt: 'overwhelming, immovable juggernaut intensity' },
  mischievous_dark: { label: 'Tinh quái – Hiểm ác', prompt: 'cunning, eerie, grinning abyssal trickster aura' },
  ancient_divine: { label: 'Cổ đại – Uy nghiêm', prompt: 'transcendent, sacred, timeless cosmic deity aura' },
  playful_bright: { label: 'Thân thiện – Tươi sáng', prompt: 'spirited, bright, energetic starter companion charm' },
};

export const TIER_BUDGET_SPECS: Record<PetTier, string> = {
  common_1: 'minimalist 3-color biological design, simple dark outlines, zero giant rings or heavy armor',
  common_2: 'evolved intermediate creature, sharper biological crests/fangs, clean vector gradients, still compact',
  common_3: 'final common evolution stage, sleek battle-ready plates and clear elemental accents',
  S: 'crisp S-rank fixed champion silhouette with 1 signature weapon or compact pauldron; forbid giant galaxy halos',
  legendary: 'mythic sacred beast/champion with ancient rune markings and orbiting elemental motifs',
  mega: 'high-contrast combat-refined armor and sharp biological blades, fierce edge',
  mega_s: 'sleek supernatural Mega S silhouette with luminous silk ribbons, crown, or mystic instrument',
  galaxy: 'high-rank Xianxia-cosmic asymmetrical silhouette with oversized weapon and radiant back seal',
  galaxy_awakened: 'awakened radiant core cracking through armor with intensified cosmic seal behind back',
  titan: 'heavy broad-shouldered colossus silhouette with exposed reactor core and massive geometric plates',
  ancient: 'surreal divine symmetrical/sacred geometry construct with concentric rings or celestial eyes',
  special_fantasy: 'thematic festival/Xianxia/cyberpunk costume flourish while preserving crisp Flash vector clarity',
};
