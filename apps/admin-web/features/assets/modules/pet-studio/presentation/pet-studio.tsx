'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_PET_TIERS,
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  isFixedLegendaryTier,
  MOTION_RIGS,
  PET_ELEMENTS,
  validatePetBlueprintV33,
  type CompositionGeometry,
  type CulturalMotif,
  type EngineCapabilities,
  type EntityArchetype,
  type MotionRig,
  type PetBlueprintV33,
  type PetElement,
  type PetTier,
} from '@aetheria/asset-manifest-core';
import {
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  DESIGN_MATERIALS,
  ENTITY_ARCHETYPE_SPECS,
  generateRandomMutation,
  MOTION_RIG_SPECS,
  normalizePetDesignAxes,
  SILHOUETTE_ANCHORS,
  VIBE_SPECS,
  VIBE_TONES,
  type BodyPlan,
  type CompiledPromptBundle,
  type DesignMaterial,
  type PetDesignAxes,
  type SilhouetteAnchor,
  type VibeTone,
} from '@aetheria/pet-prompt-compiler';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import type { LocalAssetSummary, LocalOverviewResult, RawUploadEntry } from '../../../../../server/local-studio';

type StudioTab = 'concept' | 'intake' | 'blueprint' | 'publish';
type SandboxState =
  | 'idle'
  | 'attack'
  | 'absorb'
  | 'cutin'
  | 'hit'
  | 'faint'
  | 'victory';

const PROMPT_FILES: Array<keyof CompiledPromptBundle['prompts']> = [
  '01_concept.txt',
  '02_clean_pass.txt',
  '03_evolution.txt',
  '04_skill_card.txt',
  '05_audio_sfx.txt',
];

const SANDBOX_BUTTONS: ReadonlyArray<{ id: SandboxState; label: string }> = [
  { id: 'idle', label: '1. Idle' },
  { id: 'attack', label: '2. Normal Attack' },
  { id: 'absorb', label: '3. Resource Absorb' },
  { id: 'cutin', label: '4. Skill Card Cut-in' },
  { id: 'hit', label: '5. Hit' },
  { id: 'faint', label: '6. Faint' },
  { id: 'victory', label: '7. Victory' },
];

