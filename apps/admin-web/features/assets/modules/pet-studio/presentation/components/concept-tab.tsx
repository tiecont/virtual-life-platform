'use client';

import { useId, useState } from 'react';
import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_ELEMENTS,
  PET_FORMS,
  PET_RANKS,
  RANK_VISUAL_TIERS,
  isSPlusRank,
  normalizePetRank,
  type CulturalMotif,
  type PetForm,
  type PetRank,
} from '@aetheria/asset-manifest-core';
import {
  ANCHOR_FORM_SPECS,
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  DESIGN_MATERIALS,
  ELEMENT_SPECS,
  ENTITY_ARCHETYPE_SPECS,
  EXPRESSION_SPECS,
  EXPRESSION_STYLES,
  getAnchorFormsForSilhouette,
  MATERIAL_SPECS,
  MOTION_RIG_SPECS,
  POSE_ARCHETYPES,
  POSE_ARCHETYPE_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  SILHOUETTE_ANCHORS,
  VIBE_SPECS,
  VIBE_TONES,
  type AnchorForm,
  type CompiledPromptBundle,
  type ExpressionStyle,
  type PetDesignAxes,
  type PetTraitRegistry,
  type PoseArchetype,
  type TraitCategory,
  type TraitEntry,
} from '@aetheria/pet-prompt-compiler';
import { FANTASY_PRESETS, PROMPT_FILES, type QuickFantasyPreset } from '../constants';
import type { PetDraftState } from '../helpers/pet-draft';
import type { PokiwarStudioPet } from '../helpers/pokiwar-catalog';
import ConceptDirections from './concept-directions';
import { useReferenceDeconstructor } from '../hooks/use-reference-deconstructor';
import ReferenceDeconstructorPanel from './reference-deconstructor-panel';
import TraitLibrarySection from './trait-library-section';

export interface ConceptTabProps {
  busy: boolean;
  wingRatioPercent: number;
  traitRegistry: PetTraitRegistry;
  draft: PetDraftState;
  catalogPet: PokiwarStudioPet | null;
  usedConceptDirections: Readonly<Record<string, readonly string[]>>;
  displayedCompiled: CompiledPromptBundle | null;
  compileError: string | null;
  onUpdateAxes: (patch: Partial<PetDesignAxes>) => void;
  onSelectTrait: (category: TraitCategory, traitId: string | undefined) => void;
  onRandomizeTraits: () => void;
  onClearTraits: () => void;
  onSaveCustomTrait: (category: TraitCategory, entry: TraitEntry) => Promise<boolean>;
  onUpdateMeta: (
    patch: Partial<
      Pick<PetDraftState, 'petId' | 'petName' | 'attackStyle' | 'skillName' | 'skillDescription'>
    >,
  ) => void;
  onToggleMotif: (motif: CulturalMotif) => void;
  onApplyPreset: (preset: QuickFantasyPreset) => void;
  onRandomMutation: () => void;
  onApplyDeconstructed: (payload: {
    axes: PetDesignAxes;
    petId?: string;
    petName?: string;
    attackStyle?: 'melee' | 'ranged';
  }) => void;
  onCompileViaApi: () => Promise<CompiledPromptBundle | null>;
  onInitIntake: () => Promise<void>;
  onCopyError: (msg: string) => void;
}

