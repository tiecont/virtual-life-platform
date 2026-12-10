'use client';

import type { SuggestedNewTrait, TraitCategory, TraitEntry } from '@aetheria/pet-prompt-compiler';
import { TRAIT_CATEGORY_META } from '@aetheria/pet-prompt-compiler';

export interface ReferenceDeconstructorPanelProps {
  busy: boolean;
  refImageDataUrl: string;
  refFileName: string;
  refHint: string;
  onRefHintChange: (hint: string) => void;
  refDragActive: boolean;
  onDragActiveChange: (active: boolean) => void;
  refErrorMessage: string;
  refAnalysisMessage: string;
  suggestedNewTraits: SuggestedNewTrait[];
  onAcceptSuggestedTrait: (category: TraitCategory, entry: TraitEntry) => Promise<boolean>;
  onDismissSuggestedTrait: (category: string, id: string) => void;
  onSelectFile: (file: File | null) => Promise<void>;
  onDeconstruct: () => Promise<void>;
}

export default function ReferenceDeconstructorPanel({
  busy,
  refImageDataUrl,
  refFileName,
  refHint,
  onRefHintChange,
  refDragActive,
  onDragActiveChange,
  refErrorMessage,
  refAnalysisMessage,
  suggestedNewTraits,
  onAcceptSuggestedTrait,
  onDismissSuggestedTrait,
  onSelectFile,
  onDeconstruct,
}: ReferenceDeconstructorPanelProps) {
  return (
    <div className="sop-deconstructor-card">
      <p className="small muted">
        Bóc tách ngữ pháp thiết kế trừu tượng (tỷ lệ, bố cục, chất liệu, motif &amp; 12 nhóm Trait)
        và viết lại thành <code>seed</code> nguyên bản — tuyệt đối không sao chép IP gốc.
      </p>
      <div
        className={`sop-dropzone ${refDragActive ? 'active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          onDragActiveChange(true);
        }}
        onDragLeave={() => onDragActiveChange(false)}
        onDrop={(e) => {
          e.preventDefault();
          onDragActiveChange(false);
          void onSelectFile(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        {refImageDataUrl ? (
          <img src={refImageDataUrl} alt="Reference preview" className="sop-ref-preview" />
        ) : (
          <span className="small muted">
            Kéo-thả ảnh tham khảo (PNG / JPEG / WebP) vào khung này
          </span>
        )}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="aetheria-field"
          onChange={(e) => void onSelectFile(e.target.files?.[0] ?? null)}
        />
        {refFileName ? <span className="small muted">Đã nạp: {refFileName}</span> : null}
      </div>
      <div className="sop-action-row">
        <input
          className="aetheria-field"
          placeholder="Gợi ý thêm (vd: đầm dạ hội, không cánh, 4 pháo chữ X...)"
          value={refHint}
          onChange={(e) => onRefHintChange(e.target.value)}
        />
        <button
          type="button"
          className="aetheria-button"
          disabled={busy || !refImageDataUrl}
          onClick={() => void onDeconstruct()}
        >
          Bóc Tách &amp; Điền Tự Động
        </button>
      </div>
      {refErrorMessage ? <p className="small sop-blocked-text">{refErrorMessage}</p> : null}
      {refAnalysisMessage ? <p className="small">{refAnalysisMessage}</p> : null}
      {suggestedNewTraits.length > 0 ? (
        <div className="trait-suggested-list">
          <p className="small">
            <strong>🧬 AI Đề Xuất Trait Mới Chưa Có Trong Thư Viện:</strong>
          </p>
          {suggestedNewTraits.map((item) => (
            <div key={`${item.category}:${item.id}`} className="trait-suggested-card">
              <div>
                <strong>{item.label}</strong>{' '}
                <span className="trait-badge-custom">
                  {TRAIT_CATEGORY_META[item.category].label} · <code>{item.id}</code>
                </span>
                <p className="small muted">{item.prompt}</p>
              </div>
              <div className="sop-action-row">
                <button
                  type="button"
                  className="aetheria-button secondary"
                  disabled={busy}
                  onClick={() => {
                    void onAcceptSuggestedTrait(item.category, item).then((saved) => {
                      if (saved) onDismissSuggestedTrait(item.category, item.id);
                    });
                  }}
                >
                  ＋ Lưu &amp; Áp Dụng Trait
                </button>
                <button
                  type="button"
                  className="preset-chip"
                  disabled={busy}
                  onClick={() => onDismissSuggestedTrait(item.category, item.id)}
                >
                  Bỏ qua
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
