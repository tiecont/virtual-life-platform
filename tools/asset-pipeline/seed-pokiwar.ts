// Run from the repository root with node --import tsx. Default is export only.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { PostgresAssetReleaseStore } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/infrastructure/store';
import { UniversalAssetReleaseService } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/application/service';
import { r2Inventory } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/infrastructure/r2';
import { changeStudio } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/application/studio';
import { seedCadence } from './seed-cadence';
import recipe from '../../config/gameplay/pokiwar-r18.json';
import timing from '../../specs/pokiwar/animation-timing.json';
import capabilities from '../../assets/style-guide/registries/capabilities.json';

async function main() {
  const catalog = Object.fromEntries(
    await Promise.all(
      ['pets', 'cards', 'loadouts', 'skills', 'campaigns', 'progression'].map(async (key) => [
        key + '_file',
        JSON.parse(await readFile('packages/pokiwar-catalog/data/' + key + '.json', 'utf8')),
      ]),
    ),
  );
  const local = process.argv.includes('--apply-local');
  const { defaults, board, frames, pets, colors } = recipe;
  const profiles: Record<string, unknown> = {};
  const assets = new Set([
    'board/' + board,
    ...Object.values(frames).filter((f): f is string => Boolean(f)).map((f) => 'ui/' + f),
    ...pets.map((id) => 'pet/' + id),
  ]);
  for (const extraType of ['audio', 'arena'] as const) {
    try {
      const entries = await readdir('assets/runtime/' + extraType, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) assets.add(extraType + '/' + entry.name);
      }
    } catch {
      // Optional runtime audio/arena cache directories.
    }
  }
  for (const pet of catalog.pets_file.pets) {
    const path = 'assets/runtime/pet/' + pet.id;
    const rig = pets.includes(pet.id)
      ? JSON.parse(await readFile(path + '/pet-rig.json', 'utf8')).performance
      : null;
    const fx = pets.includes(pet.id)
      ? JSON.parse(await readFile(path + '/runtime_meta.json', 'utf8')).vfx_profile
      : null;
    const effect =
      fx &&
      fx.startsWith('vfx_') &&
      JSON.parse(await readFile(path + '/manifest.json', 'utf8')).asset_dependencies.some(
        (d: { asset_key: string }) => d.asset_key === fx,
      )
        ? fx
        : null;
    if (effect) assets.add('vfx/' + effect);
    const tint = effect
      ? JSON.parse(await readFile('assets/runtime/vfx/' + effect + '/runtime_meta.json', 'utf8')).metadata
          .primary_color
      : colors[pet.element as keyof typeof colors];
    const profile: Record<string, unknown> = { idle: 1 };
    const elementSfx = 'sfx_' + pet.element;
    for (const kind of ['sword_strike', 'elemental_cast', 'rage_skill', 'card_cast', 'guard_buff'] as const) {
      const cadence = seedCadence(pet, kind, !!rig?.offhand, !!rig?.emitter);
      const soundSlot =
        kind === 'card_cast'
          ? 'sfx_card'
          : ['sfx_fire', 'sfx_water', 'sfx_wood', 'sfx_metal', 'sfx_earth'].includes(elementSfx)
            ? elementSfx
            : undefined;
      profile[kind] = {
        ...cadence,
        tint,
        effect,
        opacity: 1,
        linger: 1,
        shake: 1,
        ...(assets.has('audio/' + soundSlot) && soundSlot ? { soundSlot } : {}),
      };
    }
    profiles[pet.id] = profile;
  }
  const body = { catalog, timing, profiles, defaults, board, frames };
  if (!local) {
    await writeFile('artifacts/pokiwar-import.json', JSON.stringify(body));
    console.log('Created artifacts/pokiwar-import.json for operator review');
    return;
  }
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (
    url.hostname !== '127.0.0.1' ||
    url.search ||
    !url.pathname.endsWith('_dev') ||
    process.env.NODE_ENV === 'production'
  )
    throw Error('Local development database only');
  const pool = new Pool({ connectionString: url.href });
  try {
    const state = await pool.query('SELECT latest FROM pokiwar_studio_state WHERE singleton');
    const expected = Number(state.rows[0].latest);
    const service = new UniversalAssetReleaseService(
      new PostgresAssetReleaseStore(pool),
      capabilities,
      r2Inventory(),
    );
    const active = (await service.listCatalog()).assets;
    // Replace only explicitly pinned, already approved Pet versions. Never reseed operator edits.
    const requested = process.argv.slice(2).filter((s) => s.startsWith('--release-pet='));
    if (requested.length) {
      if (!expected || process.argv.length !== 3 + requested.length)
        throw Error('Use --apply-local and --release-pet=key@current@candidate only');
      const items = requested.map((arg) => {
        const match =
          /^--release-pet=([a-z0-9_]+)@(v\d+\.\d+\.\d+-[a-f0-9]{8})@(v\d+\.\d+\.\d+-[a-f0-9]{8})$/.exec(arg);
        if (!match) throw Error('Expected key@current@candidate');
        const [, id, previous, version] = match;
        if (
          !pets.includes(id) ||
          !active.some(
            (a) => a.asset_type === 'pet' && a.asset_key === id && a.active_version === previous,
          ) ||
          previous === version
        )
          throw Error('Unexpected active Pet version for ' + id);
        return { asset_type: 'pet' as const, asset_key: id, version };
      });
      if (new Set(items.map((i) => i.asset_key)).size !== items.length) throw Error('Repeated Pet');
      for (const item of items) {
        const manifest = JSON.parse(
          await readFile('assets/runtime/pet/' + item.asset_key + '/manifest.json', 'utf8'),
        );
        const qa = manifest.qa_report;
        if (
          manifest.asset_type !== item.asset_type ||
          manifest.asset_key !== item.asset_key ||
          manifest.version !== item.version ||
          qa?.validated !== true ||
          !Number.isInteger(qa.sim_matches) ||
          qa.sim_matches < 20 ||
          qa.sim_crashes !== 0
        )
          throw Error('Candidate or QA mismatch for ' + item.asset_key);
      }
      console.log(await service.executeRelease({ items, actor: 'local-studio-import' }));
      return;
    }
    if (expected && !process.argv.includes('--reseed-local')) {
      // Upgrade the original studio snapshot once. Retain operator edits.
      const old = (
        await pool.query(
          "SELECT body FROM pokiwar_studio_versions WHERE id=$1 AND action IN ('publish','rollback')",
          [expected],
        )
      ).rows[0]?.body;
      if (!old) throw Error('Resolve draft in Admin Portal first.');
      if (process.argv.includes('--sync-approved')) {
        const released = new Set(
          (
            await pool.query("SELECT asset_key FROM game_assets WHERE asset_type='pet' AND status='released'")
          ).rows.map((row) => row.asset_key),
        );
        const additions = pets.filter((id) => !released.has(id));
        if (!additions.length) throw Error('No new approved Pet bundles.');
        for (const id of additions) {
          const manifest = JSON.parse(await readFile('assets/runtime/pet/' + id + '/manifest.json', 'utf8'));
          const qa = manifest.qa_report;
          if (!old.profiles[id] || !qa.validated || qa.sim_matches < 20 || qa.sim_crashes !== 0)
            throw Error('Missing profile or QA for ' + id);
          for (const [key, slot] of Object.entries(old.profiles[id])) {
            if (typeof slot !== 'object' || slot === null || !('effect' in slot) || slot.effect !== null)
              continue;
            slot.effect = (profiles[id] as Record<string, { effect: string | null }>)[key].effect;
          }
        }
      } else if (!old.catalog.progression_file.combat && process.argv.includes('--upgrade-rules')) {
        old.catalog.progression_file.combat = catalog.progression_file.combat;
      } else throw Error('Already initialized. Use Admin Portal.');
      Object.assign(body, old);
    }
    const items = await Promise.all(
      [...assets].map(async (path) => {
        const { asset_type, asset_key, version } = JSON.parse(
          await readFile('assets/runtime/' + path + '/manifest.json', 'utf8'),
        );
        return { asset_type, asset_key, version };
      }),
    );
    const pending = items.filter(
      (i) =>
        !active.some(
          (a) =>
            a.asset_type === i.asset_type && a.asset_key === i.asset_key && a.active_version === i.version,
        ),
    );
    const actor = 'local-studio-import';
    if (
      process.argv.includes('--sync-approved') &&
      pending.some((i) => active.some((a) => a.asset_type === i.asset_type && a.asset_key === i.asset_key))
    )
      throw Error('Use Admin for version changes.');
    if (pending.length) await service.executeRelease({ items: pending, actor });
    const tx = await pool.connect();
    try {
      await tx.query('BEGIN');
      const draft = await changeStudio(tx, actor, { action: 'draft', expected, body });
      console.log(await changeStudio(tx, actor, { action: 'publish', expected: draft.revision }));
      await tx.query('COMMIT');
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    } finally {
      tx.release();
    }
  } finally {
    await pool.end();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
