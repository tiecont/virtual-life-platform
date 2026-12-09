'use client';

import { useState } from 'react';
import { AUDIO_SLOTS, IMAGE_SLOTS } from '../constants';
import type { PendingRawMap } from '../hooks/use-audio-intake-preview';

export interface IntakeTabProps {
  busy: boolean;
  petDisplayName: string;
  canSave: boolean;
  pendingRaw: PendingRawMap;
  audioMetrics: Record<string, { durationSec: number }>;
  corePreviewUrl: string;
  auraPreviewUrl: string;
  onSelectRawFile: (slot: string, file: File | null) => Promise<void>;
  onPlayAudio: (slot: string) => void;
  onSaveIntake: () => Promise<void>;
}

export default function IntakeTab({
  busy,
  petDisplayName,
  canSave,
  pendingRaw,
  audioMetrics,
  corePreviewUrl,
  auraPreviewUrl,
  onSelectRawFile,
  onPlayAudio,
  onSaveIntake,
}: IntakeTabProps) {
  const [darkArenaPreview, setDarkArenaPreview] = useState(false);

  return (
    <section className="aetheria-card">
      <div className="studio-section-header">
        <h2>Bước 2 · Nạp Ảnh 2-Pass, Âm Thanh &amp; Soi Kích Thước Bàn Cờ</h2>
        <span className="studio-section-badge">SOP Laws 2, 5, 6 &amp; 10</span>
      </div>
      <p className="small muted">
        Ảnh gốc và âm thanh upload lên R2 <code>intake/pet/&lt;id&gt;/</code> và cache cục bộ tại{' '}
        <code>.asset-cache/</code> (không commit nhị phân vào Git). Không có slot âm thanh{' '}
        <code>spawn</code>.
      </p>

      <div className="sop-two-col">
        <div>
          <h3>Các Slot Ảnh Đầu Vào</h3>
          {IMAGE_SLOTS.map((slot) => (
            <label key={slot}>
              {slot} {pendingRaw[slot] ? `(đã nạp: ${pendingRaw[slot].fileName})` : ''}
              <input
                type="file"
                accept="image/*"
                className="aetheria-field"
                onChange={(e) => void onSelectRawFile(slot, e.target.files?.[0] ?? null)}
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
                  onChange={(e) => void onSelectRawFile(slot, e.target.files?.[0] ?? null)}
                />
              </label>
              <button
                type="button"
                className="aetheria-button secondary"
                onClick={() => onPlayAudio(slot)}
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
          <div className="card-heading">
            <h3>Xem Trước Sprite &amp; Additive Back Aura</h3>
            <label className="small sop-inline-label">
              <input
                type="checkbox"
                checked={darkArenaPreview}
                onChange={(e) => setDarkArenaPreview(e.target.checked)}
              />
              Soi nền đấu trường tối
            </label>
          </div>
          <div className="sop-arena-pair">
            <div>
              <p className="small muted">Chân dung bàn cờ (128px)</p>
              <div className={`sop-arena-box size-128 ${darkArenaPreview ? 'arena-dark-contrast' : ''}`}>
                {auraPreviewUrl ? (
                  <img src={auraPreviewUrl} alt="Back Aura 128px" className="sop-aura-layer" />
                ) : null}
                {corePreviewUrl ? (
                  <img src={corePreviewUrl} alt="Core Body 128px" className="sop-core-layer" />
                ) : (
                  <div className="sop-silhouette-fallback">{petDisplayName}</div>
                )}
              </div>
            </div>
            <div>
              <p className="small muted">Tỷ lệ trong trận (200px)</p>
              <div className={`sop-arena-box size-200 ${darkArenaPreview ? 'arena-dark-contrast' : ''}`}>
                {auraPreviewUrl ? (
                  <img src={auraPreviewUrl} alt="Back Aura 200px" className="sop-aura-layer" />
                ) : null}
                {corePreviewUrl ? (
                  <img src={corePreviewUrl} alt="Core Body 200px" className="sop-core-layer" />
                ) : (
                  <div className="sop-silhouette-fallback">{petDisplayName}</div>
                )}
              </div>
            </div>
          </div>
          <div className="sop-action-row">
            <button
              type="button"
              className="aetheria-button"
              disabled={busy || !canSave}
              onClick={() => void onSaveIntake()}
            >
              Lưu Raw Lên R2 &amp; Cập Nhật Repo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
