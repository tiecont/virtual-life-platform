'use client';

import { useMemo, useState } from 'react';
import {
  TRAIT_CATEGORIES,
  TRAIT_CATEGORY_META,
  findTrait,
  type PetDesignTraitsSelection,
  type PetTraitRegistry,
  type TraitCategory,
  type TraitEntry,
} from '@aetheria/pet-prompt-compiler';

export interface TraitLibrarySectionProps {
  busy: boolean;
  traitRegistry: PetTraitRegistry;
  selectedTraits: PetDesignTraitsSelection | undefined;
  onSelectTrait: (category: TraitCategory, traitId: string | undefined) => void;
  onRandomizeTraits: () => void;
  onClearTraits: () => void;
  onSaveCustomTrait: (category: TraitCategory, entry: TraitEntry) => Promise<boolean>;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function slugifyTraitId(raw: string): string {
  return normalizeSearch(raw)
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export default function TraitLibrarySection({
  busy,
  traitRegistry,
  selectedTraits,
  onSelectTrait,
  onRandomizeTraits,
  onClearTraits,
  onSaveCustomTrait,
}: TraitLibrarySectionProps) {
  const [activeCategory, setActiveCategory] = useState<TraitCategory>('weapon_system');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newId, setNewId] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newHasWings, setNewHasWings] = useState(false);
  const [newCompactScale, setNewCompactScale] = useState(false);
  const [formError, setFormError] = useState('');

  const activeCategoryTraits = traitRegistry.categories[activeCategory] ?? [];
  const selectedInCategory = selectedTraits?.[activeCategory];
  const normalizedQuery = normalizeSearch(searchQuery);

  const totalTraitsCount = useMemo(
    () =>
      TRAIT_CATEGORIES.reduce(
        (sum, cat) => sum + (traitRegistry.categories[cat]?.length ?? 0),
        0,
      ),
    [traitRegistry],
  );

  const activePairs = useMemo(() => {
    const out: Array<{ category: TraitCategory; trait: TraitEntry }> = [];
    for (const category of TRAIT_CATEGORIES) {
      const trait = findTrait(traitRegistry, category, selectedTraits?.[category]);
      if (trait) out.push({ category, trait });
    }
    return out;
  }, [selectedTraits, traitRegistry]);

