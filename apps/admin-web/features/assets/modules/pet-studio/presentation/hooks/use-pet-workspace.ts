'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  validatePetBlueprintV33,
  type CulturalMotif,
  type EngineCapabilities,
  type MotionRig,
  type PetBlueprintV33,
} from '@aetheria/asset-manifest-core';
import {
  DEFAULT_TRAIT_REGISTRY,
  generateRandomMutation,
  getAnchorFormsForSilhouette,
  randomizeTraitBundle,
  type CompiledPromptBundle,
  type PetDesignAxes,
  type PetDesignTraitsSelection,
  type PetTraitRegistry,
  type SilhouetteAnchor,
  type TraitCategory,
  type TraitEntry,
} from '@aetheria/pet-prompt-compiler';
import type { RigDraftBundle } from '@aetheria/pet-layer-rig';
import { useAdminSession } from '../../../../../operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../../operations/modules/shell/presentation/admin-query-cache';
import type { AdminAssetMode } from '../../../../../../server/asset-mode';
import type {
  LocalAssetSummary,
  LocalOverviewResult,
  RawUploadEntry,
} from '../../../../../../server/local-studio';
import { FANTASY_PRESETS, type QuickFantasyPreset } from '../constants';
import {
  DEFAULT_PET_DRAFT,
  applyDraftConceptToBlueprint,
  buildAutoSyncedSeed,
  compileDraftSafe,
  getDraftSignature,
  hydratePetDraftFromBlueprint,
  type PetDraftState,
} from '../helpers/pet-draft';
import { catalogPetDraft, studioRankAndForm, type PokiwarStudioPet } from '../helpers/pokiwar-catalog';

type DraftAction =
  | { type: 'SET_AXES'; patch: Partial<PetDesignAxes>; traitRegistry?: PetTraitRegistry }
  | { type: 'SET_TRAIT'; category: TraitCategory; traitId: string | undefined; traitRegistry?: PetTraitRegistry }
  | { type: 'SET_TRAITS_BATCH'; traits: PetDesignTraitsSelection | undefined; traitRegistry?: PetTraitRegistry }
  | { type: 'SET_META'; patch: Partial<Pick<PetDraftState, 'petId' | 'petName' | 'attackStyle' | 'skillName' | 'skillDescription'>> }
  | { type: 'APPLY_PRESET'; preset: QuickFantasyPreset; wingBlocked: boolean }
  | { type: 'APPLY_MUTATION'; mutation: ReturnType<typeof generateRandomMutation> }
  | { type: 'HYDRATE_PET'; blueprint: PetBlueprintV33; assetKey: string }
  | { type: 'LOAD_CATALOG'; pet: PokiwarStudioPet; blueprint?: PetBlueprintV33 }
  | {
      type: 'APPLY_DECONSTRUCTED';
      axes: PetDesignAxes;
      petId?: string;
      petName?: string;
      attackStyle?: 'melee' | 'ranged';
    };

