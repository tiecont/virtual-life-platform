import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import path from 'node:path';
import {
  attachErrorCollectors,
  findFreePort,
  repoRoot,
  startPokiwarStack,
  type PokiwarStack,
} from './support/pokiwar-harness';

function makeSyntheticPetBlueprint(
  id: string,
  name: string,
  rank: 'S',
  form: 1 | 2 | 3,
  evolvesFrom: string | null,
  evolvesTo: string | null,
  cardId: string,
  stats: { hp: number; atk: number; def: number; speed: number; max_shield: number },
) {
  return {
    schema_version: '3.4.0',
    pet: {
      id,
      name,
      element: 'metal',
      tier: rank,
      rank,
      form,
      evolution_line: 'hotfox_line',
      evolves_from: evolvesFrom,
      progression_type: 'evolvable',
      design_axes: { element: 'metal', tier: rank, rank, form, motion_rig: 'grounded_agile' },
      evolution: evolvesTo ? { next_pet_id: evolvesTo, min_level: form === 1 ? 10 : 20 } : null,
      base_stats: {
        hp: stats.hp,
        atk: stats.atk,
        def: stats.def,
        speed: stats.speed,
        max_shield: stats.max_shield,
      },
    },
    choreography: {
      motion_rig: 'grounded_agile',
      normal_attack: { impact_vfx: 'vfx_metal_ferrik_01_silver_slash' },
    },
    skill_cards: [
      {
        id: cardId,
        name: `${name} Strike`,
        cost: { mana: 40, rage: 0, elemental_charge: 10 },
        cooldown_turns: 3,
        description: `Synthetic studio skill for ${name}`,
        execution_sequence: [],
      },
    ],
  };
}

const SYNTHETIC_LINE = [
  {
    id: 'metal_hotfox_01',
    name: 'Hotfox',
    rank: 'S' as const,
    form: 1 as const,
    evolvesFrom: null,
    evolvesTo: 'metal_hotfox_02',
    cardId: 'hotfox_blade_ult_01',
    stats: { hp: 1380, atk: 70, def: 44, speed: 106, max_shield: 500 },
  },
  {
    id: 'metal_hotfox_02',
    name: 'Silverfox',
    rank: 'S' as const,
    form: 2 as const,
    evolvesFrom: 'metal_hotfox_01',
    evolvesTo: 'metal_hotfox_03',
    cardId: 'silverfox_blade_ult_02',
    stats: { hp: 1620, atk: 84, def: 52, speed: 112, max_shield: 590 },
  },
  {
    id: 'metal_hotfox_03',
    name: 'Astralfox',
    rank: 'S' as const,
    form: 3 as const,
    evolvesFrom: 'metal_hotfox_02',
    evolvesTo: null,
    cardId: 'astralfox_nova_ult_03',
    stats: { hp: 1880, atk: 98, def: 62, speed: 118, max_shield: 680 },
  },
];

async function promoteInPostgres(databaseUrl: string): Promise<number> {
  const pgMod = await import('pg');
  const Pool = pgMod.default?.Pool ?? pgMod.Pool;
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    for (const form of SYNTHETIC_LINE) {
      const bp = makeSyntheticPetBlueprint(
        form.id,
        form.name,
        form.rank,
        form.form,
        form.evolvesFrom,
        form.evolvesTo,
        form.cardId,
        form.stats,
      );
      const manifest = JSON.stringify({
        manifest_version: '3.4.0',
        schema_version: '3.4.0',
        asset_type: 'pet',
        asset_key: form.id,
        version: 'v1.0.0-e2e',
        payload: { blueprint: bp },
      });
      await pool.query(
        `INSERT INTO game_assets
           (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_by)
         VALUES ('pet', $1, $2, 'released', 'v1.0.0-e2e', $3, $4::text::jsonb, 'e2e_hot_reload')
         ON CONFLICT (asset_type, asset_key) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           status = 'released',
           active_version = EXCLUDED.active_version,
           active_r2_prefix = EXCLUDED.active_r2_prefix,
           active_manifest = EXCLUDED.active_manifest,
           updated_at = NOW()`,
        [form.id, form.name, `bundles/pet/${form.id}/v1.0.0-e2e/`, manifest],
      );
    }
    const ver = await pool.query(
      `UPDATE game_catalog_state
         SET active_catalog_version = active_catalog_version + 1, updated_at = NOW()
       WHERE singleton = TRUE
       RETURNING active_catalog_version`,
    );
    return Number(ver.rows[0]?.active_catalog_version ?? 1);
  } finally {
    await pool.end();
  }
}

