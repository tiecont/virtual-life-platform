import bespokeFile from '../../../../../../packages/pokiwar-catalog/data/bespoke-choreography.json';
import type { BespokeBadgeInfo } from './model';
import Studio from './studio';
export const dynamic = 'force-dynamic';

type RawBespokeEntry = {
  petId: string;
  rig?: { stance?: string; detachedParts?: { id: string; behavior: string }[] | null };
  vfx?: {
    basic?: { motif?: string };
    ultimate?: { motif?: string; atmosphereKind?: string } | null;
  };
  rankPreviewUltimate?: { motif?: string; atmosphereKind?: string } | null;
};

const bespokeBadges: Record<string, BespokeBadgeInfo> = Object.fromEntries(
  ((bespokeFile as { entries?: RawBespokeEntry[] }).entries ?? []).map((entry) => [
    entry.petId,
    {
      stance: entry.rig?.stance,
      satCount: entry.rig?.detachedParts?.length ?? 0,
      motif: entry.vfx?.ultimate?.motif ?? entry.vfx?.basic?.motif,
      atmosphereKind: entry.vfx?.ultimate?.atmosphereKind,
      hasRankPreviewUltimate: Boolean(entry.rankPreviewUltimate),
      previewMotif: entry.rankPreviewUltimate?.motif,
      previewAtmosphereKind: entry.rankPreviewUltimate?.atmosphereKind,
    },
  ]),
);

export default function Page() {
  return (
    <Studio
      game={
        process.env.POKIWAR_GAME_ORIGIN ||
        (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:5178' : '')
      }
      bespokeBadges={bespokeBadges}
    />
  );
}
