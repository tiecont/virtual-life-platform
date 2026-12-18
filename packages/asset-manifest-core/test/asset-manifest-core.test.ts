import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ALL_PET_TIERS,
  PET_FORMS,
  PET_RANKS,
  RANK_VISUAL_TIERS,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  evaluateBatchCompatibilityGate,
  evaluateCompatibilityGate,
  formatAssetVersion,
  getRankIndex,
  isSPlusRank,
  normalizePetRank,
  parseAssetVersion,
  satisfiesMinVersion,
  validateAssetManifest,
  validatePetBlueprintV32,
  validatePetBlueprintV33,
  validatePetBlueprintV34,
  type ActiveAssetRecord,
  type AssetManifestV32,
  type EngineCapabilities,
  type PetBlueprintV32,
  type PetBlueprintV33,
  type PetBlueprintV34,
  type PetForm,
  type PetRank,
} from '../src/index';

const SHA_A = '9c4f21a87e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d';
const SHA_B = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const CAPABILITIES: EngineCapabilities = {
  schema_version: '3.2.0',
  engine_schema_version: '3.2.0',
  board_ops: ['CONVERT_GEMS', 'CLEAR_ROW'],
  motion_presets: ['motion_insect_dart', 'motion_quadruped_prowl'],
  statuses: ['burn', 'poison'],
};

function makePetManifest(overrides: Partial<AssetManifestV32> = {}): AssetManifestV32 {
  const version = formatAssetVersion(1, 0, 0, SHA_A);
  return {
    manifest_version: '3.2.0',
    asset_type: 'pet',
    asset_key: 'wood_jade_mantis_s',
    display_name: 'Bọ Ngựa Ngọc Bích',
    version,
    content_sha256: SHA_A,
    r2_prefix: `bundles/pet/wood_jade_mantis_s/${version}/`,
    files: [
      {
        path: 'sprite.webp',
        r2_key: `bundles/pet/wood_jade_mantis_s/${version}/sprite.webp`,
        sha256: SHA_B,
        size_bytes: 68420,
        mime_type: 'image/webp',
      },
    ],
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: ['CONVERT_GEMS'],
      motion_presets: ['motion_insect_dart'],
      statuses: [],
    },
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: 'vfx_wood_emerald_cross_slash', min_version: 'v1.0.0' },
    ],
    qa_report: {
      validated: true,
      sim_matches: 20,
      sim_crashes: 0,
      checked_at: '2026-12-09T05:00:00Z',
    },
    payload: {},
    published_at: '2026-12-09T05:05:00Z',
    published_by: 'local-studio',
    ...overrides,
  };
}

function makeVfxManifest(overrides: Partial<AssetManifestV32> = {}): AssetManifestV32 {
  const version = formatAssetVersion(1, 0, 0, SHA_B);
  return {
    manifest_version: '3.2.0',
    asset_type: 'vfx',
    asset_key: 'vfx_wood_emerald_cross_slash',
    display_name: 'Ngọc Liềm Trảm VFX',
    version,
    content_sha256: SHA_B,
    r2_prefix: `bundles/vfx/vfx_wood_emerald_cross_slash/${version}/`,
    files: [
      {
        path: 'vfx.json',
        r2_key: `bundles/vfx/vfx_wood_emerald_cross_slash/${version}/vfx.json`,
        sha256: SHA_A,
        size_bytes: 1200,
        mime_type: 'application/json',
      },
    ],
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: [],
      motion_presets: [],
      statuses: [],
    },
    asset_dependencies: [],
    qa_report: {
      validated: true,
      checked_at: '2026-12-09T05:00:00Z',
    },
    payload: {},
    published_at: '2026-12-09T05:04:00Z',
    published_by: 'local-studio',
    ...overrides,
  };
}

