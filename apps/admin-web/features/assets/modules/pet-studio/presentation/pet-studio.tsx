'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  EVOLVABLE_TIERS,
  FIXED_LEGENDARY_TIERS,
  isFixedLegendaryTier,
  MOTION_RIGS,
  PET_ELEMENTS,
  validatePetBlueprintV33,
  type CulturalMotif,
  type EngineCapabilities,
  type MotionRig,
  type PetBlueprintV33,
} from '@aetheria/asset-manifest-core';
import {
  ANCHOR_FORM_SPECS,
  compilePetPrompts,
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  DESIGN_MATERIALS,
  ELEMENT_SPECS,
  ENTITY_ARCHETYPE_SPECS,
  EXPRESSION_SPECS,
  EXPRESSION_STYLES,
  generateRandomMutation,
  getAnchorFormsForSilhouette,
  MATERIAL_SPECS,
  MOTION_RIG_SPECS,
  normalizePetDesignAxes,
  POSE_ARCHETYPES,
  POSE_ARCHETYPE_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  SILHOUETTE_ANCHORS,
  VIBE_SPECS,
  VIBE_TONES,
  type AnchorForm,
  type BodyPlan,
  type CompiledPromptBundle,
  type DesignMaterial,
  type ExpressionStyle,
  type PetDesignAxes,
  type PoseArchetype,
  type SilhouetteAnchor,
  type VibeTone,
} from '@aetheria/pet-prompt-compiler';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import type {
  LocalAssetSummary,
  LocalOverviewResult,
  RawUploadEntry,
} from '../../../../../server/local-studio';

type StudioTab = 'concept' | 'intake' | 'blueprint' | 'publish';
type SandboxState =
  | 'idle'
  | 'attack'
  | 'absorb'
  | 'cutin'
  | 'hit'
  | 'faint'
  | 'victory';

