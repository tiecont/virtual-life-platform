'use client';

import {
  MOTION_RIGS,
  type EngineCapabilities,
  type PetBlueprintV33,
  type SchemaValidationResult,
} from '@aetheria/asset-manifest-core';

export interface BlueprintTabProps {
  busy: boolean;
  blueprint: PetBlueprintV33 | null;
  blueprintCheck: SchemaValidationResult | null;
  registries: EngineCapabilities | null;
  onUpdateMotionRig: (nextMotion: string, validRigs: readonly string[]) => void;
  onUpdateStat: (stat: 'hp' | 'atk' | 'def', value: number) => void;
  onSaveBlueprint: () => Promise<void>;
}

export default function BlueprintTab({
  busy,
  blueprint,
  blueprintCheck,
  registries,
  onUpdateMotionRig,
  onUpdateStat,
  onSaveBlueprint,
}: BlueprintTabProps) {
  return (
    <section className="aetheria-card">
      <div className="studio-section-header">
        <h2>Bước 3 · Biên Tập Blueprint (Khóa Registry Engine)</h2>
        <span className="studio-section-badge">
          Schema {blueprint?.schema_version ?? '3.4.0'}
        </span>
      </div>

      {!blueprint ? (
        <p className="muted">
          Chọn 1 Pet có sẵn ở thanh trên hoặc bấm <strong>Khởi Tạo &amp; Lưu Intake</strong> ở
          Bước 1 trước.
        </p>
      ) : (
        <>
          <div className="sop-metrics-row">
            <span className={`sample-status ${blueprintCheck?.valid ? 'fresh' : 'stale'}`}>
              {blueprintCheck?.valid ? `Blueprint ${blueprint.schema_version} Hợp Lệ` : 'Lỗi Schema'}
            </span>
            <span className="sample-status fresh">
              {blueprint.pet.rank ? `Bậc ${blueprint.pet.rank}` : `Tier ${blueprint.pet.tier}`}
              {blueprint.pet.form ? ` · Dạng ${blueprint.pet.form}/3` : ''} · {blueprint.pet.progression_type}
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
                onChange={(e) => onUpdateMotionRig(e.target.value, MOTION_RIGS)}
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
                onChange={(e) => onUpdateStat('hp', Number(e.target.value) || 0)}
              />
            </label>
            <label>
              ATK Cơ Bản
              <input
                type="number"
                className="aetheria-field"
                value={blueprint.pet.base_stats.atk}
                onChange={(e) => onUpdateStat('atk', Number(e.target.value) || 0)}
              />
            </label>
            <label>
              DEF Cơ Bản
              <input
                type="number"
                className="aetheria-field"
                value={blueprint.pet.base_stats.def}
                onChange={(e) => onUpdateStat('def', Number(e.target.value) || 0)}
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
              onClick={() => void onSaveBlueprint()}
            >
              Lưu Blueprint {blueprint.schema_version}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
