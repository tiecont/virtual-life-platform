'use client';

import { useEffect, useState } from 'react';
import type { MotionRig } from '@aetheria/asset-manifest-core';
import type { PetDesignAxes } from '@aetheria/pet-prompt-compiler';
import { applyConceptDirection, getConceptDirections } from '../helpers/concept-directions';
import type { PokiwarStudioPet } from '../helpers/pokiwar-catalog';

export default function ConceptDirections({
  pet,
  activeDirection,
  motionRig,
  usedDirections,
  onApply,
}: {
  pet: PokiwarStudioPet;
  activeDirection: string | undefined;
  motionRig: MotionRig;
  usedDirections: Readonly<Record<string, readonly string[]>>;
  onApply: (patch: Partial<PetDesignAxes>) => void;
}) {
  const storageKey = `pokiwar:concept-shortlist:v1:${pet.id}`;
  const directions = getConceptDirections(pet.element);
  const [rejected, setRejected] = useState<Record<string, string>>({});
  const [editingReason, setEditingReason] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>;
      setRejected(Object.fromEntries(directions.flatMap(({ id }) =>
        typeof saved?.[id] === 'string' ? [[id, saved[id]]] : [],
      )));
    } catch {
      setRejected({});
    }
  }, [directions, storageKey]);

  function saveRejection(id: string, message: string) {
    const updated = { ...rejected };
    if (message) updated[id] = message;
    else delete updated[id];
    if (message && activeDirection === id) onApply({ concept_brief: undefined });
    setRejected(updated);
    setEditingReason('');
    setReason('');
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // Keep the working shortlist available if browser storage is disabled.
    }
  }

  if (!directions.length) return null;

  return (
    <section className="studio-section studio-concept-directions" aria-label="Hướng tạo hình">
      <h3>Hướng tạo hình</h3>
      <p className="muted">So sánh hình bóng và biểu cảm trước khi copy prompt sang Flow.</p>
      <ul>
        {directions.map((direction) => {
          const rejectedReason = rejected[direction.id];
          const active = activeDirection === direction.id;
          const usedBy = usedDirections[direction.id];
          return (
            <li key={direction.id}>
              <strong>{direction.title}</strong>
              <p>{direction.idea}</p>
              {usedBy?.length ? <p className="muted">Cùng hướng với {usedBy.join(', ')}.</p> : null}
              {rejectedReason ? (
                <>
                  <p className="muted">Đã loại · {rejectedReason}</p>
                  <button type="button" className="aetheria-button secondary" onClick={() => saveRejection(direction.id, '')}>
                    Khôi phục
                  </button>
                </>
              ) : editingReason === direction.id ? (
                <form onSubmit={(event) => {
                  event.preventDefault();
                  if (reason.trim()) saveRejection(direction.id, reason.trim());
                }}>
                  <label>
                    Lý do loại
                    <input className="aetheria-field" required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
                  </label>
                  <button className="aetheria-button secondary" type="submit">Lưu lý do</button>
                  <button className="aetheria-button secondary" type="button" onClick={() => setEditingReason('')}>Hủy</button>
                </form>
              ) : (
                <div className="preset-strip">
                  <button
                    type="button"
                    className="aetheria-button secondary"
                    aria-pressed={active}
                    disabled={active}
                    onClick={() => onApply(applyConceptDirection(pet, direction, motionRig))}
                  >
                    {active ? 'Đang dùng' : 'Dùng hướng này'}
                  </button>
                  <button
                    type="button"
                    className="aetheria-button secondary"
                    onClick={() => {
                      setReason('');
                      setEditingReason(direction.id);
                    }}
                  >
                    Loại
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
