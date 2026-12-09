'use client';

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
  onSelectFile,
  onDeconstruct,
}: ReferenceDeconstructorPanelProps) {
  return (
    <div className="sop-deconstructor-card">
      <p className="small muted">
        Bóc tách ngữ pháp thiết kế trừu tượng (tỷ lệ, bố cục, chất liệu, motif) và viết lại thành{' '}
        <code>seed</code> nguyên bản — tuyệt đối không sao chép IP gốc.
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
          placeholder="Gợi ý thêm (vd: đầm dạ hội, không cánh, thiên hướng thần bí...)"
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
    </div>
  );
}
