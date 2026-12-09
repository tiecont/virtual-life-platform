export const ASSET_TYPES = ['pet', 'vfx', 'audio', 'arena', 'board', 'ui', 'item'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export const EVOLVABLE_TIERS = ['common_1', 'common_2', 'common_3'] as const;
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

export const ALL_PET_TIERS = [...EVOLVABLE_TIERS, ...FIXED_LEGENDARY_TIERS] as const;
export type PetTier = (typeof ALL_PET_TIERS)[number];
export type ProgressionType = 'evolvable' | 'fixed_legendary';

export const PET_ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth', 'light', 'dark'] as const;
export type PetElement = (typeof PET_ELEMENTS)[number];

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
  manifest_version: '3.2.0';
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
  schema_version: '3.2.0';
  pet: {
    id: string;
    name: string;
    element: PetElement;
    tier: PetTier;
    progression_type: ProgressionType;
    design_axes: {
      element: PetElement;
      tier: PetTier;
      material: string;
      body_plan: string;
      silhouette_anchor: string;
      vibe: string;
      has_wings: boolean;
      seed: string;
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
    };
  };
  rendering: Record<string, unknown>;
  choreography: {
    battle_entry: string;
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
