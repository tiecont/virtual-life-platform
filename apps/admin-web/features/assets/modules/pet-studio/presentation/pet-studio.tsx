'use client';

import Link from 'next/link';
import { useState,useEffect } from 'react';
import { ELEMENT_SPECS } from '@aetheria/pet-prompt-compiler';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import ConceptTab from './components/concept-tab';
import LayerRigTools from './components/layer-rig-tools';
import PokiwarCatalogSelect from './components/pokiwar-catalog-select';
import { STUDIO_STEPS, type StudioTab } from './constants';
import { useAudioIntakePreview } from './hooks/use-audio-intake-preview';
import { usePetWorkspace } from './hooks/use-pet-workspace';
import type { PokiwarStudioPet } from './helpers/pokiwar-catalog';

import BlueprintTab from './components/blueprint-tab';
import IntakeTab from './components/intake-tab';
import PublishTab from './components/publish-tab';

export default function PetStudio({
  mode,
  initialPetKey,
}: {
  mode: AdminAssetMode;
  initialPetKey?: string;
}) {
  const { adminFetch, setNotice } = useAdminSession();
  const [catalogPets,setCatalogPets]=useState<PokiwarStudioPet[]>([]);
  useEffect(()=>{
    if(mode!=='local')return;
    const controller=new AbortController();
    // Skip requests cancelled by a remount before the workspace settles.
    const timer = window.setTimeout(()=>void adminFetch('/api/admin/pokiwar',{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error('Catalog unavailable');
      const {body}=await response.json();
      const {pets_file,cards_file,loadouts_file}=body.catalog;
      const loadouts = (loadouts_file?.loadouts ?? []) as Array<{ pet_id: string; ultimate_card_id?: string | null }>;
      setCatalogPets(pets_file.pets.map((pet:PokiwarStudioPet)=>{
        const loadout = loadouts.find((l) => l.pet_id === pet.id);
        return {...pet,ultimate:cards_file.cards.find((c:NonNullable<PokiwarStudioPet['ultimate']>)=>c.id===loadout?.ultimate_card_id || c.owner_pet_id===pet.id)};
      }));
    }).catch(()=>{if(!controller.signal.aborted)setNotice('Không tải được catalog từ PostgreSQL.')}),0);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[adminFetch,mode,setNotice]);
  const [activeTab, setActiveTab] = useState<StudioTab>('concept');

  const audioIntake = useAudioIntakePreview();
  const workspace = usePetWorkspace({
    mode,
    initialPetKey,
    onClearPendingRaw: audioIntake.clearPendingRaw,
    getPendingRawList: audioIntake.getPendingRawList,
  });

  const {
    busy,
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
  } = workspace;

  const wingQuota = overview?.wing_quota;
  const wingRatioPercent = wingQuota?.ratioPercent ?? 0;
  const corePreviewUrl = audioIntake.pendingRaw.core_body_raw?.dataUrl ?? '';
  const auraPreviewUrl = audioIntake.pendingRaw.back_aura_raw?.dataUrl ?? '';
  const petDisplayName = catalogPet?.name ?? blueprint?.pet.name ?? draft.petName;

  function isStepDone(stepId: StudioTab): boolean {
    if (stepId === 'concept') return Boolean(displayedCompiled && !compileError);
    if (stepId === 'intake') {
      return Boolean(
        selectedPetSummary && Object.keys(selectedPetSummary.intake_files ?? {}).length > 0,
      );
    }
    if (stepId === 'blueprint') return Boolean(blueprintCheck?.valid);
    return Boolean(
      selectedPetSummary?.qa_report?.validated &&
        Number(selectedPetSummary?.qa_report?.sim_matches ?? 0) >= 20 &&
        Number(selectedPetSummary?.qa_report?.sim_crashes ?? 1) === 0,
    );
  }

  return (
    <section className="studio-light-surface pokiwar-studio" data-element={draft.axes.element}>
      <div className="pokiwar-studio-hero">
        <div>
          <p className="eyebrow">Pokiwar · Pet Studio</p>
          <h1 tabIndex={-1}>Xưởng Chế Tác Pet</h1>
          <p>Dựng silhouette Ngũ Hành, duyệt ảnh gốc rồi đưa Pet vào rig.</p>
        </div>
        {mode === 'local' && (
          <div className="pokiwar-studio-active">
            <span>
              {ELEMENT_SPECS[draft.axes.element].label} · Bậc {draft.axes.rank ?? draft.axes.tier} · Dạng {draft.axes.form ?? 3}
            </span>
            <strong>{petDisplayName}</strong>
          </div>
        )}
      </div>

      {mode === 'production' ? (
        <section className="aetheria-card">
          <h2>Pet Production Studio Đã Khóa Ở Chế Độ Production</h2>
          <p className="muted">
            Theo SOP Law 13, môi trường Production không biên dịch prompt hay ghi file cục bộ. Hãy mở{' '}
            <Link href="/admin/assets">Universal Asset Manager (Control Tower)</Link> để duyệt
            Compatibility Gate, chạy Batch Release nguyên tử hoặc Rollback phiên bản.
          </p>
        </section>
      ) : (
        <>
          <section className="aetheria-card studio-toolbar" aria-label="Chọn hồ sơ Pet">
            <Link className="aetheria-button secondary" href={'/admin/pokiwar?pet='+encodeURIComponent(catalogPet?.id??selectedPetKey??'')}>Xem chuyển động và chỉnh hiệu ứng</Link>
            <PokiwarCatalogSelect pets={catalogPets} selected={catalogPet} disabled={busy}
              onSelect={workspace.selectCatalogPet} />
            <label className="sop-inline-label" htmlFor="pet-studio-selector">
              <span>Hồ sơ Pet đang làm việc:</span>
              <select
                id="pet-studio-selector"
                className="aetheria-field"
                value={selectedPetSummary ? selectedPetKey : ''}
                onChange={(e) => workspace.selectExistingPet(e.target.value)}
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
            {STUDIO_STEPS.map((step) => {
              const done = isStepDone(step.id);
              const active = activeTab === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`studio-step-btn ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                  onClick={() => setActiveTab(step.id)}
                >
                  <span className="studio-step-num">{done && !active ? '✓' : step.num}</span>
                  <span>
                    <span className="studio-step-title">{step.title}</span>
                    <span className="studio-step-sub">{step.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === 'concept' ? (
            <ConceptTab
              busy={busy}
              wingRatioPercent={wingRatioPercent}
              traitRegistry={traitRegistry}
              draft={draft}
              catalogPet={catalogPet}
              usedConceptDirections={localPets.reduce<Record<string, string[]>>((used, pet) => {
                const direction = pet.blueprint?.pet.design_axes?.concept_brief?.direction;
                if (direction && pet.asset_key !== catalogPet?.id) {
                  (used[direction] ??= []).push(pet.display_name);
                }
                return used;
              }, Object.create(null))}
              displayedCompiled={displayedCompiled}
              compileError={compileError}
              onUpdateAxes={workspace.updateAxes}
              onSelectTrait={workspace.updateTrait}
              onRandomizeTraits={workspace.randomizeTraits}
              onClearTraits={workspace.clearAllTraits}
              onSaveCustomTrait={workspace.saveCustomTrait}
              onUpdateMeta={(patch) => workspace.dispatch({ type: 'SET_META', patch })}
              onToggleMotif={workspace.toggleCulturalMotif}
              onApplyPreset={workspace.applyPreset}
              onRandomMutation={workspace.handleRandomMutation}
              onApplyDeconstructed={(payload) =>
                workspace.dispatch({ type: 'APPLY_DECONSTRUCTED', ...payload })
              }
              onCompileViaApi={workspace.handleCompileViaApi}
              onInitIntake={workspace.handleInitIntake}
              onCopyError={setNotice}
            />
          ) : null}

          {activeTab === 'intake' ? (
            <IntakeTab
              busy={busy}
              petDisplayName={petDisplayName}
              canSave={Boolean(blueprint || displayedCompiled)}
              pendingRaw={audioIntake.pendingRaw}
              audioMetrics={audioIntake.audioMetrics}
              corePreviewUrl={corePreviewUrl}
              auraPreviewUrl={auraPreviewUrl}
              onSelectRawFile={audioIntake.handleSelectRawFile}
              onPlayAudio={audioIntake.playWebAudioSlot}
              onSaveIntake={() => workspace.handleSaveIntakeFiles(true)}
            />
          ) : null}

          {activeTab === 'blueprint' ? (
            <BlueprintTab
              busy={busy}
              blueprint={blueprint}
              blueprintCheck={blueprintCheck}
              registries={registries}
              onUpdateMotionRig={workspace.updateBlueprintMotionRig}
              onUpdateStat={workspace.updateBlueprintStat}
              onSaveBlueprint={() => workspace.handleSaveIntakeFiles(false)}
            />
          ) : null}

          <LayerRigTools
            key={catalogPet ? 'catalog:' + catalogPet.id : selectedPetKey || blueprint?.pet.id || draft.petId}
            tab={activeTab}
            petKey={blueprint?.pet.id || selectedPetKey}
            pet={{ name: petDisplayName, element: catalogPet?.element ?? draft.axes.element, description: draft.axes.seed ?? '' }}
            catalogArchetype={catalogPet?.rig_archetype}
            tier={
              (catalogPet?.form ?? draft.axes.form ?? 3) === 3
                ? 'mega'
                : (catalogPet?.form ?? draft.axes.form ?? 3) === 2
                  ? 's'
                  : 'basic'
            }
            sourceUrl={corePreviewUrl}
            busy={busy}
            allowWings={draft.axes.silhouette_anchor === 'winged_majesty'}
            hasSaved={Boolean(blueprint?.rendering.layer_rig)}
            canSave={Boolean(blueprintCheck?.valid || displayedCompiled)}
            onSave={(bundle) => workspace.handleSaveIntakeFiles(false, bundle)}
          />

          {activeTab === 'publish' ? (
            <PublishTab
              busy={busy}
              petDisplayName={petDisplayName}
              blueprint={blueprint}
              blueprintCheck={blueprintCheck}
              selectedPetSummary={selectedPetSummary}
              buildLogs={buildLogs}
              corePreviewUrl={corePreviewUrl}
              auraPreviewUrl={auraPreviewUrl}
              onRunLocalBuild={workspace.handleRunLocalBuild}
              onPublishBundle={workspace.handlePublishPetBundle}
            />
          ) : null}
        </>
      )}
    </section>
  );
}
