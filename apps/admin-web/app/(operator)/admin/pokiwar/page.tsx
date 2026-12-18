import bespokeFile from '../../../../../../packages/pokiwar-catalog/data/bespoke-choreography.json';
import type { BespokeBadgeInfo, SkillChoreographySummary } from './model';
import Studio from './studio';
export const dynamic = 'force-dynamic';

type RawVfxTier = {
  motif?: string;
  trajectory?: string;
  salvoCount?: number;
  scaleMul?: number;
  atmosphereKind?: string;
};

type RawBespokeEntry = {
  petId: string;
  rig?: {
    stance?: string;
    facingInArt?: string;
    detachedParts?: { id: string; behavior: string }[] | null;
  };
  vfx?: {
    basic?: RawVfxTier | null;
    elemental?: RawVfxTier | null;
    rage?: RawVfxTier | null;
    ultimate?: RawVfxTier | null;
  };
  rankPreviewUltimate?: { motif?: string; atmosphereKind?: string } | null;
};

function resolveDeliveryClass(trajectory?: string): 'dash' | 'wave' | 'field' {
  switch (trajectory) {
    case 'melee_arc_cleave':
    case 'polearm_pierce_rush':
    case 'zigzag_phantom_blitz':
      return 'dash';
    case 'ground_erupting_wave':
      return 'field';
    default:
      return 'wave';
  }
}

function resolveImpactArchetype(motif?: string): string {
  switch (motif) {
    case 'obsidian_crescent_blade':
    case 'royal_runesword':
    case 'cyber_floating_blades':
    case 'jade_tonfa_blades':
      return 'anime_cross_cleave';
    case 'twin_cavalry_lances':
    case 'imperial_tassel_spear':
    case 'prismatic_unicorn_horn':
    case 'abyssal_imp_trident':
    case 'celestial_star_lance':
      return 'mach_pierce_through';
    case 'ruyi_jingu_staff':
    case 'blazing_dragon_fist':
    case 'yeti_chained_glacier':
    case 'tectonic_horn_monolith':
    case 'amethyst_crystal_spires':
      return 'crater_pillar_shatter';
    case 'yin_yang_dragon_cannons':
    case 'mecha_pincer_railgun':
    case 'rhombus_prism_sigils':
      return 'plasma_beam_vaporize';
    case 'siren_tidal_symphony':
    case 'nine_tail_frost_fox':
    case 'starlight_ice_scepter':
      return 'tidal_frost_eruption';
    case 'crystal_tarot_cards':
    case 'sapphire_spider_web':
    case 'golden_soul_chains':
    case 'gothic_ribbon_phantom':
      return 'arcane_chain_seal_burst';
    default:
      return 'tempest_feather_blossom_vortex';
  }
}

function summarizeSkill(tier?: RawVfxTier | null): SkillChoreographySummary | null {
  if (!tier || !tier.motif) return null;
  const trajectory = tier.trajectory ?? 'linear_beam_pierce';
  return {
    deliveryMode: resolveDeliveryClass(trajectory),
    motif: tier.motif,
    trajectory,
    impactArchetype: resolveImpactArchetype(tier.motif),
    salvoCount: tier.salvoCount ?? 1,
    scaleMul: tier.scaleMul ?? 1,
  };
}

const bespokeBadges: Record<string, BespokeBadgeInfo> = Object.fromEntries(
  ((bespokeFile as { entries?: RawBespokeEntry[] }).entries ?? []).map((entry) => [
    entry.petId,
    {
      stance: entry.rig?.stance,
      facingInArt: entry.rig?.facingInArt,
      satCount: entry.rig?.detachedParts?.length ?? 0,
      motif: entry.vfx?.ultimate?.motif ?? entry.vfx?.basic?.motif,
      atmosphereKind: entry.vfx?.ultimate?.atmosphereKind,
      hasRankPreviewUltimate: Boolean(entry.rankPreviewUltimate),
      previewMotif: entry.rankPreviewUltimate?.motif,
      previewAtmosphereKind: entry.rankPreviewUltimate?.atmosphereKind,
      skills: {
        basic: summarizeSkill(entry.vfx?.basic),
        elemental: summarizeSkill(entry.vfx?.elemental),
        rage: summarizeSkill(entry.vfx?.rage),
        ultimate: summarizeSkill(entry.vfx?.ultimate),
      },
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