  const globalSearchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: Array<{ category: TraitCategory; entries: TraitEntry[] }> = [];
    for (const category of TRAIT_CATEGORIES) {
      const matched = (traitRegistry.categories[category] ?? []).filter((entry) => {
        const haystack = normalizeSearch(
          `${entry.label} ${entry.group} ${entry.id} ${entry.prompt}`,
        );
        return haystack.includes(normalizedQuery);
      });
      if (matched.length > 0) {
        results.push({ category, entries: matched });
      }
    }
    return results;
  }, [normalizedQuery, traitRegistry]);

  const groupedTraits = useMemo(() => {
    const groups = new Map<string, TraitEntry[]>();
    for (const entry of activeCategoryTraits) {
      const list = groups.get(entry.group) ?? [];
      list.push(entry);
      groups.set(entry.group, list);
    }
    return Array.from(groups.entries());
  }, [activeCategoryTraits]);

  async function handleSubmitNewTrait(): Promise<void> {
    setFormError('');
    const resolvedId = (newId.trim() || slugifyTraitId(newLabel)).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(resolvedId)) {
      setFormError('Trait ID chỉ gồm a-z, 0-9, gạch dưới/gạch nối (tối thiểu 2 ký tự).');
      return;
    }
    if (!newLabel.trim()) {
      setFormError('Vui lòng nhập tên hiển thị tiếng Việt.');
      return;
    }
    if (!newPrompt.trim()) {
      setFormError('Vui lòng nhập mô tả hình ảnh tiếng Anh ngắn cho AI vẽ.');
      return;
    }

    const ok = await onSaveCustomTrait(activeCategory, {
      id: resolvedId,
      label: newLabel.trim(),
      group: newGroup.trim() || 'Tùy chỉnh',
      prompt: newPrompt.trim(),
      ...(activeCategory === 'back_structure' ? { hasWings: newHasWings } : {}),
      ...(activeCategory === 'body_proportion' && newCompactScale ? { compactScale: true } : {}),
      builtin: false,
    });
    if (ok) {
      setNewLabel('');
      setNewId('');
      setNewGroup('');
      setNewPrompt('');
      setNewHasWings(false);
      setNewCompactScale(false);
      setShowAddForm(false);
    }
  }

  return (
    <section className="studio-section" aria-label="Thư viện Trait tạo hình">
      <div className="studio-section-header">
        <h3>
          3B. Thư Viện Đặc Điểm Rạch Ròi ({totalTraitsCount} Traits · {TRAIT_CATEGORIES.length} Nhóm)
        </h3>
        <div className="preset-strip">
          <span className="studio-section-badge">
            {activePairs.length}/{TRAIT_CATEGORIES.length} Đang Chọn
          </span>
          <button
            type="button"
            className="preset-chip"
            disabled={busy}
            onClick={onRandomizeTraits}
          >
            🎲 Random {TRAIT_CATEGORIES.length} Nhóm
          </button>
          {activePairs.length > 0 ? (
            <button
              type="button"
              className="preset-chip"
              disabled={busy}
              onClick={onClearTraits}
            >
              Xóa hết
            </button>
          ) : null}
          <button
            type="button"
            className="preset-chip"
            aria-expanded={showAddForm}
            onClick={() => setShowAddForm((v) => !v)}
          >
            {showAddForm ? 'Ẩn Form Thêm' : '＋ Thêm Trait Mới'}
          </button>
        </div>
      </div>

      <p className="small muted">
        Mỗi nhóm điều khiển 1 thành phần độc lập (Tỷ lệ, Chủng loài, Vũ khí, Cánh/Lưng, Thần Hộ
        Vệ, Mũ, Giáp, FX bề mặt, Phối màu...) — phối chéo tùy thích hoặc tìm nhanh bên dưới.
      </p>

      <div className="trait-search-row">
        <input
          type="search"
          className="aetheria-field trait-search-input"
          aria-label="Tìm nhanh Trait trên toàn bộ 12 nhóm"
          placeholder={`Tìm nhanh trong ${totalTraitsCount} Traits (vd: luc duc, ho ly, co cam, tu phao, thuy mac, stand)...`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery ? (
          <button
            type="button"
            className="preset-chip"
            onClick={() => setSearchQuery('')}
          >
            Đóng tìm kiếm
          </button>
        ) : null}
      </div>

      {normalizedQuery ? (
        <div className="trait-search-results">
          {globalSearchMatches.length === 0 ? (
            <p className="small muted">
              Không thấy Trait nào khớp &ldquo;{searchQuery}&rdquo;. Bạn có thể bấm{' '}
              <strong>＋ Thêm Trait Mới</strong> để tự lưu thêm ngay vào thư viện.
            </p>
          ) : (
            globalSearchMatches.map(({ category, entries }) => (
              <div key={category} className="trait-group-block">
                <div className="chip-group-label">
                  <span>
                    {TRAIT_CATEGORY_META[category].label} ({entries.length})
                  </span>
                </div>
                <div className="chip-grid" role="group" aria-label={TRAIT_CATEGORY_META[category].label}>
                  {entries.map((entry) => {
                    const isSelected = selectedTraits?.[category] === entry.id;
                    return (
                      <button
                        key={`${category}:${entry.id}`}
                        type="button"
                        aria-pressed={isSelected}
                        title={entry.prompt}
                        className={`choice-chip ${entry.hasWings ? 'wing-warn' : ''} ${
                          isSelected ? 'selected' : ''
                        }`}
                        onClick={() => {
                          setActiveCategory(category);
                          onSelectTrait(category, isSelected ? undefined : entry.id);
                        }}
                      >
                        <span>{entry.label}</span>
                        {entry.hasWings ? <span className="trait-badge-wing">Cánh</span> : null}
                        {entry.builtin === false ? (
                          <span className="trait-badge-custom">Custom</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          <div
            className="trait-category-tabs"
            role="tablist"
            aria-label={`${TRAIT_CATEGORIES.length} Nhóm Đặc Điểm Tạo Hình`}
          >
            {TRAIT_CATEGORIES.map((category) => {
              const meta = TRAIT_CATEGORY_META[category];
              const count = traitRegistry.categories[category]?.length ?? 0;
              const activeId = selectedTraits?.[category];
              const isCurrent = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  className={`trait-cat-tab ${isCurrent ? 'selected' : ''} ${
                    activeId ? 'has-value' : ''
                  }`}
                  onClick={() => setActiveCategory(category)}
                >
                  <span>{meta.label}</span>
                  <span className="trait-cat-count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="trait-category-meta">
            <div>
              <strong>{TRAIT_CATEGORY_META[activeCategory].label}</strong>
              <p className="small muted">{TRAIT_CATEGORY_META[activeCategory].description}</p>
            </div>
            <button
              type="button"
              className={`choice-chip ${!selectedInCategory ? 'selected' : ''}`}
              aria-pressed={!selectedInCategory}
              onClick={() => onSelectTrait(activeCategory, undefined)}
            >
              ✦ Tự động (Theo trục chính)
            </button>
          </div>

          {showAddForm ? (
            <div className="trait-add-form">
              <p className="small">
                <strong>Thêm vào: {TRAIT_CATEGORY_META[activeCategory].label}</strong> (Lưu vào{' '}
                <code>assets/style-guide/registries/pet-design-traits.json</code>)
              </p>
              <div className="sop-form-grid">
                <label>
                  Tên hiển thị (Tiếng Việt)
                  <input
                    className="aetheria-field"
                    placeholder="vd: Trường Thương Băng Giá"
                    value={newLabel}
                    onChange={(e) => {
                      setNewLabel(e.target.value);
                      if (!newId.trim()) setNewId(slugifyTraitId(e.target.value));
                    }}
                  />
                </label>
                <label>
                  Trait ID (slug)
                  <input
                    className="aetheria-field"
                    placeholder="vd: glacial_frost_lance"
                    value={newId}
                    onChange={(e) => setNewId(e.target.value)}
                  />
                </label>
              </div>
              <div className="sop-form-grid">
                <label>
                  Nhóm con (Group)
                  <input
                    className="aetheria-field"
                    placeholder="vd: Đa vũ khí & Giàn pháo"
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value)}
                  />
                </label>
                <label>
                  Prompt mô tả (Tiếng Anh ngắn, rạch ròi 1 thành phần)
                  <input
                    className="aetheria-field"
                    placeholder="vd: oversized crystalline glacial lance trailing sharp frost shards"
                    value={newPrompt}
                    onChange={(e) => setNewPrompt(e.target.value)}
                  />
                </label>
              </div>
              {activeCategory === 'back_structure' ? (
                <label className="trait-checkbox-row">
                  <input
                    type="checkbox"
                    checked={newHasWings}
                    onChange={(e) => setNewHasWings(e.target.checked)}
                  />
                  <span>Đặc điểm này có Cánh (tính vào giới hạn &lt;= 25% Catalog · tắt NO WINGS)</span>
                </label>
              ) : null}
              {activeCategory === 'body_proportion' ? (
                <label className="trait-checkbox-row">
                  <input
                    type="checkbox"
                    checked={newCompactScale}
                    onChange={(e) => setNewCompactScale(e.target.checked)}
                  />
                  <span>Dáng nhỏ gọn / SD (tắt lệnh cấm no chibi và bỏ ép tỷ lệ 6.5–7 đầu)</span>
                </label>
              ) : null}
              {formError ? <p className="small sop-blocked-text">{formError}</p> : null}
              <div className="sop-action-row">
                <button
                  type="button"
                  className="aetheria-button"
                  disabled={busy}
                  onClick={() => void handleSubmitNewTrait()}
                >
                  💾 Lưu Trait Vào Thư Viện
                </button>
              </div>
            </div>
          ) : null}

          <div className="trait-groups-container">
            {groupedTraits.map(([groupName, entries]) => (
              <div key={groupName} className="trait-group-block">
                <div className="chip-group-label">
                  <span>{groupName}</span>
                </div>
                <div className="chip-grid" role="group" aria-label={groupName}>
                  {entries.map((entry) => {
                    const isSelected = selectedInCategory === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        aria-pressed={isSelected}
                        title={entry.prompt}
                        className={`choice-chip ${entry.hasWings ? 'wing-warn' : ''} ${
                          isSelected ? 'selected' : ''
                        }`}
                        onClick={() =>
                          onSelectTrait(activeCategory, isSelected ? undefined : entry.id)
                        }
                      >
                        <span>{entry.label}</span>
                        {entry.hasWings ? <span className="trait-badge-wing">Cánh</span> : null}
                        {entry.builtin === false ? (
                          <span className="trait-badge-custom">Custom</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activePairs.length > 0 ? (
        <div className="trait-summary-strip" aria-label="Công thức Trait đang áp dụng">
          {activePairs.map(({ category, trait }) => (
            <button
              key={category}
              type="button"
              className="trait-active-pill"
              title="Bấm để gỡ khỏi công thức"
              onClick={() => onSelectTrait(category, undefined)}
            >
              <span>
                {TRAIT_CATEGORY_META[category].label.replace(/^\d+\.\s*/, '')}:{' '}
                <strong>{trait.label}</strong>
              </span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
