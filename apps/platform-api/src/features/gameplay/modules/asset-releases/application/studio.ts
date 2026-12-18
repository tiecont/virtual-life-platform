import { z } from 'zod';
import { PET_RANKS, POKIWAR_AUDIO_SLOTS } from '@aetheria/asset-manifest-core';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DomainError } from '../../../../../shared/common/errors';

const ms = z.number().int().min(1).max(15000),
  px = z.number().min(0).max(512),
  fraction = z.number().min(0).max(1);
const timing = z.strictObject({
  schema_version: z.literal(1),
  playback: z.strictObject({
    speed_presets: z.array(z.number().min(0.25).max(4)).min(1).max(8),
    hit_stop_speed_scale: fraction,
  }),
  swap: z.strictObject({ duration_ms: ms, reject_bounce_ms: ms, easing: z.literal('easeOutCubic') }),
  match_clear: z.strictObject({
    anticipate_pulse_ms: ms,
    burst_ms: ms,
    stagger_per_cluster_ms: ms,
    match4_banner_ms: ms,
  }),
  energy_orb: z.strictObject({ flight_ms: ms, stagger_per_orb_ms: ms, arc_height_px: px, bar_flash_ms: ms }),
  card_cutin: z.strictObject({ enter_ms: ms, hold_ms: ms, exit_ms: ms, backdrop_dim_alpha: fraction }),
  gem_transform: z.strictObject({ wave_ms: ms, flash_ms: ms, stagger_per_cell_ms: ms }),
  resource_drain: z.strictObject({ flight_ms: ms, stagger_ms: ms }),
  pet_action: z.strictObject({
    windup_ms: ms,
    focus_ms: ms,
    settle_ms: ms,
    lunge_ms: ms,
    cast_pose_ms: ms,
    recover_ms: ms,
    lunge_distance_px: px,
  }),
  impact: z.strictObject({
    hit_stop_light_ms: ms,
    hit_stop_medium_ms: ms,
    hit_stop_heavy_ms: ms,
    screen_shake_ms: ms,
    shake_px_light: px,
    shake_px_medium: px,
    shake_px_heavy: px,
    damage_number_pop_ms: ms,
    hit_flash_ms: ms,
    vfx_linger_ms: ms,
  }),
  board_refill: z.strictObject({ fall_ms: ms, bounce_settle_ms: ms }),
  cascade: z.strictObject({ pause_between_waves_ms: ms, tally_ms: ms, tally_stagger_ms: ms }),
  deadlock: z.strictObject({ banner_ms: ms, shuffle_ms: ms }),
  turn: z.strictObject({ extra_turn_banner_ms: ms, handoff_pause_ms: ms, ai_think_delay_ms: ms }),
  pet_idle: z.strictObject({
    breath_cycle_ms: ms,
    breath_scale_y: fraction,
    float_cycle_ms: ms,
    float_amplitude_px: px,
  }),
  audio: z.strictObject({
    combo_pitch_step_semitones: z.number().min(0).max(24),
    combo_pitch_max_semitones: z.number().min(0).max(24),
    match_sfx_gain: fraction,
    impact_sfx_gain: fraction,
  }),
});
const key = z.string().regex(/^[a-z][a-z0-9_-]{1,95}$/);
const multiplier = z.number().min(0.2).max(4);
const cue = z.strictObject({
  focus: multiplier,
  load: multiplier,
  release: multiplier,
  recover: multiplier,
  settle: multiplier,
  tint: z.string().regex(/^#[0-9a-f]{6}$/i),
  opacity: fraction,
  linger: multiplier,
  shake: z.number().min(0).max(3),
  effect: key.nullable(),
  sound: fraction.optional(),
  soundSlot: z
    .enum(POKIWAR_AUDIO_SLOTS)
    .refine((slot) => slot.startsWith('sfx_'))
    .optional(),
  soundAt: fraction.optional(),
  flash: fraction.optional(),
  joints: z
    .record(
      z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/),
      z.strictObject({
        at: fraction,
        angle: z.number().min(-45).max(45),
        x: z.number().min(-64).max(64),
        y: z.number().min(-64).max(64),
      }),
    )
    .optional(),
});
const profile = z.strictObject({
  idle: multiplier,
  sword_strike: cue,
  elemental_cast: cue,
  rage_skill: cue,
  card_cast: cue,
  guard_buff: cue,
});
const bodySchema = z.strictObject({
  catalog: z
    .record(z.string(), z.unknown())
    .refine((data) => !JSON.stringify(data).includes('<'), 'Catalog must contain plain text'),
  timing,
  profiles: z.record(key, profile),
  defaults: z.strictObject({ player: key, opponent: key, starter: key }),
  board: key,
  frames: z.record(z.enum(['earth', 'water', 'wood', 'fire', 'metal']), key.nullable()),
});
export const commandSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('draft'),
    expected: z.number().int().nonnegative(),
    body: bodySchema,
    validateOnly: z.literal(true).optional(),
  }),
  z.strictObject({ action: z.literal('publish'), expected: z.number().int().positive() }),
  z.strictObject({
    action: z.literal('rollback'),
    expected: z.number().int().positive(),
    target: z.number().int().positive(),
  }),
]);
function invalid(message: string): never {
  throw new DomainError('INVALID_REQUEST', 422, message);
}
async function checkEngine(catalog: unknown) {
  const binary = process.env.POKIWAR_VALIDATOR_BINARY;
  if (!binary) throw new DomainError('INVALID_REQUEST', 503, 'Missing Pokiwar validator');
  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      binary,
      ['--check-catalog'],
      { timeout: 5000, maxBuffer: 32768, env: {} },
      (error, stdout, stderr) => {
        if (error || stdout.trim() !== 'valid')
          reject(new DomainError('INVALID_REQUEST', 422, 'Catalog: ' + stderr.slice(0, 500)));
        else resolve();
      },
    );
    child.stdin?.on('error', reject);
    child.stdin?.end(JSON.stringify(catalog));
  });
}
export function studioSoundSlots(
  rows: { asset_type: string; asset_key: string; active_manifest: { files: { path: string }[] } }[],
) {
  return POKIWAR_AUDIO_SLOTS.filter(
    (slot) =>
      slot.startsWith('sfx_') &&
      rows.some(
        (row) =>
          row.asset_type === 'audio' &&
          (row.asset_key === slot || row.asset_key === 'pokiwar_audio') &&
          row.active_manifest.files.some(({ path }) =>
            ['ogg', 'mp3', 'wav'].some(
              (ext) => path === slot + '.' + ext || path === 'audio/' + slot + '.' + ext,
            ),
          ),
      ),
  );
}