export default function ConceptTab({
  busy,
  wingRatioPercent,
  traitRegistry,
  draft,
  catalogPet,
  usedConceptDirections,
  displayedCompiled,
  compileError,
  onUpdateAxes,
  onSelectTrait,
  onRandomizeTraits,
  onClearTraits,
  onSaveCustomTrait,
  onUpdateMeta,
  onToggleMotif,
  onApplyPreset,
  onRandomMutation,
  onApplyDeconstructed,
  onCompileViaApi,
  onInitIntake,
  onCopyError,
}: ConceptTabProps) {
  const { axes, petId, petName, attackStyle, skillName, skillDescription } = draft;
  const conceptBrief = axes.concept_brief;
  const briefFieldsId = useId();
  const activeRank: PetRank = axes.rank ?? normalizePetRank(axes.tier) ?? 'S';
  const activeForm: PetForm =
    axes.form ?? (axes.tier === 'common_1' ? 1 : axes.tier === 'common_2' ? 2 : 3);
  const activeHasUltimate = isSPlusRank(activeRank);

  const [activePromptTab, setActivePromptTab] =
    useState<keyof CompiledPromptBundle['prompts']>('01_concept.txt');
  const [copiedPromptKey, setCopiedPromptKey] = useState<string>('');
  const [showNegatives, setShowNegatives] = useState<boolean>(false);

  const deconstructor = useReferenceDeconstructor({
    wingRatioPercent,
    onApplyDeconstructed,
  });

  const activePromptText = displayedCompiled?.prompts[activePromptTab] ?? null;

  async function handleCopyActivePrompt(): Promise<void> {
    if (!activePromptText) return;
    try {
      await navigator.clipboard.writeText(activePromptText);
      setCopiedPromptKey(activePromptTab);
      setTimeout(() => setCopiedPromptKey(''), 1800);
    } catch {
      onCopyError('Trình duyệt chặn clipboard; hãy bôi đen và copy trực tiếp trong khung.');
    }
  }

  return (
    <div className="studio-workbench">
      {/* LEFT COLUMN: VISUAL FANTASY BUILDER */}
      <div className="studio-builder-col">
        {catalogPet ? (
          <ConceptDirections
            key={catalogPet.id}
            pet={catalogPet}
            activeDirection={axes.concept_brief?.direction}
            motionRig={axes.motion_rig}
            usedDirections={usedConceptDirections}
            onApply={onUpdateAxes}
          />
        ) : null}
        <section className="studio-section pokiwar-brief">
          <h3>Hình dáng linh thú</h3>
          <p id="pokiwar-creative-seed-guide" className="muted">
            Mô tả nguồn gốc fantasy và một hình khối Ngũ Hành còn nhận ra ở 128 px.
            Chọn dáng đứng, lơ lửng hoặc uốn thân trước khi thêm giáp và hiệu ứng.
          </p>
          <label>
            Creative Seed
            <textarea
              className="aetheria-field studio-textarea"
              aria-describedby="pokiwar-creative-seed-guide"
              value={axes.seed}
              onChange={(e) => onUpdateAxes({ seed: e.target.value })}
            />
          </label>

        </section>
        {conceptBrief ? (
          <section className="studio-section">
            <h3>Brief tạo hình</h3>
            <details>
              <summary>Chỉnh riêng hình bóng, dáng, mặt và màu</summary>
              {([
                ['signature', 'Hình bóng nhận diện'],
                ['pose', 'Dáng và trọng tâm'],
                ['expression', 'Biểu cảm'],
                ['palette', 'Màu và chất liệu'],
              ] as const).map(([field, label]) => (
                <div key={field}>
                  <label htmlFor={`${briefFieldsId}-${field}`}>{label}</label>
                  <textarea
                    id={`${briefFieldsId}-${field}`}
                    className="aetheria-field"
                    rows={3}
                    value={conceptBrief[field]}
                    onChange={(event) => onUpdateAxes({ concept_brief: { ...conceptBrief, [field]: event.target.value } })}
                  />
                </div>
              ))}
            </details>
            <button type="button" className="aetheria-button secondary" onClick={() => onUpdateAxes({ concept_brief: undefined })}>
              Dùng bộ chỉnh thủ công
            </button>
          </section>
        ) : (
        <>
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
                onClick={() => onApplyPreset(preset)}
              >
                ✦ {preset.label}
              </button>
            ))}
            <button
              type="button"
              className="aetheria-button secondary"
              onClick={onRandomMutation}
            >
              🎲 Đột Biến Ngẫu Nhiên
            </button>
            <button
              type="button"
              className="aetheria-button secondary"
              aria-expanded={deconstructor.showDeconstructor}
              onClick={() => deconstructor.setShowDeconstructor((v) => !v)}
            >
              {deconstructor.showDeconstructor ? 'Ẩn Bóc Tách Ảnh Mẫu' : '🧬 Bóc Tách Từ Ảnh Mẫu'}
            </button>
          </div>

          {deconstructor.showDeconstructor ? (
            <ReferenceDeconstructorPanel
              busy={busy || deconstructor.deconstructing}
              refImageDataUrl={deconstructor.refImageDataUrl}
              refFileName={deconstructor.refFileName}
              refHint={deconstructor.refHint}
              onRefHintChange={deconstructor.setRefHint}
              refDragActive={deconstructor.refDragActive}
              onDragActiveChange={deconstructor.setRefDragActive}
              refErrorMessage={deconstructor.refErrorMessage}
              refAnalysisMessage={deconstructor.refAnalysisMessage}
              suggestedNewTraits={deconstructor.suggestedNewTraits}
              onAcceptSuggestedTrait={onSaveCustomTrait}
              onDismissSuggestedTrait={deconstructor.dismissSuggestedTrait}
              onSelectFile={deconstructor.handleSelectReferenceFile}
              onDeconstruct={deconstructor.handleDeconstructReference}
            />
          ) : null}
        </section>

        {/* SECTION 1: IDENTITY, ELEMENT & 11-RANK × 3-FORM */}
        <section className="studio-section">
          <div className="studio-section-header">
            <h3>1. Danh Tính, Hệ Ngũ Hành &amp; Phân Bậc (11 Bậc × 3 Dạng)</h3>
            <span className="studio-section-badge">
              {activeHasUltimate
                ? `${RANK_VISUAL_TIERS[activeRank].labelVi} · 4 đòn + Ultimate`
                : `${RANK_VISUAL_TIERS[activeRank].labelVi} · 3 đòn (Sub-S)`}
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
                onClick={() => onUpdateAxes({ element: el })}
              >
                <span className="orb-dot" data-el={el} aria-hidden="true" />
                <span>{ELEMENT_SPECS[el].label}</span>
              </button>
            ))}
          </div>

          <div className="chip-group-label">
            <span>11 Bậc Phẩm Chất (D → Ancient · SOP v3.4)</span>
            <span className={`sample-status ${activeHasUltimate ? 'fresh' : 'stale'}`}>
              {activeHasUltimate ? 'S+ Mở Khóa Ultimate (4 đòn)' : 'D–A: 3 đòn · Mở Ultimate từ Bậc S'}
            </span>
          </div>
          <div className="chip-grid" role="group" aria-label="Chọn 11 Bậc Pet">
            {PET_RANKS.map((rank) => (
              <button
                key={rank}
                type="button"
                aria-pressed={activeRank === rank}
                className={`choice-chip ${activeRank === rank ? 'selected' : ''}`}
                onClick={() => onUpdateAxes({ rank, tier: rank })}
              >
                {RANK_VISUAL_TIERS[rank].labelVi}
                {isSPlusRank(rank) ? ' ★' : ''}
              </button>
            ))}
          </div>

          <div className="chip-group-label">
            <span>3 Dạng Tiến Hóa Chung 1 Bậc (Form 1 → 2 → 3 · Cấp Lv 1..30)</span>
            <span className="sample-status fresh">
              {activeForm === 1
                ? 'Dạng 1 (Lv 1–9 · Tiến hóa tại Lv 10)'
                : activeForm === 2
                  ? 'Dạng 2 (Lv 10–19 · Tiến hóa tại Lv 20)'
                  : 'Dạng 3 (Lv 20–30 · Dạng Tối Thượng)'}
            </span>
          </div>
          <div className="chip-grid" role="group" aria-label="Chọn Dạng Tiến Hóa">
            {PET_FORMS.map((form) => (
              <button
                key={form}
                type="button"
                aria-pressed={activeForm === form}
                className={`choice-chip ${activeForm === form ? 'selected' : ''}`}
                onClick={() => onUpdateAxes({ form })}
              >
                Dạng {form} {form === 1 ? '(Lv 1)' : form === 2 ? '(Lv 10)' : '(Lv 20)'}
              </button>
            ))}
          </div>

          <div className="sop-form-grid">
            <label>
              Tên Pet Hiển Thị
              <input
                className="aetheria-field"
                value={petName}
                onChange={(e) => onUpdateMeta({ petName: e.target.value })}
              />
            </label>
            <label>
              Pet ID (slug định danh)
              <input
                className="aetheria-field"
                value={petId}
                onChange={(e) => onUpdateMeta({ petId: e.target.value })}
              />
            </label>
          </div>
        </section>

        {/* SECTION 2: ENTITY ARCHETYPE, MOTION RIG, MATERIAL */}
        <section className="studio-section">
          <div className="studio-section-header">
            <h3>2. Hình Thể Fantasy, Khung Chuyển Động &amp; Chất Liệu</h3>
            <span className="studio-section-badge">SOP v3.4 Decoupled</span>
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
                onClick={() => onUpdateAxes({ entity_archetype: arch })}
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
                onClick={() => onUpdateAxes({ motion_rig: rig })}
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
                onClick={() => onUpdateAxes({ material: mat })}
              >
                {MATERIAL_SPECS[mat].label}
              </button>
            ))}
          </div>
        </section>

        {/* SECTION 3: CULTURAL MOTIF, COMPOSITION, SILHOUETTE ANCHOR, POSE, EXPRESSION */}
        <section className="studio-section">
          <div className="studio-section-header">
            <h3>3. Phong Cách, Bố Cục, Điểm Neo, Tư Thế &amp; Biểu Cảm</h3>
            <span className="studio-section-badge">{axes.cultural_motif.length}/2 Motif</span>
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
                  onClick={() => onToggleMotif(motif)}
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
                onClick={() => onUpdateAxes({ composition_geometry: geom })}
              >
                <span className="archetype-title">{COMPOSITION_GEOMETRY_SPECS[geom].label}</span>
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
                onClick={() => onUpdateAxes({ silhouette_anchor: anchor })}
              >
                {SILHOUETTE_ANCHOR_SPECS[anchor].label}
              </button>
            ))}
          </div>

          <div className="chip-group-label">
            <span>Hình Thái Điểm Neo (Anchor Form · Động theo Điểm Neo)</span>
            <span className="sample-status fresh">
              {axes.anchor_form ? ANCHOR_FORM_SPECS[axes.anchor_form].label : 'Tự động'}
            </span>
          </div>
          <div className="chip-grid" role="group" aria-label="Anchor Form">
            <button
              type="button"
              aria-pressed={!axes.anchor_form}
              className={`choice-chip ${!axes.anchor_form ? 'selected' : ''}`}
              onClick={() => onUpdateAxes({ anchor_form: undefined })}
            >
              ✦ Tự động
            </button>
            {getAnchorFormsForSilhouette(axes.silhouette_anchor).map((form: AnchorForm) => (
              <button
                key={form}
                type="button"
                aria-pressed={axes.anchor_form === form}
                className={`choice-chip ${axes.anchor_form === form ? 'selected' : ''}`}
                onClick={() => onUpdateAxes({ anchor_form: form })}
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
                onClick={() => onUpdateAxes({ vibe })}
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
              onClick={() => onUpdateAxes({ pose_archetype: undefined })}
            >
              ✦ Tự động theo Khung &amp; Khí chất
            </button>
            {POSE_ARCHETYPES.map((pose: PoseArchetype) => (
              <button
                key={pose}
                type="button"
                aria-pressed={axes.pose_archetype === pose}
                className={`choice-chip ${axes.pose_archetype === pose ? 'selected' : ''}`}
                onClick={() => onUpdateAxes({ pose_archetype: pose })}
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
              onClick={() => onUpdateAxes({ expression: undefined })}
            >
              ✦ Tự động theo Khí chất
            </button>
            {EXPRESSION_STYLES.map((expr: ExpressionStyle) => (
              <button
                key={expr}
                type="button"
                aria-pressed={axes.expression === expr}
                className={`choice-chip ${axes.expression === expr ? 'selected' : ''}`}
                onClick={() => onUpdateAxes({ expression: expr })}
              >
                {EXPRESSION_SPECS[expr].label}
              </button>
            ))}
          </div>
        </section>

        <TraitLibrarySection
          busy={busy}
          traitRegistry={traitRegistry}
          selectedTraits={axes.traits}
          onSelectTrait={onSelectTrait}
          onRandomizeTraits={onRandomizeTraits}
          onClearTraits={onClearTraits}
          onSaveCustomTrait={onSaveCustomTrait}
        />
        </>
        )}

        {/* SECTION 4: CREATIVE SEED & SKILL CARD */}
        <section className="studio-section">
          <div className="studio-section-header">
            <h3>{activeHasUltimate ? 'Tuyệt Kỹ Ultimate & Đánh Thường' : 'Đánh Thường & Chiêu Nộ (Sub-S không có Ultimate)'}</h3>
            <span className="studio-section-badge">
              {activeHasUltimate ? '4 đòn · Có Ultimate' : '3 đòn · Sub-S'}
            </span>
          </div>
          {!activeHasUltimate ? (
            <p className="small muted">
              SOP v3.4 Ultimate Gate: Bậc D–A chỉ dùng 3 đòn (Nội tại + Đánh/Hệ + Nộ), mở khóa Thẻ Ultimate từ Bậc S trở lên.
            </p>
          ) : null}

          <div className="chip-group-label">
            <span>Kiểu Đánh Thường (Normal Attack)</span>
          </div>
          <div className="chip-grid" role="group" aria-label="Attack Style">
            <button
              type="button"
              aria-pressed={attackStyle === 'melee'}
              className={`choice-chip ${attackStyle === 'melee' ? 'selected' : ''}`}
              onClick={() => onUpdateMeta({ attackStyle: 'melee' })}
            >
              ⚔️ Cận chiến (Melee Dash)
            </button>
            <button
              type="button"
              aria-pressed={attackStyle === 'ranged'}
              className={`choice-chip ${attackStyle === 'ranged' ? 'selected' : ''}`}
              onClick={() => onUpdateMeta({ attackStyle: 'ranged' })}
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
                onChange={(e) => onUpdateMeta({ skillName: e.target.value })}
              />
            </label>
            <label>
              Mô Tả Hiệu Ứng Chiêu Thức
              <input
                className="aetheria-field"
                value={skillDescription}
                onChange={(e) => onUpdateMeta({ skillDescription: e.target.value })}
              />
            </label>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: STICKY LIVE PREVIEW & 6-FILE PROMPT VIEWER */}
      <aside className="studio-preview-col" aria-label="Xem trước Prompt trực tiếp">
        <section className="live-pet-card">
          <div className="live-pet-title-row">
            <div>
              <p className="live-pet-name">{petName || petId || 'Pet Chưa Đặt Tên'}</p>
              <span className="live-pet-id">{displayedCompiled?.petId ?? petId}</span>
            </div>
            <span className="sample-status fresh">
              {displayedCompiled?.progressionType ?? 'evolvable'} · Dạng {activeForm}/3
            </span>
          </div>

          <div className="live-axes-summary">
            <span className="live-tag">{ELEMENT_SPECS[axes.element].label}</span>
            <span className="live-tag">{RANK_VISUAL_TIERS[activeRank].labelVi}</span>
            <span className="live-tag">Dạng {activeForm}</span>
            <span className="live-tag">{activeHasUltimate ? '4 đòn + Ultimate' : '3 đòn (Sub-S)'}</span>
            <span className="live-tag">{MATERIAL_SPECS[axes.material].label}</span>
            <span className="live-tag">{MOTION_RIG_SPECS[axes.motion_rig].label}</span>
            <span className="live-tag">{axes.cultural_motif.join(' + ')}</span>
            <span className="live-tag">{VIBE_SPECS[axes.vibe].label}</span>
            {axes.traits?.body_proportion ? (
              <span className="live-tag">{axes.traits.body_proportion}</span>
            ) : null}
            {axes.traits?.weapon_system ? (
              <span className="live-tag">{axes.traits.weapon_system}</span>
            ) : null}
          </div>

          {compileError ? (
            <div className="studio-error-banner" role="alert">
              Lỗi biên dịch prompt: {compileError}
            </div>
          ) : null}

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
              onClick={() => void onInitIntake()}
            >
              ✦ Khởi Tạo &amp; Lưu Intake Vào Repo
            </button>
            <button
              type="button"
              className="aetheria-button secondary"
              disabled={busy}
              onClick={() => void onCompileViaApi()}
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
              (compileError
                ? `Không thể biên dịch prompt: ${compileError}`
                : activePromptTab === '06_back_aura.txt'
                  ? '(null — Chỉ các bậc từ legendary / mega_s trở lên mới cần lớp hào quang nền Back Aura #000000)'
                  : '(null — Dạng 3 đã là dạng tiến hóa cao nhất ở Lv 20+; chọn Dạng 1 hoặc Dạng 2 để sinh prompt tiến hóa)')}
          </pre>
        </section>
      </aside>
    </div>
  );
}
