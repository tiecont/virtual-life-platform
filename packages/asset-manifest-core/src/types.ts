export const ASSET_TYPES = ['pet', 'vfx', 'audio', 'arena', 'board', 'ui', 'item'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

/**
 * SOP v3.4 Canonical 11-Rank Ordered Ladder (`D` -> `ancient`).
 * Every Pet line in ALL 11 ranks has 3 evolutionary forms (`form: 1 -> 2 -> 3`,
 * `progression_type: 'evolvable'`) sharing ONE identical `rank` and ONE shared Level (`Lv 1..30`).
 */
export const PET_RANKS = [
  'D',
  'C',
  'B',
  'A',
  'S',
  'legendary',
  'mega',
  'mega_s',
  'galaxy',
  'titan',
  'ancient',
] as const;
export type PetRank = (typeof PET_RANKS)[number];

/** Sub-S ranks (`D`, `C`, `B`, `A`): NO Ultimate across all 3 forms (Passive + Basic + Elemental + Rage only). */
export const SUB_S_RANKS = ['D', 'C', 'B', 'A'] as const;
export type SubSPetRank = (typeof SUB_S_RANKS)[number];

/** S+ ranks (`S` -> `ancient`): Unlock signature Ultimate across all 3 forms (`1, 2, 3`). */
export const S_PLUS_RANKS = [
  'S',
  'legendary',
  'mega',
  'mega_s',
  'galaxy',
  'titan',
  'ancient',
] as const;
export type SPlusPetRank = (typeof S_PLUS_RANKS)[number];

/** Canonical 3 evolutionary forms (`Form 1` Lv 1..9 -> `Form 2` Lv 10..19 -> `Form 3` Lv 20..30). */
export const PET_FORMS = [1, 2, 3] as const;
export type PetForm = (typeof PET_FORMS)[number];

export type RankAtmosphereAllowance =
  | 'none'
  | 'focal'
  | 'horizon'
  | 'field'
  | 'dome'
  | 'cosmic'
  | 'seismic'
  | 'sacred';

export interface RankVisualTierSpec {
  rank: PetRank;
  index: number;
  labelVi: string;
  labelEn: string;
  hasUltimate: boolean;
  frameKey: string;
  frameStyle: string;
  accentHex: string;
  borderHex: string;
  vfxScale: number;
  shakeMul: number;
  dimAlpha: number;
  hitstopMs: number;
  atmosphereAllowance: RankAtmosphereAllowance;
  backAuraRecommended: boolean;
}

/**
 * SOP v3.4 11-Rank Visual, Frame & Game-Feel Pyramid (`D` -> `ancient`).
 * Sub-S (`D..A`) stay grounded (`shakeMul 0.25..0.65`, NO cosmic sky-domes, NO Ultimate);
 * S+ (`S..ancient`) escalate progressively from Gold focal crests to Sacred Ancient Mandala eclipses.
 */
export const RANK_VISUAL_TIERS: Record<PetRank, RankVisualTierSpec> = {
  D: {
    rank: 'D',
    index: 0,
    labelVi: 'Hạng D',
    labelEn: 'Rank D',
    hasUltimate: false,
    frameKey: 'frame_rank_d_slate',
    frameStyle: 'Matte Slate Stone',
    accentHex: '#94A3B8',
    borderHex: '#64748B',
    vfxScale: 0.72,
    shakeMul: 0.25,
    dimAlpha: 0,
    hitstopMs: 40,
    atmosphereAllowance: 'none',
    backAuraRecommended: false,
  },
  C: {
    rank: 'C',
    index: 1,
    labelVi: 'Hạng C',
    labelEn: 'Rank C',
    hasUltimate: false,
    frameKey: 'frame_rank_c_bronze',
    frameStyle: 'Tempered Bronze',
    accentHex: '#34D399',
    borderHex: '#059669',
    vfxScale: 0.8,
    shakeMul: 0.35,
    dimAlpha: 0,
    hitstopMs: 48,
    atmosphereAllowance: 'none',
    backAuraRecommended: false,
  },
  B: {
    rank: 'B',
    index: 2,
    labelVi: 'Hạng B',
    labelEn: 'Rank B',
    hasUltimate: false,
    frameKey: 'frame_rank_b_cobalt',
    frameStyle: 'Brushed Cobalt Steel',
    accentHex: '#38BDF8',
    borderHex: '#0284C7',
    vfxScale: 0.88,
    shakeMul: 0.5,
    dimAlpha: 0,
    hitstopMs: 56,
    atmosphereAllowance: 'none',
    backAuraRecommended: false,
  },
  A: {
    rank: 'A',
    index: 3,
    labelVi: 'Hạng A',
    labelEn: 'Rank A',
    hasUltimate: false,
    frameKey: 'frame_rank_a_amethyst',
    frameStyle: 'Royal Amethyst Crest',
    accentHex: '#C084FC',
    borderHex: '#9333EA',
    vfxScale: 0.96,
    shakeMul: 0.65,
    dimAlpha: 0.08,
    hitstopMs: 66,
    atmosphereAllowance: 'none',
    backAuraRecommended: false,
  },
  S: {
    rank: 'S',
    index: 4,
    labelVi: 'Hạng S',
    labelEn: 'Rank S',
    hasUltimate: true,
    frameKey: 'frame_rank_s_gold',
    frameStyle: 'Gold Crest',
    accentHex: '#FACC15',
    borderHex: '#CA8A04',
    vfxScale: 1.05,
    shakeMul: 0.82,
    dimAlpha: 0.28,
    hitstopMs: 80,
    atmosphereAllowance: 'focal',
    backAuraRecommended: false,
  },
  legendary: {
    rank: 'legendary',
    index: 5,
    labelVi: 'Huyền Thoại',
    labelEn: 'Legendary',
    hasUltimate: true,
    frameKey: 'frame_rank_legendary_amber',
    frameStyle: 'Mythic Amber',
    accentHex: '#FB923C',
    borderHex: '#EA580C',
    vfxScale: 1.12,
    shakeMul: 0.94,
    dimAlpha: 0.4,
    hitstopMs: 92,
    atmosphereAllowance: 'horizon',
    backAuraRecommended: true,
  },
  mega: {
    rank: 'mega',
    index: 6,
    labelVi: 'Mega',
    labelEn: 'Mega',
    hasUltimate: true,
    frameKey: 'frame_rank_mega_platinum',
    frameStyle: 'Platinum Blade',
    accentHex: '#F43F5E',
    borderHex: '#E11D48',
    vfxScale: 1.18,
    shakeMul: 1.05,
    dimAlpha: 0.5,
    hitstopMs: 102,
    atmosphereAllowance: 'field',
    backAuraRecommended: true,
  },
  mega_s: {
    rank: 'mega_s',
    index: 7,
    labelVi: 'Mega S',
    labelEn: 'Mega S',
    hasUltimate: true,
    frameKey: 'frame_rank_mega_s_astral',
    frameStyle: 'Astral Silk',
    accentHex: '#E879F9',
    borderHex: '#C026D3',
    vfxScale: 1.24,
    shakeMul: 1.15,
    dimAlpha: 0.58,
    hitstopMs: 112,
    atmosphereAllowance: 'dome',
    backAuraRecommended: true,
  },
  galaxy: {
    rank: 'galaxy',
    index: 8,
    labelVi: 'Thiên Hà',
    labelEn: 'Galaxy',
    hasUltimate: true,
    frameKey: 'frame_rank_galaxy_nebula',
    frameStyle: 'Cosmic Nebula',
    accentHex: '#60A5FA',
    borderHex: '#2563EB',
    vfxScale: 1.32,
    shakeMul: 1.26,
    dimAlpha: 0.68,
    hitstopMs: 122,
    atmosphereAllowance: 'cosmic',
    backAuraRecommended: true,
  },
  titan: {
    rank: 'titan',
    index: 9,
    labelVi: 'Titan',
    labelEn: 'Titan',
    hasUltimate: true,
    frameKey: 'frame_rank_titan_reactor',
    frameStyle: 'Reactor Titan',
    accentHex: '#22D3EE',
    borderHex: '#0891B2',
    vfxScale: 1.38,
    shakeMul: 1.38,
    dimAlpha: 0.74,
    hitstopMs: 132,
    atmosphereAllowance: 'seismic',
    backAuraRecommended: true,
  },
  ancient: {
    rank: 'ancient',
    index: 10,
    labelVi: 'Cổ Đại',
    labelEn: 'Ancient',
    hasUltimate: true,
    frameKey: 'frame_rank_ancient_mandala',
    frameStyle: 'Sacred Ancient Mandala',
    accentHex: '#FEF08A',
    borderHex: '#D97706',
    vfxScale: 1.46,
    shakeMul: 1.5,
    dimAlpha: 0.82,
    hitstopMs: 145,
    atmosphereAllowance: 'sacred',
    backAuraRecommended: true,
  },
};

const RANK_ALIASES: Record<string, PetRank> = {
  d: 'D',
  rank_d: 'D',
  c: 'C',
  rank_c: 'C',
  b: 'B',
  rank_b: 'B',
  a: 'A',
  rank_a: 'A',
  s: 'S',
  rank_s: 'S',
  legendary: 'legendary',
  leg: 'legendary',
  huyen_thoai: 'legendary',
  mega: 'mega',
  mega_s: 'mega_s',
  megas: 'mega_s',
  galaxy: 'galaxy',
  galaxy_awakened: 'galaxy',
  thien_ha: 'galaxy',
  titan: 'titan',
  ancient: 'ancient',
  co_dai: 'ancient',
  // Legacy v3.2 / v3.3 tier aliases
  common_1: 'D',
  common_2: 'C',
  common_3: 'B',
  basic: 'C',
  special_fantasy: 'legendary',
};

export function isPetRank(value: unknown): value is PetRank {
  return typeof value === 'string' && (PET_RANKS as readonly string[]).includes(value);
}

export function isPetForm(value: unknown): value is PetForm {
  return value === 1 || value === 2 || value === 3;
}

export function isSubSRank(rank: string): rank is SubSPetRank {
  return (SUB_S_RANKS as readonly string[]).includes(rank);
}

export function isSPlusRank(rank: string): rank is SPlusPetRank {
  return (S_PLUS_RANKS as readonly string[]).includes(rank);
}

export function getRankIndex(rank: PetRank | string): number {
  return (PET_RANKS as readonly string[]).indexOf(rank);
}

export function normalizePetRank(raw: unknown): PetRank | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isPetRank(trimmed)) return trimmed;
  const normalized = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
  return RANK_ALIASES[normalized] ?? null;
}