export async function changeStudio(tx: PoolClient, actor: string, raw: unknown) {
  const command = commandSchema.parse(raw);
  const { action, expected } = command;
  const origin = action === 'rollback' ? command.target : expected || null;
  const prior =
    action === 'draft'
      ? null
      : (await tx.query('SELECT body,action FROM pokiwar_studio_versions WHERE id=$1', [origin])).rows[0];
  if (
    (action === 'publish' && prior?.action !== 'draft') ||
    (action === 'rollback' && (!prior || prior.action === 'draft'))
  )
    invalid('Invalid revision');
  const body = action === 'draft' ? command.body : bodySchema.parse(prior.body);
  await checkEngine(body.catalog);
  const pets = z
    .object({
      pets: z.array(
        z.object({
          id: key,
          name: z
            .string()
            .trim()
            .min(1)
            .max(80)
            .regex(/^[^<>&]+$/),
          rank: z.enum(PET_RANKS),
          form: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          evolves_from: z.string().nullable(),
        }),
      ),
    })
    .parse(body.catalog.pets_file).pets;
  const ids = new Set(pets.map((p) => p.id));
  if (
    Object.values(body.defaults).some((id) => !ids.has(id)) ||
    !pets.some((p) => p.id === body.defaults.starter && p.form === 1 && !p.evolves_from)
  )
    invalid('Invalid starting Pets');
  if (Object.keys(body.profiles).length !== ids.size || pets.some((p) => !body.profiles[p.id]))
    invalid('Missing motion profile');
  const head = (await tx.query('SELECT latest FROM pokiwar_studio_state WHERE singleton FOR UPDATE')).rows[0];
  if (Number(head.latest) !== expected)
    throw new DomainError('INVALID_REQUEST', 409, 'Phiên bản đã thay đổi. Tải lại trước khi lưu.');
  if (action === 'draft' && command.validateOnly)
    return { revision: expected, catalogVersion: null, validated: true };
  const publish = action !== 'draft';
  if (publish) {
    await tx.query('SELECT singleton FROM game_catalog_state WHERE singleton FOR UPDATE');
    const rows = (
      await tx.query("SELECT asset_key,asset_type,active_manifest FROM game_assets WHERE status='released'")
    ).rows;
    function requireAsset(type: string, id: string, path: string) {
      const asset = rows.find((a) => a.asset_type === type && a.asset_key === id);
      if (!asset?.active_manifest.files.some((f: { path: string }) => f.path === path))
        invalid('Missing released asset ' + id + '/' + path);
    }
    for (const role of ['sword', 'mana', 'shield', 'rage', 'elemental'])
      requireAsset('board', body.board, role + '.png');
    for (const frame of Object.values(body.frames)) if (frame) requireAsset('ui', frame, 'frame.png');
    const availableSounds = studioSoundSlots(rows);
    for (const p of Object.values(body.profiles))
      for (const slot of Object.values(p)) {
        if (typeof slot === 'number') continue;
        if (slot.soundSlot && !availableSounds.includes(slot.soundSlot))
          invalid('Missing released SFX ' + slot.soundSlot);
        if (slot.effect) requireAsset('vfx', slot.effect, 'impact.webp');
      }
  }
  const json = JSON.stringify(body);
  const digest = createHash('sha256').update(json).digest('hex');
  const { id } = (
    await tx.query(
      'INSERT INTO pokiwar_studio_versions(action,origin,actor,body,digest) VALUES($1,$2,$3,$4::jsonb,$5) RETURNING id',
      [action, origin, actor, json, digest],
    )
  ).rows[0];
  await tx.query(
    'UPDATE pokiwar_studio_state SET latest=$1, published=CASE WHEN $2 THEN $1 ELSE published END WHERE singleton',
    [id, publish],
  );
  const catalogVersion = publish
    ? Number(
        (
          await tx.query(
            'UPDATE game_catalog_state SET active_catalog_version=active_catalog_version+1,updated_at=now() WHERE singleton RETURNING active_catalog_version',
          )
        ).rows[0].active_catalog_version,
      )
    : null;
  return { revision: Number(id), digest, catalogVersion };
}