describe('asset-manifest-core', () => {
  it('parses and compares immutable bundle versions strictly', () => {
    const formatted = formatAssetVersion(1, 2, 3, SHA_A);
    expect(formatted).toBe('v1.2.3-9c4f21a8');

    const parsed = parseAssetVersion(formatted);
    expect(parsed).toEqual({
      raw: 'v1.2.3-9c4f21a8',
      major: 1,
      minor: 2,
      patch: 3,
      sha8: '9c4f21a8',
    });
    expect(parseAssetVersion('1.2.3')).toBeNull();
    expect(parseAssetVersion('v1.2.3-ZZZZZZZZ')).toBeNull();
    expect(satisfiesMinVersion('v1.2.3-9c4f21a8', 'v1.2.0')).toBe(true);
    expect(satisfiesMinVersion('v1.1.9-9c4f21a8', 'v1.2.0')).toBe(false);
  });

  it('validates manifest v3.2 and rejects tampered r2 prefixes or sha mismatches', () => {
    const valid = makePetManifest();
    expect(validateAssetManifest(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makePetManifest({
      r2_prefix: 'bundles/pet/wrong/v1.0.0-9c4f21a8/',
      version: 'v1.0.0-deadbeef',
    });
    const res = validateAssetManifest(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces SOP Law 2 & 3 on Pet blueprint v3.2 (fixed_legendary S+, no spawn)', () => {
    const validBp: PetBlueprintV32 = {
      schema_version: '3.2.0',
      pet: {
        id: 'wood_jade_mantis_s',
        name: 'Bọ Ngựa Ngọc Bích',
        element: 'wood',
        tier: 'S',
        progression_type: 'fixed_legendary',
        design_axes: {
          element: 'wood',
          tier: 'S',
          material: 'crystal',
          body_plan: 'insectoid_armored',
          silhouette_anchor: 'asymmetric_limb',
          vibe: 'fierce_agile',
          has_wings: false,
          seed: 'test seed',
        },
        attack_style: 'melee',
        scale_ratio: 0.9,
        acquisition: { methods: ['stage_boss_drop'], album_hint: 'Boss drop' },
        evolution: null,
        fixed_upgrade: { max_stars: 5, breakthrough_levels: [25], aura_vfx_by_star: {} },
        base_stats: { hp: 1580, atk: 195, def: 110 },
      },
      rendering: {},
      choreography: {
        battle_entry: 'simultaneous_idle',
        motion_preset: 'motion_insect_dart',
      },
      audio: {},
      skill_cards: [{ id: 'ngoc_liem_doat_menh' }],
    };
    expect(validatePetBlueprintV32(validBp)).toEqual({ valid: true, errors: [] });

    const brokenBp = structuredClone(validBp);
    brokenBp.pet.progression_type = 'evolvable';
    brokenBp.pet.evolution = { next_pet_id: 'other' };
    brokenBp.choreography.battle_entry = 'spawn';
    const check = validatePetBlueprintV32(brokenBp);
    expect(check.valid).toBe(false);
    expect(check.errors.some((e) => e.includes('SOP Law 3'))).toBe(true);
    expect(check.errors.some((e) => e.includes('SOP Law 2'))).toBe(true);
  });

  it('blocks missing code capability, missing dependency, failed QA, and allows atomic Batch Release', () => {
    const pet = makePetManifest();
    const vfx = makeVfxManifest();

    // Missing VFX dependency blocks single Pet release
    const blockedDep = evaluateCompatibilityGate(pet, {
      engineCapabilities: CAPABILITIES,
      releasedAssets: [],
    });
    expect(blockedDep.status).toBe('BLOCKED');
    expect(blockedDep.checks.asset_dependency.passed).toBe(false);

    // Atomic Batch Release containing VFX + Pet passes READY
    const batch = evaluateBatchCompatibilityGate([vfx, pet], {
      engineCapabilities: CAPABILITIES,
      releasedAssets: [],
    });
    expect(batch.status).toBe('READY');
    expect(batch.blocking_reasons).toEqual([]);

    // Missing code capability blocks release
    const missingCapPet = makePetManifest({
      required_capabilities: {
        min_engine_schema: '3.3.0',
        board_ops: ['UNKNOWN_OP'],
        motion_presets: ['motion_missing'],
        statuses: [],
      },
    });
    const releasedVfx: ActiveAssetRecord = {
      asset_type: 'vfx',
      asset_key: vfx.asset_key,
      status: 'released',
      active_version: vfx.version,
      active_r2_prefix: vfx.r2_prefix,
      active_manifest: vfx,
    };
    const blockedCap = evaluateCompatibilityGate(missingCapPet, {
      engineCapabilities: CAPABILITIES,
      releasedAssets: [releasedVfx],
    });
    expect(blockedCap.status).toBe('BLOCKED');
    expect(blockedCap.checks.code_capability.passed).toBe(false);
    expect(blockedCap.checks.asset_dependency.passed).toBe(true);

    // Sim matches < 20 or sim_crashes > 0 blocks Pet release
    const badQa = evaluateCompatibilityGate(
      makePetManifest({
        qa_report: {
          validated: true,
          sim_matches: 10,
          sim_crashes: 1,
          checked_at: '2026-12-09T05:00:00Z',
        },
      }),
      { engineCapabilities: CAPABILITIES, releasedAssets: [releasedVfx] },
    );
    expect(badQa.status).toBe('BLOCKED');
    expect(badQa.checks.integrity_qa.passed).toBe(false);
  });

  it('validates SOP v3.3 blueprints with 6 motion_rigs, entity_archetype, cultural_motif, composition_geometry, and blocks unregistered motion_rig', () => {
    const validV33: PetBlueprintV33 = {
      schema_version: '3.3.0',
      pet: {
        id: 'light_solar_astrolabe_ancient',
        name: 'Thái Dương Tinh Bàn',
        element: 'light',
        tier: 'ancient',
        progression_type: 'fixed_legendary',
        design_axes: {
          element: 'light',
          tier: 'ancient',
          material: 'armored_metal',
          entity_archetype: 'living_relic',
          motion_rig: 'radiant_emblem',
          cultural_motif: ['mythic_ancient', 'royal_celestial'],
          composition_geometry: 'sacred_symmetry',
          silhouette_anchor: 'orbiting_relics',
          vibe: 'ancient_divine',
          has_wings: false,
          seed: 'Thánh vật nhật luân cổ đại xoay đồng tâm',
        },
        attack_style: 'ranged',
        scale_ratio: 0.95,
        acquisition: { methods: ['stage_boss_drop'], album_hint: 'Boss drop' },
        evolution: null,
        fixed_upgrade: { max_stars: 5, breakthrough_levels: [25], aura_vfx_by_star: {} },
        base_stats: { hp: 1620, atk: 205, def: 120 },
      },
      rendering: {},
      choreography: {
        battle_entry: 'simultaneous_idle',
        motion_rig: 'radiant_emblem',
        motion_preset: 'radiant_emblem',
      },
      audio: {},
      skill_cards: [{ id: 'nhat_luan_chan_nguyen' }],
    };
    expect(validatePetBlueprintV33(validV33)).toEqual({ valid: true, errors: [] });

    const invalidV33 = structuredClone(validV33);
    invalidV33.pet.design_axes.cultural_motif = ['xuanhuan', 'cyber_mecha', 'gothic_abyss'];
    (invalidV33.choreography as { motion_rig: string }).motion_rig = 'unknown_rig';
    const invalidRes = validatePetBlueprintV33(invalidV33);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.errors.some((e) => e.includes('cultural_motif'))).toBe(true);
    expect(invalidRes.errors.some((e) => e.includes('motion_rig'))).toBe(true);

    const vfx = makeVfxManifest();
    const releasedVfx: ActiveAssetRecord = {
      asset_type: 'vfx',
      asset_key: vfx.asset_key,
      status: 'released',
      active_version: vfx.version,
      active_r2_prefix: vfx.r2_prefix,
      active_manifest: vfx,
    };
    const v33Manifest = makePetManifest({
      manifest_version: '3.3.0',
      required_capabilities: {
        min_engine_schema: '3.2.0',
        board_ops: ['CONVERT_GEMS'],
        motion_presets: ['radiant_emblem'],
        motion_rigs: ['radiant_emblem'],
        statuses: [],
      },
    });
    const blockedRig = evaluateCompatibilityGate(v33Manifest, {
      engineCapabilities: CAPABILITIES,
      releasedAssets: [releasedVfx],
    });
    expect(blockedRig.status).toBe('BLOCKED');
    expect(blockedRig.checks.code_capability.reasons.some((r) => r.includes('motion_rig:radiant_emblem'))).toBe(true);

    const readyRig = evaluateCompatibilityGate(v33Manifest, {
      engineCapabilities: {
        ...CAPABILITIES,
        engine_schema_version: '3.3.0',
        motion_rigs: ['grounded_agile', 'radiant_emblem'],
        motion_presets: [...CAPABILITIES.motion_presets, 'radiant_emblem'],
      },
      releasedAssets: [releasedVfx],
    });
    expect(readyRig.status).toBe('READY');
  });

  it('canonicalizes SigV4 query parameters and paginates listR2Keys cleanly', async () => {
    const require = createRequire(import.meta.url);
    const { signedR2Request, listR2Keys } = require('../r2.cjs') as {
      signedR2Request: (input: {
        target: {
          endpoint: string;
          bucket: string;
          region: string;
          credentials: { accessKeyId: string; secretAccessKey: string };
        };
        method: 'GET';
        query?: string;
        now?: Date;
      }) => { url: URL; method: string; headers: Record<string, string>; body: Buffer };
      listR2Keys: (
        target: {
          endpoint: string;
          bucket: string;
          region: string;
          credentials: { accessKeyId: string; secretAccessKey: string };
        },
        prefix: string,
        requestFactory?: (
          url: URL,
          options: Record<string, unknown>,
          callback: (res: EventEmitter & { statusCode?: number; headers?: Record<string, string> }) => void,
        ) => EventEmitter & { end: () => void; destroy: (err?: Error) => void },
      ) => Promise<string[]>;
    };

    const target = {
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: 'test-bucket',
      region: 'auto',
      credentials: { accessKeyId: 'AKIA_TEST', secretAccessKey: 'SECRET_TEST' },
    };

    const unsorted = new URLSearchParams({ 'list-type': '2', prefix: 'bundles/' });
    unsorted.set('continuation-token', "tok !'()*a b");
    const signed = signedR2Request({
      target,
      method: 'GET',
      query: unsorted.toString(),
      now: new Date('2026-12-16T00:00:00.000Z'),
    });
    expect(signed.url.search).toBe(
      '?continuation-token=tok%20%21%27%28%29%2Aa%20b&list-type=2&prefix=bundles%2F',
    );

    const seenQueries: string[] = [];
    const pages = [
      '<ListBucketResult><Contents><Key>bundles/pet/a/v1/manifest.json</Key></Contents>' +
        '<NextContinuationToken>page2&amp;token=1</NextContinuationToken></ListBucketResult>',
      '<ListBucketResult><Contents><Key>bundles/pet/b/v1/manifest.json</Key></Contents></ListBucketResult>',
    ];
    let pageIndex = 0;
    const mockFactory = (
      url: URL,
      _options: Record<string, unknown>,
      cb: (res: EventEmitter & { statusCode?: number; headers?: Record<string, string> }) => void,
    ) => {
      seenQueries.push(url.search);
      const req = Object.assign(new EventEmitter(), {
        end() {
          const res = Object.assign(new EventEmitter(), { statusCode: 200, headers: {} });
          cb(res);
          res.emit('data', Buffer.from(pages[pageIndex++], 'utf8'));
          res.emit('end');
        },
        destroy() {},
      });
      return req;
    };

    const keys = await listR2Keys(target, 'bundles/', mockFactory);
    expect(keys).toEqual(['bundles/pet/a/v1/manifest.json', 'bundles/pet/b/v1/manifest.json']);
    expect(seenQueries).toEqual([
      '?list-type=2&prefix=bundles%2F',
      '?continuation-token=page2%26token%3D1&list-type=2&prefix=bundles%2F',
    ]);
  });

  it('exports the canonical 11-Rank ladder, helpers, and monotonic RANK_VISUAL_TIERS pyramid (SOP v3.4)', () => {
    expect(PET_RANKS).toEqual([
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
    ]);
    expect(SUB_S_RANKS).toEqual(['D', 'C', 'B', 'A']);
    expect(S_PLUS_RANKS).toEqual([
      'S',
      'legendary',
      'mega',
      'mega_s',
      'galaxy',
      'titan',
      'ancient',
    ]);
    expect(PET_FORMS).toEqual([1, 2, 3]);
    for (const rank of PET_RANKS) {
      expect(ALL_PET_TIERS).toContain(rank);
    }
    expect(ALL_PET_TIERS).toContain('common_1');
    expect(ALL_PET_TIERS).toContain('galaxy_awakened');
    expect(ALL_PET_TIERS).toContain('special_fantasy');

    PET_RANKS.forEach((rank, idx) => {
      expect(getRankIndex(rank)).toBe(idx);
      expect(isSPlusRank(rank)).toBe(idx >= 4);
      const spec = RANK_VISUAL_TIERS[rank];
      expect(spec.index).toBe(idx);
      expect(spec.hasUltimate).toBe(idx >= 4);
      if (idx < 4) {
        expect(spec.atmosphereAllowance).toBe('none');
        expect(spec.shakeMul).toBeGreaterThanOrEqual(0.25);
        expect(spec.shakeMul).toBeLessThanOrEqual(0.65);
      } else {
        expect(spec.atmosphereAllowance).not.toBe('none');
      }
      if (idx > 0) {
        const prev = RANK_VISUAL_TIERS[PET_RANKS[idx - 1]];
        expect(spec.vfxScale).toBeGreaterThan(prev.vfxScale);
        expect(spec.shakeMul).toBeGreaterThan(prev.shakeMul);
        expect(spec.hitstopMs).toBeGreaterThan(prev.hitstopMs);
      }
    });

    expect(getRankIndex('unknown')).toBe(-1);
    expect(normalizePetRank('d')).toBe('D');
    expect(normalizePetRank('Mega-S')).toBe('mega_s');
    expect(normalizePetRank('GALAXY_AWAKENED')).toBe('galaxy');
    expect(normalizePetRank('common_1')).toBe('D');
    expect(normalizePetRank('special_fantasy')).toBe('legendary');
    expect(normalizePetRank('not_a_rank')).toBeNull();
  });

  it('validates SOP v3.4 blueprints & manifests across all 11 ranks × 3 forms and rejects fixed_legendary or invalid evolution/ultimate gates', () => {
    const manifestV34 = makePetManifest({ manifest_version: '3.4.0' });
    expect(validateAssetManifest(manifestV34)).toEqual({ valid: true, errors: [] });

    const makeV34Blueprint = (rank: PetRank, form: PetForm): PetBlueprintV34 => ({
      schema_version: '3.4.0',
      pet: {
        id: `test_${rank.toLowerCase()}_0${form}`,
        name: `Test ${rank} Form ${form}`,
        element: 'water',
        tier: rank,
        rank,
        form,
        progression_type: 'evolvable',
        design_axes: {
          element: 'water',
          tier: rank,
          rank,
          form,
          material: 'crystal',
          entity_archetype: 'beast_mythic',
          motion_rig: 'floating_hover',
          cultural_motif: ['xuanhuan'],
          composition_geometry: 'asymmetric_dynamic',
          silhouette_anchor: 'flowing_ribbons_tails',
          vibe: 'regal_mystic',
          has_wings: false,
          seed: `Original ${rank} form ${form} water spirit`,
        },
        attack_style: 'ranged',
        scale_ratio: 0.9,
        acquisition: { methods: ['capture_orb'], album_hint: 'Capture Orb' },
        evolution:
          form === 3
            ? null
            : { next_pet_id: `test_${rank.toLowerCase()}_0${form + 1}`, min_level: form * 10 },
        fixed_upgrade: null,
        base_stats: { hp: 1000 + form * 200, atk: 80 + form * 20, def: 50 + form * 10 },
      },
      rendering: {},
      choreography: {
        battle_entry: 'simultaneous_idle',
        motion_rig: 'floating_hover',
        motion_preset: 'floating_hover',
      },
      audio: {},
      skill_cards: isSPlusRank(rank)
        ? [{ id: `ult_${rank.toLowerCase()}_0${form}`, type: 'ultimate', rarity: rank }]
        : [],
    });

    for (const rank of PET_RANKS) {
      for (const form of PET_FORMS) {
        const bp = makeV34Blueprint(rank, form);
        expect(validatePetBlueprintV34(bp)).toEqual({ valid: true, errors: [] });
        expect(validatePetBlueprintV33(bp)).toEqual({ valid: true, errors: [] });
      }
    }

    // Reject fixed_legendary in v3.4.0 even for ancient rank
    const legacyFixed = makeV34Blueprint('ancient', 3) as unknown as Record<string, unknown>;
    (legacyFixed.pet as Record<string, unknown>).progression_type = 'fixed_legendary';
    const fixedRes = validatePetBlueprintV34(legacyFixed);
    expect(fixedRes.valid).toBe(false);
    expect(fixedRes.errors.some((e) => e.includes('SOP v3.4 Law 3'))).toBe(true);

    // Reject null evolution on Form 1 / Form 2 and non-null evolution on Form 3
    const brokenForm1 = makeV34Blueprint('S', 1);
    brokenForm1.pet.evolution = null;
    expect(validatePetBlueprintV34(brokenForm1).valid).toBe(false);

    const brokenForm3 = makeV34Blueprint('S', 3);
    brokenForm3.pet.evolution = { next_pet_id: 'nope' };
    expect(validatePetBlueprintV34(brokenForm3).valid).toBe(false);

    // Reject ultimate skill card on Sub-S rank A and empty skill_cards on S+ rank S
    const subSUlt = makeV34Blueprint('A', 3);
    subSUlt.skill_cards = [{ id: 'illegal_ult', type: 'ultimate' }];
    const subSRes = validatePetBlueprintV34(subSUlt);
    expect(subSRes.valid).toBe(false);
    expect(subSRes.errors.some((e) => e.includes('Ultimate Gate'))).toBe(true);

    const sPlusNoCard = makeV34Blueprint('S', 1);
    sPlusNoCard.skill_cards = [];
    const sPlusRes = validatePetBlueprintV34(sPlusNoCard);
    expect(sPlusRes.valid).toBe(false);
    expect(sPlusRes.errors.some((e) => e.includes('Ultimate Gate'))).toBe(true);
  });
});