/** @deprecated Legacy SOP v3.2/v3.3 common tier labels; SOP v3.4 uses `PET_RANKS` (`D..ancient`) + `PET_FORMS` (`1|2|3`). */
export const EVOLVABLE_TIERS = ['common_1', 'common_2', 'common_3'] as const;

/** @deprecated Legacy SOP v3.2/v3.3 S+ fixed_legendary tier labels; abolished in SOP v3.4 where ALL 11 ranks evolve `1 -> 2 -> 3`. */
export const FIXED_LEGENDARY_TIERS = [
  'S',
  'legendary',
  'mega',
  'mega_s',
  'galaxy',
  'galaxy_awakened',
  'titan',
  'ancient',
  'special_fantasy',
] as const;

/** Backwards-compatible union of canonical 11 ranks + legacy v3.2/v3.3 tier identifiers. */
export const ALL_PET_TIERS = [
  ...SUB_S_RANKS,
  ...EVOLVABLE_TIERS,
  ...FIXED_LEGENDARY_TIERS,
] as const;
export type PetTier = (typeof ALL_PET_TIERS)[number];
export type ProgressionType = 'evolvable' | 'fixed_legendary';

export const PET_ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth', 'light', 'dark'] as const;
export type PetElement = (typeof PET_ELEMENTS)[number];

