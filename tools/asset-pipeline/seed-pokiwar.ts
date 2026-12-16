// Run from the repository root with node --import tsx. Default is export only.
import { readFile, writeFile } from 'node:fs/promises';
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
  const assets = new Set(['board/' + board, 'ui/' + frames.earth, ...pets.map((id) => 'pet/' + id)]);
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
    for (const kind of ['sword_strike', 'elemental_cast', 'rage_skill', 'card_cast', 'guard_buff'] as const) {
      const cadence = seedCadence(pet, kind, !!rig?.offhand, !!rig?.emitter);
      profile[kind] = { ...cadence, tint, effect, opacity: 1, linger: 1, shake: 1 };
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
    if (expected) {
      // Upgrade the original studio snapshot once. Retain operator edits.
      const old = (
        await pool.query(
          "SELECT body FROM pokiwar_studio_versions WHERE id=$1 AND action IN ('publish','rollback')",
          [expected],
        )
      ).rows[0]?.body;
      if (!old || old.catalog.progression_file.combat || !process.argv.includes('--upgrade-rules'))
        throw Error('Already initialized. Use Admin Portal.');
      old.catalog.progression_file.combat = catalog.progression_file.combat;
      Object.assign(body, old);
    }
    const service = new UniversalAssetReleaseService(
      new PostgresAssetReleaseStore(pool),
      capabilities,
      r2Inventory(),
    );
    const active = (await service.listCatalog()).assets;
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