function petDraftReducer(state: PetDraftState, action: DraftAction): PetDraftState {
  switch (action.type) {
    case 'SET_AXES': {
      const merged: PetDesignAxes = { ...state.axes, ...action.patch };
      if (action.patch.silhouette_anchor !== undefined && action.patch.anchor_form === undefined) {
        const validForms = getAnchorFormsForSilhouette(action.patch.silhouette_anchor);
        if (merged.anchor_form && !validForms.includes(merged.anchor_form)) {
          merged.anchor_form = undefined;
        }
      }

      let nextSeed = merged.seed;
      let nextSeedAutoSynced = state.seedAutoSynced;
      let nextActivePresetId = state.activePresetId;

      if (action.patch.seed !== undefined) {
        nextSeedAutoSynced = false;
        nextActivePresetId = null;
      } else if (state.seedAutoSynced) {
        nextSeed = buildAutoSyncedSeed(merged, action.traitRegistry);
      } else if (action.patch.silhouette_anchor !== undefined && state.activePresetId) {
        const preset = FANTASY_PRESETS.find((p) => p.id === state.activePresetId);
        if (preset) {
          nextSeed =
            action.patch.silhouette_anchor === 'winged_majesty'
              ? preset.axes.seed
              : (preset.seedWithoutWings ?? preset.axes.seed);
        }
      }

      return {
        ...state,
        axes: { ...merged, seed: nextSeed },
        seedAutoSynced: nextSeedAutoSynced,
        activePresetId: nextActivePresetId,
      };
    }
    case 'SET_TRAIT': {
      const nextTraits: PetDesignTraitsSelection = { ...(state.axes.traits ?? {}) };
      if (action.traitId) {
        nextTraits[action.category] = action.traitId;
      } else {
        delete nextTraits[action.category];
      }
      const nextAxes: PetDesignAxes = {
        ...state.axes,
        traits: Object.keys(nextTraits).length > 0 ? nextTraits : undefined,
      };
      const nextSeed = state.seedAutoSynced
        ? buildAutoSyncedSeed(nextAxes, action.traitRegistry)
        : nextAxes.seed;
      return {
        ...state,
        axes: { ...nextAxes, seed: nextSeed },
      };
    }
    case 'SET_TRAITS_BATCH': {
      const nextAxes: PetDesignAxes = {
        ...state.axes,
        traits:
          action.traits && Object.keys(action.traits).length > 0 ? action.traits : undefined,
      };
      const nextSeed = state.seedAutoSynced
        ? buildAutoSyncedSeed(nextAxes, action.traitRegistry)
        : nextAxes.seed;
      return {
        ...state,
        axes: { ...nextAxes, seed: nextSeed },
      };
    }
    case 'SET_META':
      return { ...state, ...action.patch };
    case 'APPLY_PRESET': {
      const { preset, wingBlocked } = action;
      const safeAnchor: SilhouetteAnchor = wingBlocked
        ? 'flowing_ribbons_tails'
        : preset.axes.silhouette_anchor;
      const safeAnchorForm = wingBlocked ? 'ribbons_s_curve' : preset.axes.anchor_form;
      const safeTraits =
        wingBlocked && preset.axes.traits
          ? {
              ...preset.axes.traits,
              ...(preset.axes.traits.back_structure?.startsWith('wings_')
                ? { back_structure: 'giant_crescent_moon_arch' }
                : {}),
            }
          : preset.axes.traits;
      const nextSeed =
        wingBlocked && preset.seedWithoutWings ? preset.seedWithoutWings : preset.axes.seed;
      return {
        axes: {
          ...preset.axes,
          silhouette_anchor: safeAnchor,
          anchor_form: safeAnchorForm,
          ...(safeTraits ? { traits: safeTraits } : {}),
          seed: nextSeed,
        },
        petId: preset.petId,
        petName: preset.petName,
        attackStyle: preset.attackStyle,
        skillName: preset.skillName,
        skillDescription: preset.skillDescription,
        seedAutoSynced: false,
        activePresetId: preset.id,
      };
    }
    case 'APPLY_MUTATION': {
      const { mutation } = action;
      return {
        axes: mutation.axes,
        petId: mutation.suggestedPetId,
        petName: mutation.suggestedPetName,
        attackStyle: mutation.attackStyle,
        skillName: mutation.skillName,
        skillDescription: mutation.skillDescription,
        seedAutoSynced: true,
        activePresetId: null,
      };
    }
    case 'HYDRATE_PET':
      return hydratePetDraftFromBlueprint(action.blueprint, action.assetKey);
    case 'LOAD_CATALOG':
      return catalogPetDraft(action.pet, action.blueprint && hydratePetDraftFromBlueprint(action.blueprint, action.pet.id));
    case 'APPLY_DECONSTRUCTED':
      return {
        ...state,
        axes: action.axes,
        petId: action.petId ?? state.petId,
        petName: action.petName ?? state.petName,
        attackStyle: action.attackStyle ?? state.attackStyle,
        seedAutoSynced: false,
        activePresetId: null,
      };
  }
}

interface CachedPetWorkspace {
  overview: LocalOverviewResult;
  registries: EngineCapabilities;
  traits: PetTraitRegistry;
}