export const MOTION_RIGS = [
  'grounded_small',
  'grounded_agile',
  'grounded_heavy',
  'floating_hover',
  'serpentine_coil',
  'radiant_emblem',
] as const;
export type MotionRig = (typeof MOTION_RIGS)[number];

export interface PetConceptBrief {
  direction: string;
  motion_rig: MotionRig;
  signature: string;
  pose: string;
  expression: string;
  palette: string;
}

export const ENTITY_ARCHETYPES = [
  'beast_mythic',
  'humanoid_avatar',
  'elemental_cosmic',
  'living_relic',
  'duo_swarm',
] as const;
export type EntityArchetype = (typeof ENTITY_ARCHETYPES)[number];

export const CULTURAL_MOTIFS = [
  'xuanhuan',
  'mythic_ancient',
  'cyber_mecha',
  'gothic_abyss',
  'royal_celestial',
  'tribal_primal',
] as const;
export type CulturalMotif = (typeof CULTURAL_MOTIFS)[number];

export const COMPOSITION_GEOMETRIES = [
  'asymmetric_dynamic',
  'sacred_symmetry',
  'spiral_vortex',
  'dominant_monolith',
] as const;
export type CompositionGeometry = (typeof COMPOSITION_GEOMETRIES)[number];

export interface AssetRef {
  r2_key: string;
  sha256: string;
  updated_at: string;
}

export interface ManifestFileEntry {
  path: string;
  r2_key: string;
  sha256: string;
  size_bytes: number;
  mime_type: string;
}

export interface RequiredCapabilities {
  min_engine_schema: string;
  board_ops: string[];
  motion_presets: string[];
  motion_rigs?: string[];
  statuses: string[];
}

export interface AssetDependency {
  asset_type: AssetType;
  asset_key: string;
  min_version: string;
}

export interface QaReport {
  validated: boolean;
  sim_matches?: number;
  sim_crashes?: number;
  checked_at: string;
  notes?: string[];
}

export interface AssetManifestV32 {
  manifest_version: '3.2.0' | '3.3.0' | '3.4.0';
  asset_type: AssetType;
  asset_key: string;
  display_name: string;
  version: string;
  content_sha256: string;
  r2_prefix: string;
  files: ManifestFileEntry[];
  required_capabilities: RequiredCapabilities;
  asset_dependencies: AssetDependency[];
  qa_report: QaReport;
  payload: Record<string, unknown>;
  published_at: string;
  published_by: string;
}

