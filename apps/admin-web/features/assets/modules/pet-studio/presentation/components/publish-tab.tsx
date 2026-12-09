'use client';

import { useState } from 'react';
import type { PetBlueprintV33, SchemaValidationResult } from '@aetheria/asset-manifest-core';
import type { LocalAssetSummary } from '../../../../../../server/local-studio';
import { SANDBOX_BUTTONS, type SandboxState } from '../constants';

export interface PublishTabProps {
  busy: boolean;
  petDisplayName: string;
  blueprint: PetBlueprintV33 | null;
  blueprintCheck: SchemaValidationResult | null;
  selectedPetSummary: LocalAssetSummary | null;
  buildLogs: string[];
  corePreviewUrl: string;
  auraPreviewUrl: string;
  onRunLocalBuild: (allowMissingRaw: boolean, simMatches: number) => Promise<void>;
  onPublishBundle: (semver: string, dryRun: boolean) => Promise<void>;
}

export default function PublishTab({
  busy,
  petDisplayName,
  blueprint,
  blueprintCheck,
  selectedPetSummary,
  buildLogs,
  corePreviewUrl,
  auraPreviewUrl,
  onRunLocalBuild,
  onPublishBundle,
}: PublishTabProps) {
  const [allowMissingRaw, setAllowMissingRaw] = useState(true);
  const [simMatches, setSimMatches] = useState(20);
  const [sandboxState, setSandboxState] = useState<SandboxState>('idle');
  const [qcChecked, setQcChecked] = useState(false);
  const [semverInput, setSemverInput] = useState('1.0.0');
  const [dryRunPublish, setDryRunPublish] = useState(false);

  const qaValidated = Boolean(selectedPetSummary?.qa_report?.validated);
  const qaSimMatches = Number(selectedPetSummary?.qa_report?.sim_matches ?? 0);
  const qaSimCrashes = Number(selectedPetSummary?.qa_report?.sim_crashes ?? 1);
  const canPublish =
    qaValidated &&
    qaSimMatches >= 20 &&
    qaSimCrashes === 0 &&
    qcChecked &&
    Boolean(blueprintCheck?.valid);

  return (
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
            onClick={() => void onRunLocalBuild(allowMissingRaw, simMatches)}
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
              onClick={() => void onPublishBundle(semverInput, dryRunPublish)}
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
                {petDisplayName} [{sandboxState}]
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
  );
}
