'use client';

import { useEffect, useRef, useState } from 'react';
import { createPetLayerRig, validatePetLayerRig, type FlowPet, type PetArenaTier, type RigArchetype, type RigDraftBundle } from '@aetheria/pet-layer-rig';
import { useAdminSession } from '../../../../../operations/modules/shell/presentation/admin-session-context';
import type { StudioTab } from '../constants';
import { FlowLayerIntake } from './flow-layer-intake';
import { MotionEditor } from './motion-editor';
import { LiveRigPreview } from './live-rig-preview';

export default function LayerRigTools({ tab, petKey, pet, catalogArchetype, tier, sourceUrl, busy, canSave, allowWings, hasSaved, onSave }: {
  tab: StudioTab;
  petKey: string;
  pet: Omit<FlowPet, 'archetype'>;
  catalogArchetype?: RigArchetype;
  tier: PetArenaTier;
  sourceUrl: string;
  busy: boolean;
  canSave: boolean;
  allowWings: boolean;
  hasSaved: boolean;
  onSave: (bundle: RigDraftBundle) => Promise<void>;
}) {
  const { adminFetch } = useAdminSession();
  const [bundle, setBundle] = useState<RigDraftBundle>(() => ({ rig: createPetLayerRig(catalogArchetype ?? (allowWings ? 'flyer' : 'walker')), parts: {} }));
  const [loadError, setLoadError] = useState('');
  const edited = useRef(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (tab === 'intake' || tab === 'blueprint') setOpened(true);
  }, [tab]);
  useEffect(() => {
    if (!opened || !petKey || !hasSaved || edited.current) return;
    const controller = new AbortController();
    void adminFetch('/api/admin/assets/pet/' + encodeURIComponent(petKey) + '/intake', {
      signal: controller.signal,
    }).then(async (response) => {
      const data = await response.json() as { rigBundle?: RigDraftBundle; message?: string };
      if (!response.ok) throw new Error(data.message ?? 'Không đọc được rig đã lưu');
      if (data.rigBundle && validatePetLayerRig(data.rigBundle.rig).valid && !edited.current) {
        const { rig, parts } = data.rigBundle;
        const preset = createPetLayerRig(catalogArchetype ?? rig.archetype);
        setBundle({ rig: { ...rig, archetype: preset.archetype, layers: preset.layers.map((layer) => rig.layers.find(({ role }) => role === layer.role) ?? layer) }, parts });
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Không đọc được rig đã lưu');
    });
    return () => controller.abort();
  }, [adminFetch, opened, petKey, hasSaved, catalogArchetype]);

  function edit(update: (current: RigDraftBundle) => RigDraftBundle) {
    edited.current = true;
    setBundle(update);
  }

  if (tab !== 'intake' && tab !== 'blueprint') return null;
  return (
    <>
      {loadError && <p role="status">{loadError}</p>}
      {tab === 'intake' ? (
        <FlowLayerIntake pet={{ ...pet, archetype: bundle.rig.archetype }} bundle={bundle} sourceUrl={sourceUrl}
          busy={busy} allowWings={allowWings} catalogBound={Boolean(catalogArchetype)}
          onArchetype={(archetype) => edit((current) => {
            const preset = createPetLayerRig(archetype);
            return { ...current, rig: { ...preset, layers: preset.layers.map((layer) => current.rig.layers.find(({ role }) => role === layer.role) ?? layer) } };
          })}
          onParts={(parts) => edit((current) => ({ ...current, parts: { ...current.parts, ...parts } }))} />
      ) : (
        <>
        <MotionEditor bundle={bundle} busy={busy} onChange={(performance) => edit(current => ({
          ...current, rig: { ...current.rig, performance },
        }))} />
        <LiveRigPreview petKey={petKey} bundle={bundle} tier={tier} allowWings={allowWings} busy={busy} canSave={canSave} onSave={onSave}
          onLayer={(layer) => edit((current) => ({ ...current, rig: { ...current.rig, layers: current.rig.layers.map((entry) => entry.role === layer.role ? layer : entry) } }))} />
        </>
      )}
    </>
  );
}