export type AssetManifestV33 = AssetManifestV32;
export type AssetManifestV34 = AssetManifestV32;

export interface ParsedAssetVersion {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  sha8: string | null;
}

export interface EngineCapabilities {
  schema_version: string;
  engine_schema_version: string;
  board_ops: readonly string[];
  motion_presets: readonly string[];
  motion_rigs?: readonly string[];
  statuses: readonly string[];
  vfx_contracts?: readonly string[];
  ui_frames?: readonly string[];
}

export interface ActiveAssetRecord {
  asset_type: AssetType;
  asset_key: string;
  status: 'released' | 'disabled';
  active_version: string;
  active_r2_prefix: string;
  active_manifest: AssetManifestV32;
}

export interface CompatibilityGateContext {
  engineCapabilities: EngineCapabilities;
  releasedAssets: readonly ActiveAssetRecord[];
  batchManifests?: readonly AssetManifestV32[];
  existingR2Keys?: ReadonlySet<string>;
}

export interface CompatibilityGateCheck {
  passed: boolean;
  reasons: string[];
}

export interface AssetDiffSummary {
  is_new: boolean;
  previous_version: string | null;
  added_files: string[];
  removed_files: string[];
  changed_files: string[];
  metadata_changes: string[];
}

export interface CompatibilityGateReport {
  asset_type: AssetType;
  asset_key: string;
  version: string;
  status: 'READY' | 'BLOCKED';
  checks: {
    code_capability: CompatibilityGateCheck;
    asset_dependency: CompatibilityGateCheck;
    integrity_qa: CompatibilityGateCheck;
    diff: AssetDiffSummary;
  };
  blocking_reasons: string[];
}

export interface BatchCompatibilityReport {
  status: 'READY' | 'BLOCKED';
  items: CompatibilityGateReport[];
  blocking_reasons: string[];
}

export interface PetBlueprintV32 {
  schema_version: '3.2.0' | '3.3.0' | '3.4.0';
  pet: {
    id: string;
    name: string;
    element: PetElement;
    tier: PetTier;
    /** SOP v3.4 canonical 11-rank value (identical across all 3 evolutionary forms). */
    rank?: PetRank;
    /** SOP v3.4 evolutionary form index (1 -> 2 at Lv 10, 2 -> 3 at Lv 20). */
    form?: PetForm;
    /** SOP v3.4 evolutionary line identifier shared across all 3 forms. */
    evolution_line?: string;
    /** SOP v3.4 parent form Pet ID (null for Form 1). */
    evolves_from?: string | null;
    progression_type: ProgressionType;
    design_axes: {
      element: PetElement;
      tier: PetTier;
      rank?: PetRank;
      form?: PetForm;
      material: string;
      entity_archetype?: EntityArchetype;
      motion_rig?: MotionRig;
      body_plan?: string;
      cultural_motif?: CulturalMotif[];
      composition_geometry?: CompositionGeometry;
      silhouette_anchor: string;
      vibe: string;
      has_wings: boolean;
      seed: string;
      concept_brief?: PetConceptBrief;
      traits?: Record<string, string>;
    };
    attack_style: 'melee' | 'ranged';
    scale_ratio: number;
    acquisition: {
      methods: string[];
      album_hint: string;
    };
    evolution: Record<string, unknown> | null;
    fixed_upgrade: {
      max_stars: number;
      breakthrough_levels: number[];
      aura_vfx_by_star: Record<string, string>;
    } | null;
    base_stats: {
      hp: number;
      atk: number;
      def: number;
      crit_rate?: number;
      speed?: number;
      max_shield?: number;
    };
  };
  rendering: Record<string, unknown>;
  choreography: {
    battle_entry: string;
    motion_rig?: MotionRig;
    motion_preset: string;
    [key: string]: unknown;
  };
  audio: Record<string, unknown>;
  skill_cards: Array<Record<string, unknown>>;
  asset_dependencies?: AssetDependency[];
  publishing?: {
    asset_type: 'pet';
    current_bundle_version: string | null;
    last_published_r2_prefix: string | null;
    last_published_at: string | null;
  };
}

export type PetBlueprintV33 = PetBlueprintV32;

export interface PetBlueprintV34 extends Omit<PetBlueprintV32, 'schema_version' | 'pet'> {
  schema_version: '3.4.0';
  pet: Omit<PetBlueprintV32['pet'], 'rank' | 'form' | 'progression_type'> & {
    rank: PetRank;
    form: PetForm;
    progression_type: 'evolvable';
  };
}