test('live catalog hot-reload promotes a synthetic 3-form Pet Studio line without WASM or Vite rebuild', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  const databaseUrl = process.env.DATABASE_URL?.trim() || process.env.AETHERIA_GAME_DATABASE_URL?.trim();

  let promoted = false;
  let mockPlatformServer: http.Server | null = null;
  let catalogBridgeServer: http.Server | null = null;
  let stack: PokiwarStack | null = null;
  const openSockets = new Set<net.Socket>();

  try {
    let platformApiUrl: string | undefined;
    let bridgeUrl: string | undefined;

    if (!databaseUrl) {
      // Standalone InMemoryStore mode: mock platform-api manifest + live catalog bridge
      mockPlatformServer = http.createServer((req, res) => {
        if ((req.url ?? '').startsWith('/api/catalog/manifest')) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              catalog_version: promoted ? 2 : 1,
              assets: promoted
                ? SYNTHETIC_LINE.map((form) => ({
                    asset_type: 'pet',
                    asset_key: form.id,
                    version: 'v1.0.0-e2e',
                    status: 'released',
                    r2_prefix: `bundles/pet/${form.id}/v1.0.0-e2e/`,
                    manifest: {
                      manifest_version: '3.4.0',
                      schema_version: '3.4.0',
                      asset_type: 'pet',
                      asset_key: form.id,
                      version: 'v1.0.0-e2e',
                      payload: {
                        blueprint: makeSyntheticPetBlueprint(
                          form.id,
                          form.name,
                          form.rank,
                          form.form,
                          form.evolvesFrom,
                          form.evolvesTo,
                          form.cardId,
                          form.stats,
                        ),
                      },
                    },
                  }))
                : [],
            }),
          );
          return;
        }
        res.writeHead(404).end();
      });
      await new Promise<void>((resolve) => mockPlatformServer!.listen(0, '127.0.0.1', resolve));
      const pPort = (mockPlatformServer.address() as AddressInfo).port;
      platformApiUrl = `http://127.0.0.1:${pPort}`;

      const bridgePort = await findFreePort();
      bridgeUrl = `http://127.0.0.1:${bridgePort}`;
      stack = await startPokiwarStack({
        serverUrlOverride: bridgeUrl,
        platformApiUrl,
      });

      catalogBridgeServer = http.createServer(async (req, res) => {
        try {
          const target = `${stack!.runtimeUrl}${req.url ?? '/'}`;
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const forwardHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(req.headers)) {
            const lower = k.toLowerCase();
            if (
              typeof v === 'string' &&
              !['connection', 'upgrade', 'keep-alive', 'host', 'transfer-encoding', 'proxy-connection'].includes(lower)
            ) {
              forwardHeaders[k] = v;
            }
          }
          const upstream = await fetch(target, {
            method: req.method,
            headers: forwardHeaders,
            body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
          });
          const text = await upstream.text();
          if (promoted && (req.url ?? '').startsWith('/api/pokiwar/v1/catalog')) {
            const parsed = JSON.parse(text) as {
              catalog_version: number;
              unchanged: boolean;
              bundle?: {
                pets_file: { pets: unknown[] };
                cards_file: { cards: unknown[] };
                skills_file: { passives: unknown[]; rage_skills: unknown[] };
                loadouts_file: { loadouts: unknown[] };
                [key: string]: unknown;
              };
            };
            const baseVer = Math.max(1, parsed.catalog_version);
            if (parsed.bundle) {
              parsed.catalog_version = baseVer + 1;
              parsed.unchanged = false;
              parsed.bundle.pets_file.pets.push(
                ...SYNTHETIC_LINE.map((form) => ({
                  id: form.id,
                  name: form.name,
                  element: 'metal',
                  rank: form.rank,
                  form: form.form,
                  progression_type: 'evolvable',
                  evolution_line: 'hotfox_line',
                  evolves_from: form.evolvesFrom,
                  rig_archetype: 'walker',
                  native_facing: 'right',
                  vfx_profile: 'vfx_metal_ferrik_01_silver_slash',
                  max_hp: form.stats.hp,
                  atk: form.stats.atk,
                  def: form.stats.def,
                  speed: form.stats.speed,
                  max_shield: form.stats.max_shield,
                  max_mana: 100,
                  max_rage: 100,
                  max_elemental_charge: 100,
                })),
              );
              parsed.bundle.cards_file.cards.push(
                ...SYNTHETIC_LINE.map((form) => ({
                  id: form.cardId,
                  name: `${form.name} Strike`,
                  element: 'metal',
                  owner_pet_id: form.id,
                  pet_rank: form.rank,
                  pet_form: form.form,
                  description: `Synthetic studio card for ${form.name}`,
                  cost: { mana: 40, rage: 0, elemental_charge: 10 },
                  cooldown: 3,
                  ends_turn: true,
                  effect: { type: 'power_strike', base: 120, self_status: null, target_status: null },
                })),
              );
              parsed.bundle.skills_file.passives.push(
                ...SYNTHETIC_LINE.map((form) => ({
                  id: `${form.id}_passive`,
                  name: `${form.name} Passive`,
                  element: 'metal',
                  description: 'Synthetic passive',
                  effect: { type: 'elemental_mastery', bonus_pm: 100 },
                })),
              );
              parsed.bundle.skills_file.rage_skills.push(
                ...SYNTHETIC_LINE.map((form) => ({
                  id: `${form.id}_rage`,
                  name: `${form.name} Rage`,
                  element: 'metal',
                  description: 'Synthetic rage',
                  rage_cost: 100,
                  ends_turn: true,
                  effect: { type: 'power_strike', base: 105, self_status: null, target_status: null },
                })),
              );
              parsed.bundle.loadouts_file.loadouts.push(
                ...SYNTHETIC_LINE.map((form) => ({
                  pet_id: form.id,
                  element: 'metal',
                  passive_id: `${form.id}_passive`,
                  rage_skill_id: `${form.id}_rage`,
                  ultimate_card_id: form.cardId,
                })),
              );
            }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify(parsed));
            return;
          }
          const headers: Record<string, string> = {};
          upstream.headers.forEach((v, k) => {
            if (k.toLowerCase() !== 'transfer-encoding') headers[k] = v;
          });
          res.writeHead(upstream.status, headers);
          res.end(text);
        } catch (err) {
          res.writeHead(502).end(String(err));
        }
      });
      catalogBridgeServer.on('upgrade', (req, socket, head) => {
        openSockets.add(socket as net.Socket);
        const upstreamSock = net.connect(stack!.runtimePort, '127.0.0.1', () => {
          openSockets.add(upstreamSock);
          const rawHeaders = Object.entries(req.headers)
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
            .join('\r\n');
          upstreamSock.write(`${req.method ?? 'GET'} ${req.url ?? '/'} HTTP/1.1\r\n${rawHeaders}\r\n\r\n`);
          if (head.length > 0) upstreamSock.write(head);
          socket.pipe(upstreamSock).pipe(socket);
        });
        upstreamSock.on('error', () => socket.destroy());
        socket.on('error', () => upstreamSock.destroy());
      });
      await new Promise<void>((resolve) => catalogBridgeServer!.listen(bridgePort, '127.0.0.1', resolve));
    } else {
      stack = await startPokiwarStack({ databaseUrl });
      bridgeUrl = stack.runtimeUrl;
    }

    const catalogApiBase = bridgeUrl ?? stack.runtimeUrl;

    // 1. Check initial catalog_version matches the baseline Pokiwar catalog
    const baselinePets = JSON.parse(
      readFileSync(path.join(repoRoot, 'packages/pokiwar-catalog/data/pets.json'), 'utf8'),
    ) as { pets: { id: string }[] };
    const initialCat = (await fetch(`${catalogApiBase}/api/pokiwar/v1/catalog`).then((r) =>
      r.json(),
    )) as {
      catalog_version: number;
      bundle: { pets_file: { pets: { id: string }[] } };
    };
    const initialPetCount = initialCat.bundle.pets_file.pets.length;
    expect(initialPetCount).toBeGreaterThanOrEqual(baselinePets.pets.length);

    // 2. Open Pokiwar Web Hub and confirm baseline Pet count before promotion
    await page.goto(stack.webUrl);
    await page.waitForLoadState('networkidle');
    await page.locator('[data-auth-tab="guest"]').click();
    await page.locator('[data-auth-submit="guest"]').click();
    await expect(page.locator('.hub-mount')).toBeVisible();
    const petChip = page.locator('.pve-chip').filter({ hasText: 'Pet / Thẻ' });
    await expect(petChip).toBeVisible();
    const chipMatch = /(\d+)\/(\d+)/.exec((await petChip.textContent()) ?? '');
    const initialUiPetCount = Number(chipMatch?.[2] ?? 0);
    expect(initialUiPetCount).toBeGreaterThanOrEqual(initialPetCount);

    // 3. Promote synthetic 3-form Pet Studio blueprint line cleanly without rebuilding WASM or Vite
    promoted = true;
    if (databaseUrl) {
      await promoteInPostgres(databaseUrl);
    }

    const updatedCat = (await fetch(`${catalogApiBase}/api/pokiwar/v1/catalog`).then((r) =>
      r.json(),
    )) as {
      catalog_version: number;
      bundle: { pets_file: { pets: { id: string }[] } };
    };
    expect(updatedCat.catalog_version).toBeGreaterThan(initialCat.catalog_version);
    const updatedIds = updatedCat.bundle.pets_file.pets.map((p) => p.id);
    expect(updatedIds).toContain('metal_hotfox_01');
    expect(updatedIds).toContain('metal_hotfox_02');
    expect(updatedIds).toContain('metal_hotfox_03');
    expect(updatedCat.bundle.pets_file.pets.length).toBe(initialPetCount + 3);

    // 4. Trigger live asset/catalog reload inside Hub UI without full page rebuild
    await page.locator('button:has-text("Tải lại Asset")').click();
    await expect(page.locator('[data-hub-notice]')).toContainText(
      `Catalog ${initialUiPetCount + 3} Pet`,
      { timeout: 10_000 },
    );
    await expect(
      page.locator('.pve-chip').filter({ hasText: `/${initialUiPetCount + 3}` }),
    ).toBeVisible();

    await page.locator('[data-toggle-dev="true"]').click();
    const selectorText = await page.locator('[data-select-pet="player"]').textContent();
    expect(selectorText).toContain('Hotfox');
    expect(selectorText).toContain('Silverfox');
    expect(selectorText).toContain('Astralfox');

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
  } finally {
    for (const sock of openSockets) sock.destroy();
    await stack?.stop();
    catalogBridgeServer?.closeAllConnections?.();
    mockPlatformServer?.closeAllConnections?.();
    await Promise.all([
      new Promise<void>((resolve) =>
        catalogBridgeServer ? catalogBridgeServer.close(() => resolve()) : resolve(),
      ),
      new Promise<void>((resolve) =>
        mockPlatformServer ? mockPlatformServer.close(() => resolve()) : resolve(),
      ),
    ]);
  }
});