export function usePetWorkspace({
  mode,
  initialPetKey,
  onClearPendingRaw,
  getPendingRawList,
}: {
  mode: AdminAssetMode;
  initialPetKey?: string;
  onClearPendingRaw: () => void;
  getPendingRawList: () => Array<RawUploadEntry & { dataUrl: string }>;
}) {
  const { session, adminFetch, setNotice } = useAdminSession();

  const initialCache = mode === 'local' ? getAdminCache<CachedPetWorkspace>('pet-workspace-local') : undefined;
  const initialCachedTarget = (() => {
    if (!initialCache) return null;
    const pets = initialCache.overview.assets.filter((a) => a.asset_type === 'pet');
    return pets.find((p) => p.asset_key === (initialPetKey ?? '')) ?? pets[0] ?? null;
  })();

  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<LocalOverviewResult | null>(
    () => initialCache?.overview ?? null,
  );
  const [registries, setRegistries] = useState<EngineCapabilities | null>(
    () => initialCache?.registries ?? null,
  );
  const [traitRegistry, setTraitRegistry] = useState<PetTraitRegistry>(
    () => initialCache?.traits ?? DEFAULT_TRAIT_REGISTRY,
  );
  const [selectedPetKey, setSelectedPetKey] = useState<string>(
    () => initialCachedTarget?.asset_key ?? initialPetKey ?? '',
  );
  const [blueprint, setBlueprint] = useState<PetBlueprintV33 | null>(
    () => initialCachedTarget?.blueprint ?? null,
  );
  const [catalogPet, setCatalogPet] = useState<PokiwarStudioPet | null>(null);
  const [draft, dispatch] = useReducer(
    petDraftReducer,
    initialCachedTarget?.blueprint
      ? hydratePetDraftFromBlueprint(initialCachedTarget.blueprint, initialCachedTarget.asset_key)
      : DEFAULT_PET_DRAFT,
  );
  const [apiVerification, setApiVerification] = useState<{
    signature: string;
    bundle: CompiledPromptBundle;
  } | null>(null);
  const [buildLogs, setBuildLogs] = useState<string[]>([]);

  const selectedPetKeyRef = useRef<string>(initialCachedTarget?.asset_key ?? initialPetKey ?? '');
  const hydratedFromCacheRef = useRef<boolean>(Boolean(initialCachedTarget?.blueprint));
  const loadedScopeRef = useRef<string | null>(null);

  const updateSelectedPetKey = useCallback((nextKey: string) => {
    selectedPetKeyRef.current = nextKey;
    setSelectedPetKey(nextKey);
  }, []);

  // Bug 1 Fix: loadWorkspace no longer depends on selectedPetKey, preventing double-fetch & reload loops.
  const loadWorkspace = useCallback(
    async (preferredKey?: string, silent = false) => {
      if (mode !== 'local' || !session) return;
      if (!silent) setBusy(true);
      try {
        const response=await adminFetch('/api/admin/assets/local-overview?scope=pets');
        const result=await response.json() as {overview:LocalOverviewResult;registries:EngineCapabilities;traits:PetTraitRegistry;message?:string};
        if(!response.ok)throw Error(result.message??'Không tải được dữ liệu workspace');
        const ovJson=result.overview;
        setAdminCache<CachedPetWorkspace>('pet-workspace-local', {
          overview: ovJson,
          registries: result.registries,
          traits: result.traits,
        });
        setOverview(ovJson);
        setRegistries(result.registries);
        setTraitRegistry(result.traits);
        const pets = ovJson.assets.filter((a) => a.asset_type === 'pet');
        const lookupKey = preferredKey ?? selectedPetKeyRef.current;
        const target = pets.find((p) => p.asset_key === lookupKey) ?? pets[0] ?? null;
        if (target?.blueprint && (!silent || !hydratedFromCacheRef.current)) {
          updateSelectedPetKey(target.asset_key);
          dispatch({
            type: 'HYDRATE_PET',
            blueprint: target.blueprint,
            assetKey: target.asset_key,
          });
          setBlueprint(target.blueprint);
          hydratedFromCacheRef.current = true;
        }
        if (!silent) {
          setNotice(`Sẵn sàng — Đã nạp ${pets.length} hồ sơ Pet từ assets/intake/pet/.`);
        }
      } catch (err) {
        if (!silent) {
          setNotice(err instanceof Error ? err.message : 'Không thể tải Pet Studio');
        }
      } finally {
        if (!silent) setBusy(false);
      }
    },
    [adminFetch, mode, session, setNotice, updateSelectedPetKey],
  );

  useEffect(() => {
    if (mode !== 'local' || !session) return;
    const scopeKey = `${mode}:${session.subject}`;
    if (loadedScopeRef.current === scopeKey) return;
    loadedScopeRef.current = scopeKey;
    void loadWorkspace(initialPetKey, Boolean(getAdminCache<CachedPetWorkspace>('pet-workspace-local')));
  }, [mode, session, initialPetKey, loadWorkspace]);

  const localPets = useMemo(
    () => (overview?.assets ?? []).filter((a) => a.asset_type === 'pet'),
    [overview],
  );

  const selectedPetSummary: LocalAssetSummary | null = useMemo(
    () => localPets.find((p) => p.asset_key === selectedPetKey) ?? null,
    [localPets, selectedPetKey],
  );

  // Bug 2 Fix: Single compilation source with surfaced errors, real timestamps, and exact signature validation.
  const draftSignature = useMemo(() => getDraftSignature(draft), [draft]);
  const compileResult = useMemo(
    () => compileDraftSafe(draft, undefined, traitRegistry),
    [draft, traitRegistry],
  );
  const displayedCompiled =
    apiVerification?.signature === draftSignature ? apiVerification.bundle : compileResult.bundle;
  const compileError = compileResult.error;

  const updateAxes = useCallback(
    (patch: Partial<PetDesignAxes>) => {
      dispatch({ type: 'SET_AXES', patch, traitRegistry });
    },
    [traitRegistry],
  );

  const updateTrait = useCallback(
    (category: TraitCategory, traitId: string | undefined) => {
      dispatch({ type: 'SET_TRAIT', category, traitId, traitRegistry });
    },
    [traitRegistry],
  );

  const randomizeTraits = useCallback(() => {
    const ratio = overview?.wing_quota?.ratioPercent ?? 0;
    const bundle = randomizeTraitBundle(traitRegistry, ratio < 25);
    dispatch({ type: 'SET_TRAITS_BATCH', traits: bundle, traitRegistry });
    setNotice(
      `Đã phối ngẫu nhiên 12 nhóm Trait mới (${ratio >= 25 ? 'tự khóa không cánh do Wing Quota >= 25%' : 'bao gồm cả cánh nếu quay trúng'}).`,
    );
  }, [overview?.wing_quota?.ratioPercent, setNotice, traitRegistry]);

  const clearAllTraits = useCallback(() => {
    dispatch({ type: 'SET_TRAITS_BATCH', traits: undefined, traitRegistry });
    setNotice('Đã đặt toàn bộ 12 nhóm Trait về chế độ Tự động theo trục chính.');
  }, [setNotice, traitRegistry]);

  const saveCustomTrait = useCallback(
    async (category: TraitCategory, entry: TraitEntry): Promise<boolean> => {
      if (!session) return false;
      setBusy(true);
      try {
        const res = await adminFetch('/api/admin/pet-studio/traits', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ category, trait: entry }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          saved?: TraitEntry;
          registry?: PetTraitRegistry;
          message?: string;
        };
        if (!res.ok || !data.registry || !data.saved) {
          throw new Error(data.message ?? 'Không thể lưu Trait mới vào Registry');
        }
        setTraitRegistry(data.registry);
        dispatch({ type: 'SET_TRAIT', category, traitId: data.saved.id, traitRegistry: data.registry });
        setNotice(`Đã lưu & áp dụng Trait "${data.saved.label}" (${data.saved.id}) vào pet-design-traits.json.`);
        return true;
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Lưu Trait mới thất bại');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [session, setNotice],
  );

  const applyPreset = useCallback(
    (preset: QuickFantasyPreset) => {
      const quotaRatio = overview?.wing_quota?.ratioPercent ?? 0;
      const wingBlocked =
        preset.axes.silhouette_anchor === 'winged_majesty' && quotaRatio >= 25;
      dispatch({ type: 'APPLY_PRESET', preset, wingBlocked });
      setNotice(
        `Đã nạp mẫu "${preset.label}"${
          wingBlocked
            ? ' (tự chuyển sang dải lụa/hoa văn flowing_ribbons_tails + cập nhật seed sạch NO WINGS do Wing Quota >= 25%)'
            : ''
        }. Prompt đã tự động cập nhật ở cột phải!`,
      );
    },
    [overview?.wing_quota?.ratioPercent, setNotice],
  );

  const toggleCulturalMotif = useCallback(
    (motif: CulturalMotif) => {
      const current = draft.axes.cultural_motif;
      if (current.includes(motif)) {
        if (current.length <= 1) {
          setNotice('Bắt buộc giữ ít nhất 1 Cultural Motif.');
          return;
        }
        dispatch({
          type: 'SET_AXES',
          patch: { cultural_motif: current.filter((m) => m !== motif) },
        });
        return;
      }
      if (current.length >= 2) {
        dispatch({
          type: 'SET_AXES',
          patch: { cultural_motif: [current[1], motif] },
        });
        setNotice('Đã xoay sang cặp 2 Cultural Motif mới nhất.');
        return;
      }
      dispatch({
        type: 'SET_AXES',
        patch: { cultural_motif: [...current, motif] },
      });
    },
    [draft.axes.cultural_motif, setNotice],
  );

  const handleRandomMutation = useCallback(() => {
    const ratio = overview?.wing_quota?.ratioPercent ?? 0;
    const mutation = generateRandomMutation(ratio, Math.random, traitRegistry);
    dispatch({ type: 'APPLY_MUTATION', mutation });
    setNotice(`Đột biến ngẫu nhiên: ${mutation.mutationRationale}`);
  }, [overview?.wing_quota?.ratioPercent, setNotice, traitRegistry]);

  // Switching pets uses in-memory `localPets` directly — zero extra network fetches.
  const selectExistingPet = useCallback(
    (key: string) => {
      setCatalogPet(null);
      updateSelectedPetKey(key);
      if (!key) {
        setBlueprint(null);
        onClearPendingRaw();
        setNotice('Chế độ thiết kế Pet mới từ Tab 1.');
        return;
      }
      const match = localPets.find((p) => p.asset_key === key);
      if (match?.blueprint) {
        dispatch({
          type: 'HYDRATE_PET',
          blueprint: match.blueprint,
          assetKey: match.asset_key,
        });
        setBlueprint(match.blueprint);
        onClearPendingRaw();
        setNotice(`Đã chuyển sang Pet ${match.blueprint.pet.name} (${match.asset_key}).`);
      }
    },
    [localPets, onClearPendingRaw, setNotice, updateSelectedPetKey],
  );

  function selectCatalogPet(pet: PokiwarStudioPet) {
    const existing = localPets.find(({ asset_key }) => asset_key === pet.id)?.blueprint;
    const { rank, form } = studioRankAndForm(pet);
    const canonical = existing ? {
      ...existing,
      pet: {
        ...existing.pet,
        id: pet.id,
        name: pet.name,
        element: pet.element,
        tier: rank,
        rank,
        form,
        progression_type: 'evolvable' as const,
        evolution: form === 3 ? null : existing.pet.evolution,
        ...(existing.pet.design_axes
          ? { design_axes: { ...existing.pet.design_axes, tier: rank, rank, form, element: pet.element } }
          : {}),
      },
    } : undefined;
    setCatalogPet(pet);
    updateSelectedPetKey(pet.id);
    setBlueprint(canonical ?? null);
    dispatch({ type: 'LOAD_CATALOG', pet, blueprint: canonical });
    setApiVerification(null);
    setBuildLogs([]);
    onClearPendingRaw();
    setNotice(`Đã nạp ${pet.name} (${pet.id}) từ Catalog Pokiwar.`);
  }

  const handleCompileViaApi = useCallback(async (): Promise<CompiledPromptBundle | null> => {
    if (!session) return null;
    setBusy(true);
    try {
      const res = await adminFetch('/api/admin/pet-studio/compile', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          axes: draft.axes,
          options: {
            petId: draft.petId.trim() || undefined,
            petName: draft.petName.trim() || undefined,
            attackStyle: draft.attackStyle,
            skillName: draft.skillName.trim() || undefined,
            skillDescription: draft.skillDescription.trim() || undefined,
          },
        }),
      });
      const data = (await res.json()) as CompiledPromptBundle & { message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Biên dịch prompt qua API thất bại');
      setApiVerification({ signature: draftSignature, bundle: data });
      dispatch({ type: 'SET_META', patch: { petId: data.petId } });
      setBlueprint((current) =>
        draft.axes.concept_brief || current?.pet.design_axes?.concept_brief
          ? applyDraftConceptToBlueprint(current, data.blueprintDraft)
          : data.blueprintDraft,
      );
      setNotice(
        `Đã xác thực API thành công cho ${data.petId} (${data.progressionType}, NO WINGS=${!data.hasWings}).`,
      );
      return data;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Compile failed');
      return null;
    } finally {
      setBusy(false);
    }
  }, [draft, draftSignature, session, setNotice]);

  const handleInitIntake = useCallback(async () => {
    if (!session) return;
    const bundle = displayedCompiled ?? (await handleCompileViaApi());
    if (!bundle) return;
    const targetBlueprint = applyDraftConceptToBlueprint(blueprint, bundle.blueprintDraft);
    setBusy(true);
    try {
      const res = await adminFetch(`/api/admin/assets/pet/${encodeURIComponent(bundle.petId)}/intake`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          blueprint: targetBlueprint,
          prompts: bundle.prompts,
        }),
      });
      const data = (await res.json()) as { saved_files?: string[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Khởi tạo Intake thất bại');
      updateSelectedPetKey(bundle.petId);
      setBlueprint(targetBlueprint);
      setNotice(
        `Đã lưu hồ sơ Intake vào assets/intake/pet/${bundle.petId}/ (${data.saved_files?.length ?? 0} files). Chuyển sang Bước 2 để nạp ảnh & âm thanh!`,
      );
      await loadWorkspace(bundle.petId);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Init intake failed');
    } finally {
      setBusy(false);
    }
  }, [
    blueprint,
    displayedCompiled,
    handleCompileViaApi,
    loadWorkspace,
    session,
    setNotice,
    updateSelectedPetKey,
  ]);

  const handleSaveIntakeFiles = useCallback(
    async (includeRaw: boolean, rigBundle?: RigDraftBundle) => {
      if (!session) return;
      const targetBlueprint = displayedCompiled && (!blueprint || blueprint.pet.id === displayedCompiled.petId)
        ? applyDraftConceptToBlueprint(blueprint, displayedCompiled.blueprintDraft)
        : blueprint;
      if (!targetBlueprint) {
        setNotice('Hãy chọn hoặc biên dịch 1 Pet ở Bước 1 trước.');
        return;
      }
      const targetId = targetBlueprint.pet.id;
      setBusy(true);
      try {
        const rawFiles = includeRaw
          ? getPendingRawList().map(({ slot, fileName, contentBase64, contentType }) => ({
              slot,
              fileName,
              contentBase64,
              contentType,
            }))
          : [];
        const res = await adminFetch(`/api/admin/assets/pet/${encodeURIComponent(targetId)}/intake`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ blueprint: targetBlueprint, rawFiles, rigBundle }),
        });
        const data = (await res.json()) as {
          saved_files?: string[];
          uploaded_r2_keys?: string[];
          message?: string;
        };
        if (!res.ok) throw new Error(data.message ?? 'Lưu file thất bại');
        if (includeRaw) onClearPendingRaw();
        setNotice(
          `Đã lưu ${targetId} (${data.saved_files?.length ?? 0} file local, R2 uploads=${data.uploaded_r2_keys?.length ?? 0})`,
        );
        await loadWorkspace(targetId);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Save failed');
      } finally {
        setBusy(false);
      }
    },
    [
      blueprint,
      displayedCompiled,
      getPendingRawList,
      loadWorkspace,
      onClearPendingRaw,
      session,
      setNotice,
    ],
  );

  const handleRunLocalBuild = useCallback(
    async (allowMissingRaw: boolean, simMatches: number) => {
      if (!session) return;
      const key = blueprint?.pet.id || selectedPetKey;
      if (!key) return;
      setBusy(true);
      setBuildLogs([`Bắt đầu Build Bước 0–7 cho pet:${key}...`]);
      try {
        const res = await adminFetch(`/api/admin/assets/pet/${encodeURIComponent(key)}/build`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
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
        await loadWorkspace(key);
      } catch (err) {
        setBuildLogs((prev) => [
          ...prev,
          `FAILED: ${err instanceof Error ? err.message : String(err)}`,
        ]);
      } finally {
        setBusy(false);
      }
    },
    [blueprint?.pet.id, loadWorkspace, selectedPetKey, session],
  );

  const handlePublishPetBundle = useCallback(
    async (semver: string, dryRun: boolean) => {
      if (!session) return;
      const key = blueprint?.pet.id || selectedPetKey;
      if (!key) return;
      setBusy(true);
      try {
        const res = await adminFetch(`/api/admin/assets/pet/${encodeURIComponent(key)}/publish`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ semver, dryRun }),
        });
        const data = (await res.json()) as {
          version?: string;
          r2Prefix?: string;
          message?: string;
        };
        if (!res.ok) throw new Error(data.message ?? 'Publish failed');
        setNotice(
          `Đã Publish Pet Bundle ${data.version ?? semver} -> ${data.r2Prefix ?? 'local'}${dryRun ? ' (dry-run)' : ''}`,
        );
        await loadWorkspace(key);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Publish failed');
      } finally {
        setBusy(false);
      }
    },
    [blueprint?.pet.id, loadWorkspace, selectedPetKey, session, setNotice],
  );

  const blueprintCheck = useMemo(
    () => (blueprint ? validatePetBlueprintV33(blueprint) : null),
    [blueprint],
  );

  const updateBlueprintMotionRig = useCallback((nextMotion: string, validRigs: readonly string[]) => {
    setBlueprint((prev) => {
      if (!prev) return prev;
      const isRig = validRigs.includes(nextMotion);
      return {
        ...prev,
        pet: isRig
          ? {
              ...prev.pet,
              design_axes: {
                ...prev.pet.design_axes,
                motion_rig: nextMotion as MotionRig,
              },
            }
          : prev.pet,
        choreography: {
          ...prev.choreography,
          ...(isRig ? { motion_rig: nextMotion as MotionRig } : {}),
          motion_preset: nextMotion,
        },
      };
    });
  }, []);

  const updateBlueprintStat = useCallback((stat: 'hp' | 'atk' | 'def', value: number) => {
    setBlueprint((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pet: {
          ...prev.pet,
          base_stats: {
            ...prev.pet.base_stats,
            [stat]: value,
          },
        },
      };
    });
  }, []);

  return {
    busy,
    setBusy,
    overview,
    registries,
    traitRegistry,
    localPets,
    catalogPet,
    selectedPetKey,
    selectedPetSummary,
    blueprint,
    blueprintCheck,
    draft,
    displayedCompiled,
    compileError,
    buildLogs,
    dispatch,
    updateAxes,
    updateTrait,
    randomizeTraits,
    clearAllTraits,
    saveCustomTrait,
    applyPreset,
    toggleCulturalMotif,
    handleRandomMutation,
    selectExistingPet,
    selectCatalogPet,
    handleCompileViaApi,
    handleInitIntake,
    handleSaveIntakeFiles,
    handleRunLocalBuild,
    handlePublishPetBundle,
    updateBlueprintMotionRig,
    updateBlueprintStat,
  };
}