const PROMPT_FILES: ReadonlyArray<{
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

const STUDIO_STEPS: ReadonlyArray<{
  id: StudioTab;
  num: number;
  title: string;
  sub: string;
}> = [
  { id: 'concept', num: 1, title: 'Ý tưởng & Prompt', sub: 'Trục SOP v3.3 + Live Prompt' },
  { id: 'intake', num: 2, title: 'Ảnh & Âm thanh Raw', sub: 'Upload R2 + Arena 128/200px' },
  { id: 'blueprint', num: 3, title: 'Blueprint v3.3', sub: 'Rig Registry + Chỉ số' },
  { id: 'publish', num: 4, title: 'Build & Publish', sub: 'Sim 20 trận + Sandbox + R2' },
];

const SANDBOX_BUTTONS: ReadonlyArray<{ id: SandboxState; label: string }> = [
  { id: 'idle', label: '1. Chờ lượt (Idle)' },
  { id: 'attack', label: '2. Đánh thường' },
  { id: 'absorb', label: '3. Hút ngọc' },
  { id: 'cutin', label: '4. Bật Thẻ Bài' },
  { id: 'hit', label: '5. Trúng đòn' },
  { id: 'faint', label: '6. Ngã gục' },
  { id: 'victory', label: '7. Chiến thắng' },
];

const AUDIO_SLOTS = ['attack_normal', 'hit_voice', 'faint', 'victory', 'skill_sfx'] as const;
const IMAGE_SLOTS = ['core_body_raw', 'back_aura_raw', 'card_art_raw', 'concept_raw'] as const;

interface QuickFantasyPreset {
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

const FANTASY_PRESETS: readonly QuickFantasyPreset[] = [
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
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export default function PetStudio({
  mode,
  initialPetKey,
}: {
  mode: AdminAssetMode;
  initialPetKey?: string;
}) {
  const { session, setNotice } = useAdminSession();
  const [activeTab, setActiveTab] = useState<StudioTab>('concept');
  const [busy, setBusy] = useState<boolean>(false);

  const [overview, setOverview] = useState<LocalOverviewResult | null>(null);
  const [registries, setRegistries] = useState<EngineCapabilities | null>(null);
  const [selectedPetKey, setSelectedPetKey] = useState<string>(initialPetKey ?? '');

  // Tab 1: SOP v3.3 Open Combinatorial Axes
  const [axes, setAxes] = useState<PetDesignAxes>(FANTASY_PRESETS[3].axes);
  const [petId, setPetId] = useState<string>(initialPetKey ?? 'wood_jade_mantis_s');
  const [petName, setPetName] = useState<string>('Bọ Ngựa Ngọc Bích');
  const [attackStyle, setAttackStyle] = useState<'melee' | 'ranged'>('melee');
  const [skillName, setSkillName] = useState<string>('Ngọc Liềm Đoạt Mệnh');
  const [skillDescription, setSkillDescription] = useState<string>(
    'Chuyển 3 ngọc Thổ sang Kiếm và chém xuyên giáp theo số ngọc Kiếm.',
  );
  const [apiCompiled, setApiCompiled] = useState<CompiledPromptBundle | null>(null);
  const [activePromptTab, setActivePromptTab] =
    useState<keyof CompiledPromptBundle['prompts']>('01_concept.txt');
  const [copiedPromptKey, setCopiedPromptKey] = useState<string>('');
  const [showNegatives, setShowNegatives] = useState<boolean>(false);
  const [showDeconstructor, setShowDeconstructor] = useState<boolean>(false);
  const [seedAutoSynced, setSeedAutoSynced] = useState<boolean>(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  // Tab 1: Reference Deconstructor
  const [refImageDataUrl, setRefImageDataUrl] = useState<string>('');
  const [refMimeType, setRefMimeType] = useState<string>('image/png');
  const [refFileName, setRefFileName] = useState<string>('');
  const [refHint, setRefHint] = useState<string>('');
  const [refDragActive, setRefDragActive] = useState<boolean>(false);
  const [refAnalysisMessage, setRefAnalysisMessage] = useState<string>('');
  const [refErrorMessage, setRefErrorMessage] = useState<string>('');

  // Tab 2: Raw Intake Previews
  const [pendingRaw, setPendingRaw] = useState<
    Record<string, RawUploadEntry & { dataUrl: string }>
  >({});
  const [audioMetrics, setAudioMetrics] = useState<Record<string, { durationSec: number }>>({});
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBuffersRef = useRef<Record<string, AudioBuffer>>({});

  // Tab 3: Blueprint JSON Editor
  const [blueprint, setBlueprint] = useState<PetBlueprintV33 | null>(null);

  // Tab 4: Build SSE, 7-Button Sandbox & Publish
  const [buildLogs, setBuildLogs] = useState<string[]>([]);
  const [allowMissingRaw, setAllowMissingRaw] = useState<boolean>(true);
  const [simMatches, setSimMatches] = useState<number>(20);
  const [sandboxState, setSandboxState] = useState<SandboxState>('idle');
  const [qcChecked, setQcChecked] = useState<boolean>(false);
  const [semverInput, setSemverInput] = useState<string>('1.0.0');
  const [dryRunPublish, setDryRunPublish] = useState<boolean>(false);

  // 0ms Instant Live Compilation whenever any axis or text changes
  const liveCompiled = useMemo<CompiledPromptBundle | null>(() => {
    try {
      return compilePetPrompts(axes, {
        petId: petId.trim() || undefined,
        petName: petName.trim() || undefined,
        attackStyle,
        skillName: skillName.trim() || undefined,
        skillDescription: skillDescription.trim() || undefined,
        nowIso: '2026-12-09T00:00:00.000Z',
      });
    } catch {
      return null;
    }
  }, [axes, petId, petName, attackStyle, skillName, skillDescription]);

  const displayedCompiled = apiCompiled ?? liveCompiled;

  const setStatusMessage = setNotice;

  const loadWorkspace = useCallback(async () => {
    if (mode !== 'local' || !session) return;
    setBusy(true);
    try {
      const [ovRes, regRes] = await Promise.all([
        fetch('/api/admin/assets/local-overview', { cache: 'no-store', credentials: 'same-origin' }),
        fetch('/api/admin/assets/registries', { cache: 'no-store', credentials: 'same-origin' }),
      ]);
      const ovJson = (await ovRes.json()) as LocalOverviewResult & { message?: string };
      if (!ovRes.ok) throw new Error(ovJson.message ?? 'Không tải được dữ liệu workspace');
      setOverview(ovJson);
      if (regRes.ok) {
        setRegistries((await regRes.json()) as EngineCapabilities);
      }

      const pets = ovJson.assets.filter((a) => a.asset_type === 'pet');
      const target =
        pets.find((p) => p.asset_key === (initialPetKey || selectedPetKey)) ?? pets[0] ?? null;
      if (target?.blueprint) {
        setSelectedPetKey(target.asset_key);
        setPetId(target.asset_key);
        setPetName(target.blueprint.pet.name);
        setAxes(
          normalizePetDesignAxes({
            element: target.blueprint.pet.design_axes.element,
            tier: target.blueprint.pet.design_axes.tier,
            material: target.blueprint.pet.design_axes.material as DesignMaterial,
            entity_archetype: target.blueprint.pet.design_axes.entity_archetype,
            motion_rig:
              target.blueprint.pet.design_axes.motion_rig ?? target.blueprint.choreography.motion_rig,
            cultural_motif: target.blueprint.pet.design_axes.cultural_motif,
            composition_geometry: target.blueprint.pet.design_axes.composition_geometry,
            body_plan: target.blueprint.pet.design_axes.body_plan as BodyPlan | undefined,
            silhouette_anchor: target.blueprint.pet.design_axes.silhouette_anchor as SilhouetteAnchor,
            vibe: target.blueprint.pet.design_axes.vibe as VibeTone,
            seed: target.blueprint.pet.design_axes.seed,
          }),
        );
        setAttackStyle(target.blueprint.pet.attack_style);
        setBlueprint(target.blueprint);
      }
      setStatusMessage(`Sẵn sàng — Đã nạp ${pets.length} hồ sơ Pet từ assets/intake/pet/.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Không thể tải Pet Studio');
    } finally {
      setBusy(false);
    }
  }, [mode, session, initialPetKey, selectedPetKey, setStatusMessage]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const localPets = useMemo(
    () => (overview?.assets ?? []).filter((a) => a.asset_type === 'pet'),
    [overview],
  );

  const selectedPetSummary: LocalAssetSummary | null = useMemo(
    () => localPets.find((p) => p.asset_key === selectedPetKey) ?? null,
    [localPets, selectedPetKey],
  );

  function buildAutoSyncedSeed(nextAxes: PetDesignAxes): string {
    const archetypeLabel = ENTITY_ARCHETYPE_SPECS[nextAxes.entity_archetype].label;
    const motifLabels = nextAxes.cultural_motif
      .map((m) => CULTURAL_MOTIF_SPECS[m].label)
      .join(' × ');
    const anchorLabel = nextAxes.anchor_form
      ? ANCHOR_FORM_SPECS[nextAxes.anchor_form].label
      : SILHOUETTE_ANCHOR_SPECS[nextAxes.silhouette_anchor].label;
    const compositionLabel = COMPOSITION_GEOMETRY_SPECS[nextAxes.composition_geometry].label;
    const poseText = nextAxes.pose_archetype
      ? `, dáng ${POSE_ARCHETYPE_SPECS[nextAxes.pose_archetype].label}`
      : '';
    const expressionText = nextAxes.expression
      ? `, biểu cảm ${EXPRESSION_SPECS[nextAxes.expression].label}`
      : '';
    const elementLabel = ELEMENT_SPECS[nextAxes.element].label;
    const materialLabel = MATERIAL_SPECS[nextAxes.material].label;
    return `Thực thể hệ ${elementLabel} thuộc nhóm ${archetypeLabel} (${materialLabel})${poseText}${expressionText}, phối phong cách ${motifLabels}, bố cục ${compositionLabel} và hình thái ${anchorLabel}.`;
  }

  function updateAxes(patch: Partial<PetDesignAxes>): void {
    setApiCompiled(null);
    setAxes((prev) => {
      const merged = { ...prev, ...patch };
      if (patch.silhouette_anchor !== undefined && patch.anchor_form === undefined) {
        const validForms = getAnchorFormsForSilhouette(patch.silhouette_anchor);
        if (merged.anchor_form && !validForms.includes(merged.anchor_form)) {
          merged.anchor_form = undefined;
        }
      }
      if (patch.seed === undefined && seedAutoSynced) {
        return { ...merged, seed: buildAutoSyncedSeed(merged) };
      }
      if (patch.seed === undefined && patch.silhouette_anchor !== undefined && activePresetId) {
        const preset = FANTASY_PRESETS.find((p) => p.id === activePresetId);
        if (preset) {
          const syncedSeed =
            patch.silhouette_anchor === 'winged_majesty'
              ? preset.axes.seed
              : (preset.seedWithoutWings ?? preset.axes.seed);
          return { ...merged, seed: syncedSeed };
        }
      }
      return merged;
    });
  }

  function selectExistingPet(key: string): void {
    setSelectedPetKey(key);
    setApiCompiled(null);
    setSeedAutoSynced(false);
    setActivePresetId(null);
    const match = localPets.find((p) => p.asset_key === key);
    if (match?.blueprint) {
      setPetId(match.asset_key);
      setPetName(match.blueprint.pet.name);
      setAxes(
        normalizePetDesignAxes({
          element: match.blueprint.pet.design_axes.element,
          tier: match.blueprint.pet.design_axes.tier,
          material: match.blueprint.pet.design_axes.material as DesignMaterial,
          entity_archetype: match.blueprint.pet.design_axes.entity_archetype,
          motion_rig:
            match.blueprint.pet.design_axes.motion_rig ?? match.blueprint.choreography.motion_rig,
          cultural_motif: match.blueprint.pet.design_axes.cultural_motif,
          composition_geometry: match.blueprint.pet.design_axes.composition_geometry,
          body_plan: match.blueprint.pet.design_axes.body_plan as BodyPlan | undefined,
          silhouette_anchor: match.blueprint.pet.design_axes.silhouette_anchor as SilhouetteAnchor,
          vibe: match.blueprint.pet.design_axes.vibe as VibeTone,
          seed: match.blueprint.pet.design_axes.seed,
        }),
      );
      setAttackStyle(match.blueprint.pet.attack_style);
      setBlueprint(match.blueprint);
      setPendingRaw({});
      setStatusMessage(`Đã chuyển sang Pet ${match.blueprint.pet.name} (${match.asset_key}).`);
    }
  }

  function applyPreset(preset: QuickFantasyPreset): void {
    const quotaRatio = overview?.wing_quota?.ratioPercent ?? 0;
    const wingBlocked = preset.axes.silhouette_anchor === 'winged_majesty' && quotaRatio >= 25;
    const safeAnchor: SilhouetteAnchor = wingBlocked
      ? 'flowing_ribbons_tails'
      : preset.axes.silhouette_anchor;
    const safeAnchorForm: AnchorForm | undefined = wingBlocked
      ? 'ribbons_s_curve'
      : preset.axes.anchor_form;
    const nextSeed =
      wingBlocked && preset.seedWithoutWings ? preset.seedWithoutWings : preset.axes.seed;
    setApiCompiled(null);
    setSeedAutoSynced(false);
    setActivePresetId(preset.id);
    setAxes({
      ...preset.axes,
      silhouette_anchor: safeAnchor,
      anchor_form: safeAnchorForm,
      seed: nextSeed,
    });
    setPetId(preset.petId);
    setPetName(preset.petName);
    setAttackStyle(preset.attackStyle);
    setSkillName(preset.skillName);
    setSkillDescription(preset.skillDescription);
    setStatusMessage(
      `Đã nạp mẫu "${preset.label}"${
        wingBlocked
          ? ' (tự chuyển sang dải lụa/hoa văn flowing_ribbons_tails + cập nhật seed sạch NO WINGS do Wing Quota >= 25%)'
          : ''
      }. Prompt đã tự động cập nhật ở cột phải!`,
    );
  }

  function toggleCulturalMotif(motif: CulturalMotif): void {
    const selected = axes.cultural_motif.includes(motif);
    if (selected) {
      if (axes.cultural_motif.length <= 1) {
        setStatusMessage('Bắt buộc giữ ít nhất 1 Cultural Motif.');
        return;
      }
      updateAxes({
        cultural_motif: axes.cultural_motif.filter((m) => m !== motif),
      });
      return;
    }
    if (axes.cultural_motif.length >= 2) {
      updateAxes({
        cultural_motif: [axes.cultural_motif[1], motif],
      });
      setStatusMessage('Đã xoay sang cặp 2 Cultural Motif mới nhất.');
      return;
    }
    updateAxes({
      cultural_motif: [...axes.cultural_motif, motif],
    });
  }

  function handleRandomMutation(): void {
    const mutation = generateRandomMutation(overview?.wing_quota?.ratioPercent ?? 0);
    setApiCompiled(null);
    setSeedAutoSynced(true);
    setActivePresetId(null);
    setAxes(mutation.axes);
    setPetId(mutation.suggestedPetId);
    setPetName(mutation.suggestedPetName);
    setAttackStyle(mutation.attackStyle);
    setSkillName(mutation.skillName);
    setSkillDescription(mutation.skillDescription);
    setStatusMessage(`Đột biến ngẫu nhiên: ${mutation.mutationRationale}`);
  }

  async function handleSelectReferenceFile(file: File | null): Promise<void> {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setRefErrorMessage('Vui lòng chọn file ảnh PNG, JPEG hoặc WebP.');
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setRefImageDataUrl(dataUrl);
    setRefMimeType(file.type || 'image/png');
    setRefFileName(file.name);
    setRefErrorMessage('');
    setRefAnalysisMessage('');
  }

  async function handleDeconstructReference(): Promise<void> {
    if (!refImageDataUrl) {
      setRefErrorMessage('Kéo-thả hoặc chọn 1 ảnh tham khảo trước khi bóc tách DNA.');
      return;
    }
    setBusy(true);
    setRefErrorMessage('');
    setRefAnalysisMessage('');
    try {
      const res = await fetch('/api/admin/pet-studio/deconstruct-reference', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({
          imageBase64: refImageDataUrl,
          mimeType: refMimeType,
          hint: refHint.trim() || undefined,
          currentWingRatio: overview?.wing_quota?.ratioPercent ?? 0,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        provider?: string;
        model?: string;
        axes?: PetDesignAxes;
        attackStyle?: 'melee' | 'ranged';
        suggestedPetId?: string;
        suggestedPetName?: string;
        analysisNotes?: string;
        ipSafetyNotice?: string;
      };
      if (!res.ok || !data.ok || !data.axes) {
        const msg = data.message ?? `Reference Deconstructor báo lỗi (${res.status})`;
        setRefErrorMessage(msg);
        setStatusMessage(msg);
        return;
      }
      setApiCompiled(null);
      setSeedAutoSynced(false);
      setActivePresetId(null);
      setAxes(data.axes);
      if (data.suggestedPetId) setPetId(data.suggestedPetId);
      if (data.suggestedPetName) setPetName(data.suggestedPetName);
      if (data.attackStyle) setAttackStyle(data.attackStyle);
      const summary = `${data.ipSafetyNotice ?? ''} [${data.provider}/${data.model}] ${data.analysisNotes ?? ''}`.trim();
      setRefAnalysisMessage(summary);
      setStatusMessage(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reference Deconstructor thất bại';
      setRefErrorMessage(msg);
      setStatusMessage(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompileViaApi(): Promise<CompiledPromptBundle | null> {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/pet-studio/compile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({
          axes,
          options: {
            petId: petId.trim() || undefined,
            petName: petName.trim() || undefined,
            attackStyle,
            skillName: skillName.trim() || undefined,
            skillDescription: skillDescription.trim() || undefined,
          },
        }),
      });
      const data = (await res.json()) as CompiledPromptBundle & { message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Biên dịch prompt qua API thất bại');
      setApiCompiled(data);
      setPetId(data.petId);
      setBlueprint(data.blueprintDraft);
      setStatusMessage(
        `Đã xác thực API thành công cho ${data.petId} (${data.progressionType}, NO WINGS=${!data.hasWings}).`,
      );
      return data;
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Compile failed');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleInitIntake(): Promise<void> {
    const bundle = displayedCompiled ?? (await handleCompileViaApi());
    if (!bundle) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(bundle.petId)}/intake`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({
          blueprint:
            blueprint && blueprint.pet.id === bundle.petId ? blueprint : bundle.blueprintDraft,
          prompts: bundle.prompts,
        }),
      });
      const data = (await res.json()) as { saved_files?: string[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Khởi tạo Intake thất bại');
      setSelectedPetKey(bundle.petId);
      setBlueprint(bundle.blueprintDraft);
      setStatusMessage(
        `Đã lưu hồ sơ Intake vào assets/intake/pet/${bundle.petId}/ (${data.saved_files?.length ?? 0} files). Chuyển sang Bước 2 để nạp ảnh & âm thanh!`,
      );
      await loadWorkspace();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Init intake failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyActivePrompt(): Promise<void> {
    const text = displayedCompiled?.prompts[activePromptTab];
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPromptKey(activePromptTab);
      setTimeout(() => setCopiedPromptKey(''), 1800);
    } catch {
      setStatusMessage('Trình duyệt chặn clipboard; hãy bôi đen và copy trực tiếp trong khung.');
    }
  }

  async function handleSelectRawFile(slot: string, file: File | null): Promise<void> {
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const comma = dataUrl.indexOf(',');
    const contentBase64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;

    setPendingRaw((prev) => ({
      ...prev,
      [slot]: {
        slot,
        fileName: file.name,
        contentBase64,
        contentType: file.type || 'application/octet-stream',
        dataUrl,
      },
    }));

    if (file.type.startsWith('audio/') || /\.(wav|ogg|mp3)$/i.test(file.name)) {
      try {
        const ctx = audioCtxRef.current ?? new AudioContext();
        audioCtxRef.current = ctx;
        const arrayBuf = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        audioBuffersRef.current[slot] = decoded;
        setAudioMetrics((prev) => ({
          ...prev,
          [slot]: { durationSec: Number(decoded.duration.toFixed(2)) },
        }));
      } catch {
        setAudioMetrics((prev) => ({ ...prev, [slot]: { durationSec: 0 } }));
      }
    }
  }

  function playWebAudioSlot(slot: string): void {
    const buffer = audioBuffersRef.current[slot];
    const ctx = audioCtxRef.current;
    if (!buffer || !ctx) {
      setStatusMessage(`Hãy chọn file âm thanh cho "${slot}" trước khi nghe thử qua Web Audio API.`);
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
  }

  async function handleSaveIntakeFiles(includeRaw: boolean): Promise<void> {
    const targetBlueprint = blueprint ?? displayedCompiled?.blueprintDraft;
    if (!targetBlueprint) {
      setStatusMessage('Hãy chọn hoặc biên dịch 1 Pet ở Bước 1 trước.');
      return;
    }
    const targetId = targetBlueprint.pet.id;
    setBusy(true);
    try {
      const rawFiles = includeRaw
        ? Object.values(pendingRaw).map(({ slot, fileName, contentBase64, contentType }) => ({
            slot,
            fileName,
            contentBase64,
            contentType,
          }))
        : [];
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(targetId)}/intake`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({ blueprint: targetBlueprint, rawFiles }),
      });
      const data = (await res.json()) as {
        saved_files?: string[];
        uploaded_r2_keys?: string[];
        message?: string;
      };
      if (!res.ok) throw new Error(data.message ?? 'Lưu file thất bại');
      setPendingRaw({});
      setStatusMessage(
        `Đã lưu ${targetId} (${data.saved_files?.length ?? 0} file local, R2 uploads=${data.uploaded_r2_keys?.length ?? 0})`,
      );
      await loadWorkspace();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRunLocalBuild(): Promise<void> {
    const key = blueprint?.pet.id || selectedPetKey;
    if (!key) return;
    setBusy(true);
    setBuildLogs([`Bắt đầu Build Bước 0–7 cho pet:${key}...`]);
    try {
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(key)}/build`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({ allowMissingRaw, simMatches }),
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message ?? `Build failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const chunk of events) {
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(5).trim()) as {
            line?: string;
            message?: string;
          };
          if (payload.line) setBuildLogs((prev) => [...prev, payload.line as string]);
          else if (payload.message) setBuildLogs((prev) => [...prev, `ERROR: ${payload.message}`]);
        }
      }
      await loadWorkspace();
    } catch (err) {
      setBuildLogs((prev) => [
        ...prev,
        `FAILED: ${err instanceof Error ? err.message : String(err)}`,
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishPetBundle(): Promise<void> {
    const key = blueprint?.pet.id || selectedPetKey;
    if (!key) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(key)}/publish`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        body: JSON.stringify({ semver: semverInput, dryRun: dryRunPublish }),
      });
      const data = (await res.json()) as { version?: string; r2Prefix?: string; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Publish failed');
      setStatusMessage(
        `Đã Publish Pet Bundle ${data.version ?? semverInput} -> ${data.r2Prefix ?? 'local'}${dryRunPublish ? ' (dry-run)' : ''}`,
      );
      await loadWorkspace();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  const blueprintCheck = useMemo(
    () => (blueprint ? validatePetBlueprintV33(blueprint) : null),
    [blueprint],
  );

  const qaValidated = Boolean(selectedPetSummary?.qa_report?.validated);
  const qaSimMatches = Number(selectedPetSummary?.qa_report?.sim_matches ?? 0);
  const qaSimCrashes = Number(selectedPetSummary?.qa_report?.sim_crashes ?? 1);
  const canPublish =
    qaValidated &&
    qaSimMatches >= 20 &&
    qaSimCrashes === 0 &&
    qcChecked &&
    Boolean(blueprintCheck?.valid);

  const corePreviewUrl = pendingRaw.core_body_raw?.dataUrl ?? '';
  const auraPreviewUrl = pendingRaw.back_aura_raw?.dataUrl ?? '';
  const wingQuota = overview?.wing_quota;
  const activePromptText = displayedCompiled?.prompts[activePromptTab] ?? null;

  return (
    <section className="studio-light-surface" data-element={axes.element}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SOP v3.3 · Open Combinatorial Fantasy</p>
          <h1 tabIndex={-1}>Xưởng Chế Tác Pet</h1>
          <p className="muted">
            Chọn trực tiếp các trục thiết kế, tư thế, biểu cảm và hình thái điểm neo — biên dịch 6 file prompt tức thì.
          </p>
        </div>
      </div>

      {mode === 'production' ? (
        <section className="aetheria-card">
          <h1>Pet Production Studio Đã Khóa Ở Chế Độ Production</h1>
          <p className="muted">
            Theo SOP Law 13, môi trường Production không biên dịch prompt hay ghi file cục bộ. Hãy mở{' '}
            <Link href="/admin/assets">Universal Asset Manager (Control Tower)</Link> để duyệt
            Compatibility Gate, chạy Batch Release nguyên tử hoặc Rollback phiên bản.
          </p>
        </section>
      ) : (
        <>
          <section className="aetheria-card studio-toolbar">
            <label className="sop-inline-label">
              <span>Hồ sơ Pet đang làm việc:</span>
              <select
                className="aetheria-field"
                value={selectedPetKey}
                onChange={(e) => selectExistingPet(e.target.value)}
              >
                <option value="">-- Tự thiết kế Pet mới từ Tab 1 --</option>
                {localPets.map((p) => (
                  <option key={p.asset_key} value={p.asset_key}>
                    {p.display_name} ({p.asset_key})
                  </option>
                ))}
              </select>
            </label>

            {wingQuota ? (
              <div className="studio-wing-box">
                <div className="studio-wing-head">
                  <span>
                    <strong>Giới hạn Cánh Catalog (SOP Law 4):</strong> {wingQuota.wingedCount}/
                    {wingQuota.totalCount} ({wingQuota.ratioPercent}% / {wingQuota.limitPercent}% max)
                  </span>
                  <span className={`sample-status ${wingQuota.exceedsLimit ? 'stale' : 'fresh'}`}>
                    {wingQuota.exceedsLimit ? 'VƯỢT NGƯỠNG 25%' : 'AN TOÀN'}
                  </span>
                </div>
                <progress
                  className={`studio-progress ${wingQuota.exceedsLimit ? 'over' : ''}`}
                  value={wingQuota.ratioPercent}
                  max={100}
                />
              </div>
            ) : null}
          </section>

          <div className="studio-stepper" role="tablist" aria-label="4 Bước Sản Xuất Pet">
            {STUDIO_STEPS.map((step) => (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={activeTab === step.id}
                className={`studio-step-btn ${activeTab === step.id ? 'active' : ''}`}
                onClick={() => setActiveTab(step.id)}
              >
                <span className="studio-step-num">{step.num}</span>
                <span>
                  <span className="studio-step-title">{step.title}</span>
                  <span className="studio-step-sub">{step.sub}</span>
                </span>
              </button>
            ))}
          </div>

          {activeTab === 'concept' ? (
            <div className="studio-workbench">
              {/* LEFT COLUMN: VISUAL FANTASY BUILDER */}
              <div className="studio-builder-col">
                <section className="studio-section">
                  <div className="studio-section-header">
                    <h3>Khởi Tạo Nhanh &amp; Công Cụ Sáng Tạo</h3>
                    <span className="studio-section-badge">Quick Start</span>
                  </div>
                  <div className="preset-strip">
                    {FANTASY_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="preset-chip"
                        onClick={() => applyPreset(preset)}
                      >
                        ✦ {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy}
                      onClick={handleRandomMutation}
                    >
                      🎲 Đột Biến Ngẫu Nhiên
                    </button>
                    <button
                      type="button"
                      className="aetheria-button secondary"
                      onClick={() => setShowDeconstructor((v) => !v)}
                    >
                      {showDeconstructor
                        ? 'Ẩn Bóc Tách Ảnh Mẫu'
                        : '🔍 Bóc Tách DNA Từ Ảnh Mẫu (AI)'}
                    </button>
                  </div>

                  {showDeconstructor ? (
                    <div className="sop-deconstructor-card">
                      <div className="card-heading">
                        <h3>Reference Deconstructor (Local Only · Anti-IP Copy)</h3>
                        <span className="sample-status fresh">Chống sao chép IP gốc</span>
                      </div>
                      <p className="small muted">
                        Kéo-thả ảnh tham khảo để Vision LLM bóc tách cấu trúc thiết kế trừu tượng
                        (tỷ lệ, bố cục, chất liệu, motif) và viết lại thành <code>seed</code> nguyên bản.
                      </p>
                      <div
                        className={`sop-dropzone ${refDragActive ? 'active' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setRefDragActive(true);
                        }}
                        onDragLeave={() => setRefDragActive(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setRefDragActive(false);
                          void handleSelectReferenceFile(e.dataTransfer.files?.[0] ?? null);
                        }}
                      >
                        {refImageDataUrl ? (
                          <img
                            src={refImageDataUrl}
                            alt="Reference preview"
                            className="sop-ref-preview"
                          />
                        ) : (
                          <span className="small muted">
                            Kéo-thả ảnh tham khảo (PNG / JPEG / WebP) vào khung này
                          </span>
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="aetheria-field"
                          onChange={(e) =>
                            void handleSelectReferenceFile(e.target.files?.[0] ?? null)
                          }
                        />
                        {refFileName ? <span className="small muted">Đã nạp: {refFileName}</span> : null}
                      </div>
                      <div className="sop-action-row">
                        <input
                          className="aetheria-field"
                          placeholder="Gợi ý thêm (vd: đầm dạ hội, không cánh, thiên hướng thần bí...)"
                          value={refHint}
                          onChange={(e) => setRefHint(e.target.value)}
                        />
                        <button
                          type="button"
                          className="aetheria-button"
                          disabled={busy || !refImageDataUrl}
                          onClick={() => void handleDeconstructReference()}
                        >
                          Bóc Tách &amp; Điền Tự Động
                        </button>
                      </div>
                      {refErrorMessage ? (
                        <p className="small sop-blocked-text">{refErrorMessage}</p>
                      ) : null}
                      {refAnalysisMessage ? <p className="small">{refAnalysisMessage}</p> : null}
                    </div>
                  ) : null}
                </section>

                {/* SECTION 1: IDENTITY, ELEMENT & TIER */}
                <section className="studio-section">
                  <div className="studio-section-header">
                    <h3>1. Danh Tính, Hệ Ngũ Hành &amp; Phân Bậc</h3>
                    <span className="studio-section-badge">
                      {isFixedLegendaryTier(axes.tier) ? 'S+ Fixed Legendary' : 'Evolvable 1→3'}
                    </span>
                  </div>

                  <div className="chip-group-label">
                    <span>Hệ Ngũ Hành (Element)</span>
                    <span className="small muted">{ELEMENT_SPECS[axes.element].label}</span>
                  </div>
                  <div className="element-orb-grid" role="group" aria-label="Chọn Hệ Ngũ Hành">
                    {PET_ELEMENTS.map((el) => (
                      <button
                        key={el}
                        type="button"
                        aria-pressed={axes.element === el}
                        className={`element-orb ${axes.element === el ? 'selected' : ''}`}
                        onClick={() => updateAxes({ element: el })}
                      >
                        <span className="orb-dot" data-el={el} aria-hidden="true" />
                        <span>{ELEMENT_SPECS[el].label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Nhóm Tiến Hóa Căn Bản (Common 1 → 3)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Bậc Căn Bản">
                    {EVOLVABLE_TIERS.map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={axes.tier === tier}
                        className={`choice-chip ${axes.tier === tier ? 'selected' : ''}`}
                        onClick={() => updateAxes({ tier })}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Nhóm Bậc S+ Cố Định Ngoại Hình (SOP Law 3 · Khóa evolution = null)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Bậc S+ Cố Định">
                    {FIXED_LEGENDARY_TIERS.map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={axes.tier === tier}
                        className={`choice-chip ${axes.tier === tier ? 'selected' : ''}`}
                        onClick={() => updateAxes({ tier })}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>

                  <div className="sop-form-grid">
                    <label>
                      Tên Pet Hiển Thị
                      <input
                        className="aetheria-field"
                        value={petName}
                        onChange={(e) => {
                          setApiCompiled(null);
                          setPetName(e.target.value);
                        }}
                      />
                    </label>
                    <label>
                      Pet ID (slug định danh)
                      <input
                        className="aetheria-field"
                        value={petId}
                        onChange={(e) => {
                          setApiCompiled(null);
                          setPetId(e.target.value);
                        }}
                      />
                    </label>
                  </div>
                </section>

                {/* SECTION 2: ENTITY ARCHETYPE, MOTION RIG, MATERIAL */}
                <section className="studio-section">
                  <div className="studio-section-header">
                    <h3>2. Hình Thể Fantasy, Khung Chuyển Động &amp; Chất Liệu</h3>
                    <span className="studio-section-badge">SOP v3.3 Decoupled</span>
                  </div>

                  <div className="chip-group-label">
                    <span>Đại Nhóm Hình Thể (Entity Archetype · 5 Nhóm)</span>
                  </div>
                  <div className="archetype-grid" role="group" aria-label="Entity Archetype">
                    {ENTITY_ARCHETYPES.map((arch) => (
                      <button
                        key={arch}
                        type="button"
                        aria-pressed={axes.entity_archetype === arch}
                        className={`archetype-card ${axes.entity_archetype === arch ? 'selected' : ''}`}
                        onClick={() => updateAxes({ entity_archetype: arch })}
                      >
                        <span className="archetype-title">{ENTITY_ARCHETYPE_SPECS[arch].label}</span>
                        <span className="archetype-sub">{arch}</span>
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Khung Vật Lý (Motion Rig · Khóa cứng 6 Rig trong Registry)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Motion Rig">
                    {MOTION_RIGS.map((rig) => (
                      <button
                        key={rig}
                        type="button"
                        aria-pressed={axes.motion_rig === rig}
                        className={`choice-chip ${axes.motion_rig === rig ? 'selected' : ''}`}
                        onClick={() => updateAxes({ motion_rig: rig })}
                      >
                        {MOTION_RIG_SPECS[rig].label}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Chất Liệu Chủ Đạo (Material · Ảnh hưởng cả Hình &amp; Âm Thanh SFX)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Material">
                    {DESIGN_MATERIALS.map((mat) => (
                      <button
                        key={mat}
                        type="button"
                        aria-pressed={axes.material === mat}
                        className={`choice-chip ${axes.material === mat ? 'selected' : ''}`}
                        onClick={() => updateAxes({ material: mat })}
                      >
                        {MATERIAL_SPECS[mat].label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* SECTION 3: CULTURAL MOTIF, COMPOSITION, SILHOUETTE ANCHOR, VIBE */}
                <section className="studio-section">
                  <div className="studio-section-header">
                    <h3>3. Phong Cách Văn Hóa, Bố Cục, Điểm Neo &amp; Khí Chất</h3>
                    <span className="studio-section-badge">
                      {axes.cultural_motif.length}/2 Motif
                    </span>
                  </div>

                  <div className="chip-group-label">
                    <span>Phong Cách Văn Hóa (Cultural Motif · Chọn 1 hoặc phối 2)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Cultural Motif Tags">
                    {CULTURAL_MOTIFS.map((motif) => {
                      const selected = axes.cultural_motif.includes(motif);
                      return (
                        <button
                          key={motif}
                          type="button"
                          aria-pressed={selected}
                          className={`choice-chip ${selected ? 'selected' : ''}`}
                          onClick={() => toggleCulturalMotif(motif)}
                        >
                          {selected ? '✦ ' : ''}
                          {CULTURAL_MOTIF_SPECS[motif].label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="chip-group-label">
                    <span>Bố Cục &amp; Góc Máy (Composition Geometry)</span>
                    {axes.composition_geometry === 'sacred_symmetry' ? (
                      <span className="sample-status fresh">Gỡ ép facing RIGHT (Mandala)</span>
                    ) : null}
                  </div>
                  <div className="archetype-grid" role="group" aria-label="Composition Geometry">
                    {COMPOSITION_GEOMETRIES.map((geom) => (
                      <button
                        key={geom}
                        type="button"
                        aria-pressed={axes.composition_geometry === geom}
                        className={`archetype-card ${axes.composition_geometry === geom ? 'selected' : ''}`}
                        onClick={() => updateAxes({ composition_geometry: geom })}
                      >
                        <span className="archetype-title">
                          {COMPOSITION_GEOMETRY_SPECS[geom].label}
                        </span>
                        <span className="archetype-sub">{geom}</span>
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Điểm Neo Bóng Dáng (Silhouette Anchor · Luật Chống Spam Cánh)</span>
                    <span
                      className={`sample-status ${axes.silhouette_anchor === 'winged_majesty' ? 'stale' : 'fresh'}`}
                    >
                      {axes.silhouette_anchor === 'winged_majesty'
                        ? 'Cho phép Cánh (<= 25%)'
                        : 'Tự động bơm NO WINGS'}
                    </span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Silhouette Anchor">
                    {SILHOUETTE_ANCHORS.map((anchor) => (
                      <button
                        key={anchor}
                        type="button"
                        aria-pressed={axes.silhouette_anchor === anchor}
                        className={`choice-chip ${anchor === 'winged_majesty' ? 'wing-warn' : ''} ${
                          axes.silhouette_anchor === anchor ? 'selected' : ''
                        }`}
                        onClick={() => updateAxes({ silhouette_anchor: anchor })}
                      >
                        {SILHOUETTE_ANCHOR_SPECS[anchor].label}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Hình Thái Điểm Neo (Anchor Form · Động theo Điểm Neo)</span>
                    <span className="sample-status fresh">
                      {axes.anchor_form
                        ? ANCHOR_FORM_SPECS[axes.anchor_form].label
                        : 'Tự động'}
                    </span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Anchor Form">
                    <button
                      type="button"
                      aria-pressed={!axes.anchor_form}
                      className={`choice-chip ${!axes.anchor_form ? 'selected' : ''}`}
                      onClick={() => updateAxes({ anchor_form: undefined })}
                    >
                      ✦ Tự động
                    </button>
                    {getAnchorFormsForSilhouette(axes.silhouette_anchor).map((form: AnchorForm) => (
                      <button
                        key={form}
                        type="button"
                        aria-pressed={axes.anchor_form === form}
                        className={`choice-chip ${axes.anchor_form === form ? 'selected' : ''}`}
                        onClick={() => updateAxes({ anchor_form: form })}
                      >
                        {ANCHOR_FORM_SPECS[form].label}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Khí Chất &amp; Thần Thái (Vibe Tone)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Vibe Tone">
                    {VIBE_TONES.map((vibe) => (
                      <button
                        key={vibe}
                        type="button"
                        aria-pressed={axes.vibe === vibe}
                        className={`choice-chip ${axes.vibe === vibe ? 'selected' : ''}`}
                        onClick={() => updateAxes({ vibe })}
                      >
                        {VIBE_SPECS[vibe].label}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Tư Thế &amp; Ngôn Ngữ Cơ Thể (Pose Archetype · 10 Khuôn Dáng)</span>
                    <span className="sample-status fresh">
                      {displayedCompiled?.poseArchetype
                        ? POSE_ARCHETYPE_SPECS[displayedCompiled.poseArchetype].label
                        : 'Tự động'}
                    </span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Pose Archetype">
                    <button
                      type="button"
                      aria-pressed={!axes.pose_archetype}
                      className={`choice-chip ${!axes.pose_archetype ? 'selected' : ''}`}
                      onClick={() => updateAxes({ pose_archetype: undefined })}
                    >
                      ✦ Tự động theo Khung &amp; Khí chất
                    </button>
                    {POSE_ARCHETYPES.map((pose: PoseArchetype) => (
                      <button
                        key={pose}
                        type="button"
                        aria-pressed={axes.pose_archetype === pose}
                        className={`choice-chip ${axes.pose_archetype === pose ? 'selected' : ''}`}
                        onClick={() => updateAxes({ pose_archetype: pose })}
                      >
                        {POSE_ARCHETYPE_SPECS[pose].label}
                      </button>
                    ))}
                  </div>

                  <div className="chip-group-label">
                    <span>Biểu Cảm &amp; Ánh Mắt (Expression · 6 Sắc Thái)</span>
                    <span className="sample-status fresh">
                      {displayedCompiled?.expressionStyle
                        ? EXPRESSION_SPECS[displayedCompiled.expressionStyle].label
                        : 'Tự động'}
                    </span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Expression Style">
                    <button
                      type="button"
                      aria-pressed={!axes.expression}
                      className={`choice-chip ${!axes.expression ? 'selected' : ''}`}
                      onClick={() => updateAxes({ expression: undefined })}
                    >
                      ✦ Tự động theo Khí chất
                    </button>
                    {EXPRESSION_STYLES.map((expr: ExpressionStyle) => (
                      <button
                        key={expr}
                        type="button"
                        aria-pressed={axes.expression === expr}
                        className={`choice-chip ${axes.expression === expr ? 'selected' : ''}`}
                        onClick={() => updateAxes({ expression: expr })}
                      >
                        {EXPRESSION_SPECS[expr].label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* SECTION 4: CREATIVE SEED & SKILL CARD */}
                <section className="studio-section">
                  <div className="studio-section-header">
                    <h3>4. Ý Tưởng Hạt Nhân &amp; Tuyệt Kỹ Thẻ Bài</h3>
                    <span className="studio-section-badge">Skill Cut-in</span>
                  </div>

                  <label>
                    Creative Seed (Mô tả tự do ngoại hình, trang phục, vũ khí độc bản)
                    <textarea
                      className="aetheria-field studio-textarea"
                      value={axes.seed}
                      onChange={(e) => {
                        setSeedAutoSynced(false);
                        setActivePresetId(null);
                        updateAxes({ seed: e.target.value });
                      }}
                    />
                  </label>

                  <div className="chip-group-label">
                    <span>Kiểu Đánh Thường (Normal Attack)</span>
                  </div>
                  <div className="chip-grid" role="group" aria-label="Attack Style">
                    <button
                      type="button"
                      aria-pressed={attackStyle === 'melee'}
                      className={`choice-chip ${attackStyle === 'melee' ? 'selected' : ''}`}
                      onClick={() => {
                        setApiCompiled(null);
                        setAttackStyle('melee');
                      }}
                    >
                      ⚔️ Cận chiến (Melee Dash)
                    </button>
                    <button
                      type="button"
                      aria-pressed={attackStyle === 'ranged'}
                      className={`choice-chip ${attackStyle === 'ranged' ? 'selected' : ''}`}
                      onClick={() => {
                        setApiCompiled(null);
                        setAttackStyle('ranged');
                      }}
                    >
                      ✨ Tầm xa / Pháp thuật (Ranged Bolt)
                    </button>
                  </div>

                  <div className="sop-form-grid">
                    <label>
                      Tên Thẻ Bài Tuyệt Kỹ
                      <input
                        className="aetheria-field"
                        value={skillName}
                        onChange={(e) => {
                          setApiCompiled(null);
                          setSkillName(e.target.value);
                        }}
                      />
                    </label>
                    <label>
                      Mô Tả Hiệu Ứng Chiêu Thức
                      <input
                        className="aetheria-field"
                        value={skillDescription}
                        onChange={(e) => {
                          setApiCompiled(null);
                          setSkillDescription(e.target.value);
                        }}
                      />
                    </label>
                  </div>
                </section>
              </div>

              {/* RIGHT COLUMN: STICKY LIVE PREVIEW & 5-PROMPT TERMINAL */}
              <aside className="studio-preview-col" aria-label="Xem trước Prompt trực tiếp">
                <section className="live-pet-card">
                  <div className="live-pet-title-row">
                    <div>
                      <p className="live-pet-name">{petName || petId || 'Pet Chưa Đặt Tên'}</p>
                      <span className="live-pet-id">{displayedCompiled?.petId ?? petId}</span>
                    </div>
                    <span className="sample-status fresh">
                      {displayedCompiled?.progressionType ?? 'fixed_legendary'}
                    </span>
                  </div>

                  <div className="live-axes-summary">
                    <span className="live-tag">{ELEMENT_SPECS[axes.element].label}</span>
                    <span className="live-tag">Tier: {axes.tier}</span>
                    <span className="live-tag">{MATERIAL_SPECS[axes.material].label}</span>
                    <span className="live-tag">{MOTION_RIG_SPECS[axes.motion_rig].label}</span>
                    <span className="live-tag">{axes.cultural_motif.join(' + ')}</span>
                    <span className="live-tag">{VIBE_SPECS[axes.vibe].label}</span>
                  </div>

                  {displayedCompiled ? (
                    <p className="small muted">
                      <strong>Tier Budget:</strong> {displayedCompiled.tierBudgetSummary}
                    </p>
                  ) : null}

                  <div className="sop-action-row">
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || !displayedCompiled}
                      onClick={() => void handleInitIntake()}
                    >
                      ✦ Khởi Tạo &amp; Lưu Intake Vào Repo
                    </button>
                    <button
                      type="button"
                      className="aetheria-button secondary"
                      disabled={busy}
                      onClick={() => void handleCompileViaApi()}
                    >
                      Xác Thực API
                    </button>
                  </div>
                </section>

                <section className="prompt-viewer-card">
                  <div className="prompt-toolbar">
                    <h3>6 File Prompt Tự Động (Live 0ms)</h3>
                    <div className="preset-strip">
                      <button
                        type="button"
                        className="preset-chip"
                        onClick={() => setShowNegatives((v) => !v)}
                      >
                        {showNegatives ? 'Ẩn Negative' : 'Xem Negative'}
                      </button>
                      <button
                        type="button"
                        className="aetheria-button secondary"
                        disabled={!activePromptText}
                        onClick={() => void handleCopyActivePrompt()}
                      >
                        {copiedPromptKey === activePromptTab ? '✓ Đã Copy!' : '📋 Copy Prompt'}
                      </button>
                    </div>
                  </div>

                  {showNegatives && displayedCompiled ? (
                    <p className="small muted">
                      <strong>Dynamic Negative:</strong> <code>{displayedCompiled.negativePrompt}</code>
                    </p>
                  ) : null}

                  <div className="sop-filter-bar" role="tablist" aria-label="Chọn File Prompt">
                    {PROMPT_FILES.map((pf) => (
                      <button
                        key={pf.key}
                        type="button"
                        role="tab"
                        aria-selected={activePromptTab === pf.key}
                        className={`sop-pill ${activePromptTab === pf.key ? 'selected' : ''}`}
                        onClick={() => setActivePromptTab(pf.key)}
                      >
                        {pf.shortLabel}
                      </button>
                    ))}
                  </div>

                  <pre className="sop-terminal">
                    {activePromptText ??
                      (activePromptTab === '06_back_aura.txt'
                        ? '(null — Chỉ các bậc từ legendary / mega_s trở lên mới cần lớp hào quang nền Back Aura #000000)'
                        : '(null — Bậc S+ khóa cứng fixed_legendary; không sinh prompt tiến hóa đổi dáng theo SOP Law 3)')}
                  </pre>
                </section>
              </aside>
            </div>
          ) : null}

          {activeTab === 'intake' ? (
            <section className="aetheria-card">
              <div className="studio-section-header">
                <h2>Bước 2 · Nạp Ảnh 2-Pass, Âm Thanh &amp; Soi Đấu Trường Tối (#0B0A18)</h2>
                <span className="studio-section-badge">SOP Laws 2, 5, 6 &amp; 10</span>
              </div>
              <p className="small muted">
                Ảnh gốc và âm thanh upload lên R2 <code>intake/pet/&lt;id&gt;/</code> và cache cục bộ
                tại <code>.asset-cache/</code> (không commit nhị phân vào Git). Không có slot âm thanh{' '}
                <code>spawn</code>.
              </p>

              <div className="sop-two-col">
                <div>
                  <h3>Các Slot Ảnh Đầu Vào</h3>
                  {IMAGE_SLOTS.map((slot) => (
                    <label key={slot}>
                      {slot}{' '}
                      {pendingRaw[slot] ? `(đã nạp: ${pendingRaw[slot].fileName})` : ''}
                      <input
                        type="file"
                        accept="image/*"
                        className="aetheria-field"
                        onChange={(e) => void handleSelectRawFile(slot, e.target.files?.[0] ?? null)}
                      />
                    </label>
                  ))}

                  <h3>Các Slot Âm Thanh (4 State + Skill SFX · Cấm Spawn)</h3>
                  {AUDIO_SLOTS.map((slot) => (
                    <div key={slot} className="sop-audio-row">
                      <label>
                        {slot} (mục tiêu -14 LUFS)
                        <input
                          type="file"
                          accept="audio/*"
                          className="aetheria-field"
                          onChange={(e) =>
                            void handleSelectRawFile(slot, e.target.files?.[0] ?? null)
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className="aetheria-button secondary"
                        onClick={() => playWebAudioSlot(slot)}
                      >
                        ▶ Nghe thử
                      </button>
                      <span className="small muted">
                        {audioMetrics[slot] ? `${audioMetrics[slot].durationSec}s` : 'chưa nạp'}
                      </span>
                    </div>
                  ))}
                </div>

                <div>
                  <h3>Xem Trước Trên Nền Tối Đấu Trường (#0B0A18 · Additive Back Aura)</h3>
                  <div className="sop-arena-pair">
                    <div>
                      <p className="small muted">Chân dung bàn cờ (128px)</p>
                      <div className="sop-arena-box size-128">
                        {auraPreviewUrl ? (
                          <img src={auraPreviewUrl} alt="Back Aura 128px" className="sop-aura-layer" />
                        ) : null}
                        {corePreviewUrl ? (
                          <img src={corePreviewUrl} alt="Core Body 128px" className="sop-core-layer" />
                        ) : (
                          <div className="sop-silhouette-fallback">
                            {blueprint?.pet.name ?? petName}
                          </div>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="small muted">Tỷ lệ trong trận (200px)</p>
                      <div className="sop-arena-box size-200">
                        {auraPreviewUrl ? (
                          <img src={auraPreviewUrl} alt="Back Aura 200px" className="sop-aura-layer" />
                        ) : null}
                        {corePreviewUrl ? (
                          <img src={corePreviewUrl} alt="Core Body 200px" className="sop-core-layer" />
                        ) : (
                          <div className="sop-silhouette-fallback">
                            {blueprint?.pet.name ?? petName}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="sop-action-row">
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || (!blueprint && !displayedCompiled)}
                      onClick={() => void handleSaveIntakeFiles(true)}
                    >
                      Lưu Raw Lên R2 &amp; Cập Nhật Repo
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {activeTab === 'blueprint' ? (
            <section className="aetheria-card">
              <div className="studio-section-header">
                <h2>Bước 3 · Biên Tập Blueprint (Khóa Registry Engine)</h2>
                <span className="studio-section-badge">
                  Schema {blueprint?.schema_version ?? '3.3.0'}
                </span>
              </div>
              {!blueprint ? (
                <p className="muted">
                  Chọn 1 Pet có sẵn ở thanh trên hoặc bấm <strong>Khởi Tạo &amp; Lưu Intake</strong> ở Bước 1 trước.
                </p>
              ) : (
                <>
                  <div className="sop-metrics-row">
                    <span className={`sample-status ${blueprintCheck?.valid ? 'fresh' : 'stale'}`}>
                      {blueprintCheck?.valid
                        ? `Blueprint ${blueprint.schema_version} Hợp Lệ`
                        : 'Lỗi Schema'}
                    </span>
                    <span className="sample-status fresh">
                      progression_type: {blueprint.pet.progression_type} (SOP Law 3)
                    </span>
                    <span className="sample-status fresh">
                      battle_entry: {blueprint.choreography.battle_entry} (SOP Law 2)
                    </span>
                  </div>
                  {blueprintCheck && !blueprintCheck.valid ? (
                    <p className="small sop-blocked-text">{blueprintCheck.errors.join('; ')}</p>
                  ) : null}

                  <div className="sop-form-grid">
                    <label>
                      Motion Rig (Khóa theo Registry)
                      <select
                        className="aetheria-field"
                        value={blueprint.choreography.motion_rig ?? blueprint.choreography.motion_preset}
                        onChange={(e) => {
                          const nextMotion = e.target.value;
                          const isRig = (MOTION_RIGS as readonly string[]).includes(nextMotion);
                          setBlueprint({
                            ...blueprint,
                            pet: isRig
                              ? {
                                  ...blueprint.pet,
                                  design_axes: {
                                    ...blueprint.pet.design_axes,
                                    motion_rig: nextMotion as MotionRig,
                                  },
                                }
                              : blueprint.pet,
                            choreography: {
                              ...blueprint.choreography,
                              ...(isRig ? { motion_rig: nextMotion as MotionRig } : {}),
                              motion_preset: nextMotion,
                            },
                          });
                        }}
                      >
                        {Array.from(
                          new Set([
                            ...(registries?.motion_rigs ?? MOTION_RIGS),
                            ...(registries?.motion_presets ?? []),
                            blueprint.choreography.motion_rig ?? blueprint.choreography.motion_preset,
                          ]),
                        ).map((preset) => (
                          <option key={preset} value={preset}>
                            {preset}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      HP Cơ Bản
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.hp}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: {
                                ...blueprint.pet.base_stats,
                                hp: Number(e.target.value) || 0,
                              },
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      ATK Cơ Bản
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.atk}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: {
                                ...blueprint.pet.base_stats,
                                atk: Number(e.target.value) || 0,
                              },
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      DEF Cơ Bản
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.def}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: {
                                ...blueprint.pet.base_stats,
                                def: Number(e.target.value) || 0,
                              },
                            },
                          })
                        }
                      />
                    </label>
                  </div>

                  <h3>Tài Nguyên Phụ Thuộc (Tự Động Trích Xuất Cho Compatibility Gate)</h3>
                  <ul className="small">
                    {(blueprint.asset_dependencies ?? []).map((dep) => (
                      <li key={`${dep.asset_type}:${dep.asset_key}`}>
                        <code>
                          {dep.asset_type}:{dep.asset_key}
                        </code>{' '}
                        &ge; {dep.min_version}
                      </li>
                    ))}
                  </ul>

                  <div className="sop-action-row">
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || !blueprintCheck?.valid}
                      onClick={() => void handleSaveIntakeFiles(false)}
                    >
                      Lưu Blueprint {blueprint.schema_version}
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : null}

          {activeTab === 'publish' ? (
            <section className="aetheria-card">
              <div className="studio-section-header">
                <h2>Bước 4 · Build Local (Bước 0–7), Pet Sandbox &amp; Publish R2</h2>
                <span className="studio-section-badge">SOP Law 11 &amp; 12</span>
              </div>
              <div className="sop-two-col">
                <div>
                  <h3>Chạy Pipeline Đóng Gói &amp; Balance Sim</h3>
                  <div className="sop-form-grid">
                    <label>
                      Số Trận Headless Balance Sim (&ge; 20 bắt buộc)
                      <input
                        type="number"
                        min={20}
                        className="aetheria-field"
                        value={simMatches}
                        onChange={(e) => setSimMatches(Math.max(20, Number(e.target.value) || 20))}
                      />
                    </label>
                    <label className="sop-inline-label">
                      <input
                        type="checkbox"
                        checked={allowMissingRaw}
                        onChange={(e) => setAllowMissingRaw(e.target.checked)}
                      />
                      Cho phép sprite placeholder khi chưa nạp ảnh PNG thô
                    </label>
                  </div>
                  <button
                    type="button"
                    className="aetheria-button"
                    disabled={busy || !blueprint}
                    onClick={() => void handleRunLocalBuild()}
                  >
                    ▶ Chạy Build Local (Bước 0–7)
                  </button>
                  {buildLogs.length > 0 ? (
                    <pre className="sop-terminal">{buildLogs.join('\n')}</pre>
                  ) : null}

                  <h3>Publish Pet Bundle Lên R2 (Bất Biến)</h3>
                  <div className="sop-metrics-row">
                    <span className={`sample-status ${qaValidated ? 'fresh' : 'stale'}`}>
                      Schema &amp; Runtime QA: {qaValidated ? 'PASS' : 'PENDING'}
                    </span>
                    <span
                      className={`sample-status ${qaSimMatches >= 20 && qaSimCrashes === 0 ? 'fresh' : 'stale'}`}
                    >
                      Balance Sim: {qaSimMatches} trận / {qaSimCrashes} crash
                    </span>
                  </div>
                  <label className="sop-inline-label">
                    <input
                      type="checkbox"
                      checked={qcChecked}
                      onChange={(e) => setQcChecked(e.target.checked)}
                    />
                    Xác nhận QC: ảnh 128px/200px sạch viền, âm thanh -14 LUFS, đã kiểm tra 7 state
                  </label>
                  <div className="sop-action-row">
                    <input
                      className="aetheria-field sop-compact-input"
                      value={semverInput}
                      onChange={(e) => setSemverInput(e.target.value)}
                      placeholder="1.0.0"
                    />
                    <label className="small sop-inline-label">
                      <input
                        type="checkbox"
                        checked={dryRunPublish}
                        onChange={(e) => setDryRunPublish(e.target.checked)}
                      />
                      Dry-run (chỉ xuất manifest cục bộ)
                    </label>
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || !canPublish}
                      onClick={() => void handlePublishPetBundle()}
                    >
                      Publish Pet Bundle Lên R2
                    </button>
                  </div>
                </div>

                <div>
                  <h3>Pet Sandbox (7 Trạng Thái · Không Có Spawn theo SOP Law 2)</h3>
                  <div className={`sop-arena-box size-200 sandbox-state-${sandboxState}`}>
                    {auraPreviewUrl ? (
                      <img src={auraPreviewUrl} alt="Sandbox Aura" className="sop-aura-layer" />
                    ) : null}
                    {corePreviewUrl ? (
                      <img src={corePreviewUrl} alt="Sandbox Sprite" className="sop-core-layer" />
                    ) : (
                      <div className="sop-silhouette-fallback">
                        {blueprint?.pet.name ?? petName} [{sandboxState}]
                      </div>
                    )}
                  </div>
                  <div className="sop-sandbox-buttons">
                    {SANDBOX_BUTTONS.map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        className={`sop-pill ${sandboxState === btn.id ? 'selected' : ''}`}
                        onClick={() => setSandboxState(btn.id)}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}