const AUDIO_SLOTS = ['attack_normal', 'hit_voice', 'faint', 'victory', 'skill_sfx'] as const;
const IMAGE_SLOTS = ['core_body_raw', 'back_aura_raw', 'card_art_raw', 'concept_raw'] as const;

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
  const [activeTab, setActiveTab] = useState<StudioTab>('concept');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  const [overview, setOverview] = useState<LocalOverviewResult | null>(null);
  const [registries, setRegistries] = useState<EngineCapabilities | null>(null);
  const [selectedPetKey, setSelectedPetKey] = useState<string>(initialPetKey ?? '');

  // Tab 1: SOP v3.3 Open Combinatorial Fantasy Axes & Prompt Compiler
  const [axes, setAxes] = useState<PetDesignAxes>({
    element: 'wood',
    tier: 'S',
    material: 'crystal',
    entity_archetype: 'beast_mythic',
    motion_rig: 'grounded_agile',
    cultural_motif: ['xuanhuan', 'tribal_primal'],
    composition_geometry: 'asymmetric_dynamic',
    silhouette_anchor: 'asymmetric_limb',
    vibe: 'fierce_agile',
    seed: 'Crystal forest mantis with emerald scythe limbs',
  });
  const [petId, setPetId] = useState<string>(initialPetKey ?? 'wood_jade_mantis_s');
  const [petName, setPetName] = useState<string>('Bọ Ngựa Ngọc Bích');
  const [attackStyle, setAttackStyle] = useState<'melee' | 'ranged'>('melee');
  const [skillName, setSkillName] = useState<string>('Ngọc Liềm Đoạt Mệnh');
  const [skillDescription, setSkillDescription] = useState<string>(
    'Chuyển 3 ngọc Thổ sang Kiếm và chém xuyên giáp theo số ngọc Kiếm.',
  );
  const [compiled, setCompiled] = useState<CompiledPromptBundle | null>(null);
  const [activePromptTab, setActivePromptTab] = useState<keyof CompiledPromptBundle['prompts']>('01_concept.txt');

  // Tab 1: Reference Deconstructor (local-only Vision LLM DNA extractor)
  const [refImageDataUrl, setRefImageDataUrl] = useState<string>('');
  const [refMimeType, setRefMimeType] = useState<string>('image/png');
  const [refFileName, setRefFileName] = useState<string>('');
  const [refHint, setRefHint] = useState<string>('');
  const [refDragActive, setRefDragActive] = useState<boolean>(false);
  const [refAnalysisMessage, setRefAnalysisMessage] = useState<string>('');
  const [refErrorMessage, setRefErrorMessage] = useState<string>('');

  // Tab 2: Raw image/audio previews (in-memory only until uploaded to R2 + .asset-cache)
  const [pendingRaw, setPendingRaw] = useState<Record<string, RawUploadEntry & { dataUrl: string }>>({});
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

  const loadWorkspace = useCallback(async () => {
    if (mode !== 'local') return;
    setBusy(true);
    try {
      const [ovRes, regRes] = await Promise.all([
        fetch('/api/admin/assets/local-overview', { cache: 'no-store' }),
        fetch('/api/admin/assets/registries', { cache: 'no-store' }),
      ]);
      const ovJson = (await ovRes.json()) as LocalOverviewResult & { message?: string };
      if (!ovRes.ok) throw new Error(ovJson.message ?? 'Failed to load overview');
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
      setStatusMessage(`Loaded ${pets.length} local Pet intake(s).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to load Pet Studio');
    } finally {
      setBusy(false);
    }
  }, [mode, initialPetKey, selectedPetKey]);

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

  function selectExistingPet(key: string): void {
    setSelectedPetKey(key);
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
      setStatusMessage(`Selected ${match.asset_key}`);
    }
  }

  function toggleCulturalMotif(motif: CulturalMotif): void {
    const selected = axes.cultural_motif.includes(motif);
    if (selected) {
      if (axes.cultural_motif.length <= 1) {
        setStatusMessage('Bắt buộc chọn ít nhất 1 Cultural Motif.');
        return;
      }
      setAxes({
        ...axes,
        cultural_motif: axes.cultural_motif.filter((m) => m !== motif),
      });
      return;
    }
    if (axes.cultural_motif.length >= 2) {
      setStatusMessage('Tối đa phối 2 Cultural Motif cùng lúc (bỏ chọn 1 motif trước).');
      return;
    }
    setAxes({
      ...axes,
      cultural_motif: [...axes.cultural_motif, motif],
    });
  }

  function handleRandomMutation(): void {
    const mutation = generateRandomMutation(overview?.wing_quota?.ratioPercent ?? 0);
    setAxes(mutation.axes);
    setPetId(mutation.suggestedPetId);
    setPetName(mutation.suggestedPetName);
    setAttackStyle(mutation.attackStyle);
    setSkillName(mutation.skillName);
    setSkillDescription(mutation.skillDescription);
    setCompiled(null);
    setStatusMessage(`Random Mutation: ${mutation.mutationRationale}`);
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
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          imageBase64: refImageDataUrl,
          mimeType: refMimeType,
          hint: refHint.trim() || undefined,
          currentWingRatio: overview?.wing_quota?.ratioPercent ?? 0,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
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
        const msg = data.message ?? `Reference Deconstructor failed (${res.status})`;
        setRefErrorMessage(msg);
        setStatusMessage(msg);
        return;
      }
      setAxes(data.axes);
      if (data.suggestedPetId) setPetId(data.suggestedPetId);
      if (data.suggestedPetName) setPetName(data.suggestedPetName);
      if (data.attackStyle) setAttackStyle(data.attackStyle);
      setCompiled(null);
      const summary = `${data.ipSafetyNotice ?? ''} [${data.provider}/${data.model}] ${data.analysisNotes ?? ''}`.trim();
      setRefAnalysisMessage(summary);
      setStatusMessage(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reference Deconstructor failed';
      setRefErrorMessage(msg);
      setStatusMessage(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompilePrompts(): Promise<void> {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/pet-studio/compile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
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
      if (!res.ok) throw new Error(data.message ?? 'Prompt compile failed');
      setCompiled(data);
      setPetId(data.petId);
      setBlueprint(data.blueprintDraft);
      setStatusMessage(
        `Compiled 5 prompts for ${data.petId} (${data.progressionType}, NO WINGS=${!data.hasWings}).`,
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Compile failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleInitIntake(): Promise<void> {
    if (!compiled) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(compiled.petId)}/intake`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          blueprint: blueprint ?? compiled.blueprintDraft,
          prompts: compiled.prompts,
        }),
      });
      const data = (await res.json()) as { saved_files?: string[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Init intake failed');
      setSelectedPetKey(compiled.petId);
      setStatusMessage(`Initialized intake for pet:${compiled.petId} (${data.saved_files?.length ?? 0} files)`);
      await loadWorkspace();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Init intake failed');
    } finally {
      setBusy(false);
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
      setStatusMessage(`Select an audio file for ${slot} first to preview via Web Audio API.`);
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
    if (!blueprint) {
      setStatusMessage('Compile or select a Pet blueprint first.');
      return;
    }
    const targetId = blueprint.pet.id;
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
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ blueprint, rawFiles }),
      });
      const data = (await res.json()) as {
        saved_files?: string[];
        uploaded_r2_keys?: string[];
        message?: string;
      };
      if (!res.ok) throw new Error(data.message ?? 'Save failed');
      setPendingRaw({});
      setStatusMessage(
        `Saved ${targetId} (${data.saved_files?.length ?? 0} file(s), R2 uploads=${data.uploaded_r2_keys?.length ?? 0})`,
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
    setBuildLogs([`Starting Steps 0-7 build for pet:${key}...`]);
    try {
      const res = await fetch(`/api/admin/assets/pet/${encodeURIComponent(key)}/build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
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
          const payload = JSON.parse(dataLine.slice(5).trim()) as { line?: string; message?: string };
          if (payload.line) setBuildLogs((prev) => [...prev, payload.line as string]);
          else if (payload.message) setBuildLogs((prev) => [...prev, `ERROR: ${payload.message}`]);
        }
      }
      await loadWorkspace();
    } catch (err) {
      setBuildLogs((prev) => [...prev, `FAILED: ${err instanceof Error ? err.message : String(err)}`]);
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
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ semver: semverInput, dryRun: dryRunPublish }),
      });
      const data = (await res.json()) as { version?: string; r2Prefix?: string; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Publish failed');
      setStatusMessage(
        `Published Pet Bundle ${data.version ?? semverInput} -> ${data.r2Prefix ?? 'local'}${dryRunPublish ? ' (dry-run)' : ''}`,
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
  const canPublish = qaValidated && qaSimMatches >= 20 && qaSimCrashes === 0 && qcChecked && Boolean(blueprintCheck?.valid);

  const corePreviewUrl = pendingRaw.core_body_raw?.dataUrl ?? '';
  const auraPreviewUrl = pendingRaw.back_aura_raw?.dataUrl ?? '';
  const wingQuota = overview?.wing_quota;

  return (
    <main className="console">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">
          A
        </span>
        <span>
          AETHERIA: SOULBOUND{' '}
          <span className="brand-subtitle">Pet Production Studio (SOP v3.3 · Open Combinatorial)</span>
        </span>
        <span className={`sop-mode-badge ${mode === 'production' ? 'prod' : 'local'}`}>
          {mode === 'production' ? 'PRODUCTION LOCKED' : 'LOCAL STUDIO MODE'}
        </span>
      </header>

      <div className="sop-subnav">
        <Link href="/admin" className="sop-nav-link">
          Operations Console
        </Link>
        <Link href="/admin/assets" className="sop-nav-link">
          Universal Asset Manager
        </Link>
        <Link href="/admin/pet-studio" className="sop-nav-link active">
          Pet Production Studio (4-Tab)
        </Link>
      </div>

      <div className="notice" role="status" aria-live="polite">
        {busy ? 'Working… ' : ''}
        {statusMessage}
      </div>

      {mode === 'production' ? (
        <section className="aetheria-card">
          <h1>Pet Production Studio Unavailable in Production Mode</h1>
          <p>
            SOP Law 13 isolates Production Admin from local prompt compilation, raw R2 intake writes, and
            pipeline builds. Use{' '}
            <Link href="/admin/assets">Universal Asset Manager (Control Tower)</Link> to evaluate
            Compatibility Gates, execute atomic Batch Releases, or Rollback versions.
          </p>
        </section>
      ) : (
        <>
          <section className="aetheria-card sop-studio-toolbar">
            <label className="sop-inline-label">
              Active Local Pet
              <select
                className="aetheria-field"
                value={selectedPetKey}
                onChange={(e) => selectExistingPet(e.target.value)}
              >
                <option value="">-- Select or compile new Pet --</option>
                {localPets.map((p) => (
                  <option key={p.asset_key} value={p.asset_key}>
                    {p.display_name} ({p.asset_key})
                  </option>
                ))}
              </select>
            </label>
            {wingQuota ? (
              <div className="sop-wing-meter">
                <span className={`sample-status ${wingQuota.exceedsLimit ? 'stale' : 'fresh'}`}>
                  Catalog Wings Quota: {wingQuota.wingedCount}/{wingQuota.totalCount} ({wingQuota.ratioPercent}% /{' '}
                  {wingQuota.limitPercent}% max)
                </span>
                {wingQuota.exceedsLimit ? (
                  <span className="small sop-blocked-text">
                    WARNING (SOP Law 4): Wing ratio exceeds 25%! Choose non-winged anchor unless essential.
                  </span>
                ) : null}
              </div>
            ) : null}
          </section>

          <div className="sop-tabs" role="tablist" aria-label="Pet Studio 4 Tabs">
            {(
              [
                ['concept', 'Tab 1 · Concept & Prompt Compiler'],
                ['intake', 'Tab 2 · Raw Intake & Arena Preview'],
                ['blueprint', 'Tab 3 · Blueprint v3.3 Editor'],
                ['publish', 'Tab 4 · Local Build, 7-State Sandbox & Publish'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={activeTab === tabId}
                className={`sop-pill ${activeTab === tabId ? 'selected' : ''}`}
                onClick={() => setActiveTab(tabId)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'concept' ? (
            <section className="aetheria-card">
              <div className="card-heading">
                <h2>Tab 1 · SOP v3.3 Open Combinatorial Prompt Compiler</h2>
                <button
                  type="button"
                  className="aetheria-button secondary"
                  disabled={busy}
                  onClick={handleRandomMutation}
                >
                  Random Mutation
                </button>
              </div>

              <div className="sop-deconstructor-card">
                <div className="card-heading">
                  <h3>Reference Deconstructor (Bóc tách DNA từ ảnh tham khảo · Local Only)</h3>
                  <span className="sample-status fresh">Anti-IP Copy Guardrail Active</span>
                </div>
                <p className="small muted">
                  Chỉ phân tích cấu trúc thiết kế trừu tượng (tỷ lệ, bố cục, chất liệu, motif văn hóa) và tái tạo
                  thành <code>seed</code> nguyên bản — tuyệt đối không sao chép nhân vật hay IP gốc.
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
                    <img src={refImageDataUrl} alt="Reference preview" className="sop-ref-preview" />
                  ) : (
                    <span className="small muted">Kéo-thả ảnh tham khảo (PNG / JPEG / WebP) vào đây</span>
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="aetheria-field"
                    onChange={(e) => void handleSelectReferenceFile(e.target.files?.[0] ?? null)}
                  />
                  {refFileName ? <span className="small muted">Đã nạp: {refFileName}</span> : null}
                </div>
                <div className="sop-action-row">
                  <input
                    className="aetheria-field"
                    placeholder="Gợi ý hướng dị biến / chất liệu (tùy chọn)..."
                    value={refHint}
                    onChange={(e) => setRefHint(e.target.value)}
                  />
                  <button
                    type="button"
                    className="aetheria-button"
                    disabled={busy || !refImageDataUrl}
                    onClick={() => void handleDeconstructReference()}
                  >
                    Bóc tách DNA &amp; Auto-Fill Tab 1
                  </button>
                </div>
                {refErrorMessage ? <p className="small sop-blocked-text">{refErrorMessage}</p> : null}
                {refAnalysisMessage ? <p className="small">{refAnalysisMessage}</p> : null}
              </div>

              <div className="sop-form-grid">
                <label>
                  Pet ID
                  <input className="aetheria-field" value={petId} onChange={(e) => setPetId(e.target.value)} />
                </label>
                <label>
                  Pet Name
                  <input className="aetheria-field" value={petName} onChange={(e) => setPetName(e.target.value)} />
                </label>
                <label>
                  Element (Axis 1)
                  <select
                    className="aetheria-field"
                    value={axes.element}
                    onChange={(e) => setAxes({ ...axes, element: e.target.value as PetElement })}
                  >
                    {PET_ELEMENTS.map((el) => (
                      <option key={el} value={el}>
                        {el}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tier (Axis 2 · {isFixedLegendaryTier(axes.tier) ? 'fixed_legendary locked' : 'evolvable'})
                  <select
                    className="aetheria-field"
                    value={axes.tier}
                    onChange={(e) => setAxes({ ...axes, tier: e.target.value as PetTier })}
                  >
                    {ALL_PET_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Material (Axis 3)
                  <select
                    className="aetheria-field"
                    value={axes.material}
                    onChange={(e) => setAxes({ ...axes, material: e.target.value as DesignMaterial })}
                  >
                    {DESIGN_MATERIALS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Entity Archetype (Axis 4A · Hình thể Fantasy)
                  <select
                    className="aetheria-field"
                    value={axes.entity_archetype}
                    onChange={(e) =>
                      setAxes({ ...axes, entity_archetype: e.target.value as EntityArchetype })
                    }
                  >
                    {ENTITY_ARCHETYPES.map((arch) => (
                      <option key={arch} value={arch}>
                        {arch} — {ENTITY_ARCHETYPE_SPECS[arch].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Motion Rig (Axis 4B · Khung Vật Lý Registry)
                  <select
                    className="aetheria-field"
                    value={axes.motion_rig}
                    onChange={(e) => setAxes({ ...axes, motion_rig: e.target.value as MotionRig })}
                  >
                    {MOTION_RIGS.map((rig) => (
                      <option key={rig} value={rig}>
                        {rig} — {MOTION_RIG_SPECS[rig].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Composition Geometry (Axis 5 ·{' '}
                  {axes.composition_geometry === 'sacred_symmetry'
                    ? 'NO forced facing RIGHT'
                    : 'Camera & Stance'}
                  )
                  <select
                    className="aetheria-field"
                    value={axes.composition_geometry}
                    onChange={(e) =>
                      setAxes({ ...axes, composition_geometry: e.target.value as CompositionGeometry })
                    }
                  >
                    {COMPOSITION_GEOMETRIES.map((geom) => (
                      <option key={geom} value={geom}>
                        {geom} — {COMPOSITION_GEOMETRY_SPECS[geom].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Silhouette Anchor (Axis 6 ·{' '}
                  {axes.silhouette_anchor === 'winged_majesty' ? 'WINGS ALLOWED' : 'NO WINGS INJECTED'})
                  <select
                    className="aetheria-field"
                    value={axes.silhouette_anchor}
                    onChange={(e) =>
                      setAxes({ ...axes, silhouette_anchor: e.target.value as SilhouetteAnchor })
                    }
                  >
                    {SILHOUETTE_ANCHORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Vibe Tone (Axis 7)
                  <select
                    className="aetheria-field"
                    value={axes.vibe}
                    onChange={(e) => setAxes({ ...axes, vibe: e.target.value as VibeTone })}
                  >
                    {VIBE_TONES.map((v) => (
                      <option key={v} value={v}>
                        {v} — {VIBE_SPECS[v].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Attack Style
                  <select
                    className="aetheria-field"
                    value={attackStyle}
                    onChange={(e) => setAttackStyle(e.target.value as 'melee' | 'ranged')}
                  >
                    <option value="melee">melee</option>
                    <option value="ranged">ranged</option>
                  </select>
                </label>
                <label>
                  Signature Skill Card Name
                  <input className="aetheria-field" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
                </label>
              </div>

              <div>
                <span className="small">
                  <strong>Cultural Motif (Chọn 1 hoặc phối tối đa 2 tag):</strong>{' '}
                  <code>{axes.cultural_motif.join(' + ')}</code>
                </span>
                <div className="sop-filter-bar" role="group" aria-label="Cultural Motif Tags">
                  {CULTURAL_MOTIFS.map((motif) => {
                    const selected = axes.cultural_motif.includes(motif);
                    return (
                      <button
                        key={motif}
                        type="button"
                        aria-pressed={selected}
                        className={`sop-pill ${selected ? 'selected' : ''}`}
                        onClick={() => toggleCulturalMotif(motif)}
                      >
                        {motif} · {CULTURAL_MOTIF_SPECS[motif].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label>
                Creative Seed (Ý tưởng hạt nhân nguyên bản)
                <input className="aetheria-field" value={axes.seed} onChange={(e) => setAxes({ ...axes, seed: e.target.value })} />
              </label>
              <label>
                Skill Card Effect Description
                <input
                  className="aetheria-field"
                  value={skillDescription}
                  onChange={(e) => setSkillDescription(e.target.value)}
                />
              </label>

              <div className="sop-action-row">
                <button type="button" className="aetheria-button" disabled={busy} onClick={() => void handleCompilePrompts()}>
                  Compile 5 Prompts &amp; Draft Blueprint v3.3
                </button>
                {compiled ? (
                  <button
                    type="button"
                    className="aetheria-button secondary"
                    disabled={busy}
                    onClick={() => void handleInitIntake()}
                  >
                    Init Pet Intake (Write JSON & 5 Prompts)
                  </button>
                ) : null}
              </div>

              {compiled ? (
                <div className="sop-compiler-output">
                  <p className="small">
                    <strong>Tier Budget:</strong> {compiled.tierBudgetSummary} ·{' '}
                    <strong>Dynamic Negative:</strong> <code>{compiled.negativePrompt}</code>
                  </p>
                  <div className="sop-filter-bar">
                    {PROMPT_FILES.map((fileKey) => (
                      <button
                        key={fileKey}
                        type="button"
                        className={`sop-pill ${activePromptTab === fileKey ? 'selected' : ''}`}
                        onClick={() => setActivePromptTab(fileKey)}
                      >
                        {fileKey}
                      </button>
                    ))}
                  </div>
                  <pre className="sop-terminal">
                    {compiled.prompts[activePromptTab] ??
                      '(null — Tier S+ locked to fixed_legendary; evolution prompt omitted per SOP Law 3)'}
                  </pre>
                </div>
              ) : null}
            </section>
          ) : null}

          {activeTab === 'intake' ? (
            <section className="aetheria-card">
              <h2>Tab 2 · 2-Pass Raw Intake & Visual/Web-Audio QC</h2>
              <p className="small muted">
                SOP Laws 2, 5, 6 & 10: Raw binaries upload to R2 <code>intake/pet/&lt;id&gt;/</code> and cache locally
                under <code>.asset-cache/</code> (never committed). No <code>spawn</code> audio slot exists.
              </p>

              <div className="sop-two-col">
                <div>
                  <h3>Visual Intake Slots</h3>
                  {IMAGE_SLOTS.map((slot) => (
                    <label key={slot}>
                      {slot} {pendingRaw[slot] ? `(ready: ${pendingRaw[slot].fileName})` : ''}
                      <input
                        type="file"
                        accept="image/*"
                        className="aetheria-field"
                        onChange={(e) => void handleSelectRawFile(slot, e.target.files?.[0] ?? null)}
                      />
                    </label>
                  ))}

                  <h3>Audio Intake Slots (4 Battle States + Skill SFX · NO Spawn)</h3>
                  {AUDIO_SLOTS.map((slot) => (
                    <div key={slot} className="sop-audio-row">
                      <label>
                        {slot} (-14 LUFS target)
                        <input
                          type="file"
                          accept="audio/*"
                          className="aetheria-field"
                          onChange={(e) => void handleSelectRawFile(slot, e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <button
                        type="button"
                        className="aetheria-button secondary"
                        onClick={() => playWebAudioSlot(slot)}
                      >
                        Play Web Audio QC
                      </button>
                      <span className="small muted">
                        {audioMetrics[slot] ? `${audioMetrics[slot].durationSec}s` : 'no audio loaded'}
                      </span>
                    </div>
                  ))}
                </div>

                <div>
                  <h3>Live Dark Arena Preview (#0B0A18 · Additive Back Aura)</h3>
                  <div className="sop-arena-pair">
                    <div>
                      <p className="small muted">Board Portrait (128px)</p>
                      <div className="sop-arena-box size-128">
                        {auraPreviewUrl ? (
                          <img src={auraPreviewUrl} alt="Back Aura 128px" className="sop-aura-layer" />
                        ) : null}
                        {corePreviewUrl ? (
                          <img src={corePreviewUrl} alt="Core Body 128px" className="sop-core-layer" />
                        ) : (
                          <div className="sop-silhouette-fallback">{blueprint?.pet.name ?? 'Pet'}</div>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="small muted">Combat Scale (200px)</p>
                      <div className="sop-arena-box size-200">
                        {auraPreviewUrl ? (
                          <img src={auraPreviewUrl} alt="Back Aura 200px" className="sop-aura-layer" />
                        ) : null}
                        {corePreviewUrl ? (
                          <img src={corePreviewUrl} alt="Core Body 200px" className="sop-core-layer" />
                        ) : (
                          <div className="sop-silhouette-fallback">{blueprint?.pet.name ?? 'Pet'}</div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="sop-action-row">
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || !blueprint}
                      onClick={() => void handleSaveIntakeFiles(true)}
                    >
                      Save Raw Files to R2 & Repo (.asset-cache + blueprint.json)
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {activeTab === 'blueprint' ? (
            <section className="aetheria-card">
              <h2>Tab 3 · Blueprint v3.3 Editor (Registry-Locked)</h2>
              {!blueprint ? (
                <p className="muted">Select an existing Pet or compile one in Tab 1 first.</p>
              ) : (
                <>
                  <div className="sop-metrics-row">
                    <span className={`sample-status ${blueprintCheck?.valid ? 'fresh' : 'stale'}`}>
                      {blueprintCheck?.valid ? `Blueprint ${blueprint.schema_version} Valid` : 'Schema Error'}
                    </span>
                    <span className="sample-status fresh">
                      progression_type: {blueprint.pet.progression_type} (SOP Law 3 locked)
                    </span>
                    <span className="sample-status fresh">
                      battle_entry: {blueprint.choreography.battle_entry} (SOP Law 2 locked)
                    </span>
                  </div>
                  {blueprintCheck && !blueprintCheck.valid ? (
                    <p className="small sop-blocked-text">{blueprintCheck.errors.join('; ')}</p>
                  ) : null}

                  <div className="sop-form-grid">
                    <label>
                      Motion Rig (Registry)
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
                      Base HP
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.hp}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: { ...blueprint.pet.base_stats, hp: Number(e.target.value) || 0 },
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Base ATK
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.atk}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: { ...blueprint.pet.base_stats, atk: Number(e.target.value) || 0 },
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Base DEF
                      <input
                        type="number"
                        className="aetheria-field"
                        value={blueprint.pet.base_stats.def}
                        onChange={(e) =>
                          setBlueprint({
                            ...blueprint,
                            pet: {
                              ...blueprint.pet,
                              base_stats: { ...blueprint.pet.base_stats, def: Number(e.target.value) || 0 },
                            },
                          })
                        }
                      />
                    </label>
                  </div>

                  <h3>Extracted Asset Dependencies</h3>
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

                  <button
                    type="button"
                    className="aetheria-button"
                    disabled={busy || !blueprintCheck?.valid}
                    onClick={() => void handleSaveIntakeFiles(false)}
                  >
                    Save Blueprint {blueprint.schema_version}
                  </button>
                </>
              )}
            </section>
          ) : null}

          {activeTab === 'publish' ? (
            <section className="aetheria-card">
              <h2>Tab 4 · Local Build (Steps 0–7), 7-State Sandbox & Publish to R2</h2>
              <div className="sop-two-col">
                <div>
                  <h3>Local Pipeline Build & Headless Balance Sim</h3>
                  <div className="sop-form-grid">
                    <label>
                      Headless Sim Matches (&ge; 20 required)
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
                      Allow placeholder runtime sprite when raw PNG not uploaded yet
                    </label>
                  </div>
                  <button
                    type="button"
                    className="aetheria-button"
                    disabled={busy || !blueprint}
                    onClick={() => void handleRunLocalBuild()}
                  >
                    Run Local Build (Steps 0–7)
                  </button>
                  {buildLogs.length > 0 ? <pre className="sop-terminal">{buildLogs.join('\n')}</pre> : null}

                  <h3>Publish Pet Bundle to R2 (Immutable)</h3>
                  <div className="sop-metrics-row">
                    <span className={`sample-status ${qaValidated ? 'fresh' : 'stale'}`}>
                      Schema & Runtime QA: {qaValidated ? 'PASS' : 'PENDING'}
                    </span>
                    <span className={`sample-status ${qaSimMatches >= 20 && qaSimCrashes === 0 ? 'fresh' : 'stale'}`}>
                      Balance Sim: {qaSimMatches} matches / {qaSimCrashes} crash
                    </span>
                  </div>
                  <label className="sop-inline-label">
                    <input
                      type="checkbox"
                      checked={qcChecked}
                      onChange={(e) => setQcChecked(e.target.checked)}
                    />
                    Operator QC Sign-off: visual 128px/200px clean, audio -14 LUFS clean, 7-state sandbox verified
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
                      Dry-run (local manifest)
                    </label>
                    <button
                      type="button"
                      className="aetheria-button"
                      disabled={busy || !canPublish}
                      onClick={() => void handlePublishPetBundle()}
                    >
                      Publish Pet Bundle to R2
                    </button>
                  </div>
                </div>

                <div>
                  <h3>Pet Sandbox (7 States · Strictly NO Spawn per SOP Law 2)</h3>
                  <div className={`sop-arena-box size-200 sandbox-state-${sandboxState}`}>
                    {auraPreviewUrl ? (
                      <img src={auraPreviewUrl} alt="Sandbox Aura" className="sop-aura-layer" />
                    ) : null}
                    {corePreviewUrl ? (
                      <img src={corePreviewUrl} alt="Sandbox Sprite" className="sop-core-layer" />
                    ) : (
                      <div className="sop-silhouette-fallback">
                        {blueprint?.pet.name ?? 'Pet'} [{sandboxState}]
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
    </main>
  );
}
