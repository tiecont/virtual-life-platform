import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  attachErrorCollectors,
  findLegalSwapCells,
  repoRoot,
  startPokiwarStack,
  type PokiwarStack,
} from './support/pokiwar-harness';

const SCREENSHOT_DIR =
  process.env.POKIWAR_SCREENSHOT_DIR ?? path.join(repoRoot, 'artifacts/ci/admin/pokiwar');
mkdirSync(SCREENSHOT_DIR, { recursive: true });

let stack: PokiwarStack | null = null;

test.beforeAll(async () => {
  stack = await startPokiwarStack();
});

test.afterAll(async () => {
  await stack?.stop();
  stack = null;
});

test('full Pokiwar 5-element loop: Auth -> Hub -> PvE -> Orbs & Quests -> 1v1 PvP -> Replay Viewer', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  if (!stack) throw new Error('Pokiwar stack not started');

  const suffix = Date.now().toString(36);
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  let ctxBClosed = false;
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const errorsA = attachErrorCollectors(pageA);
  const errorsB = attachErrorCollectors(pageB);

  const failedAssetUrls: string[] = [];
  pageA.on('response', (res) => {
    if (res.url().includes('/__pokiwar_assets/') && res.status() >= 400) {
      failedAssetUrls.push(`${res.status()} ${res.url()}`);
    }
  });

  try {
    // 1. Register Player A and verify 5-element 18-pet Hub + 3 Regions + Quests + Season
    await pageA.goto(stack.webUrl);
    await pageA.waitForLoadState('networkidle');
    await pageA.locator('[data-auth-tab="register"]').click();
    await pageA.locator('.auth-form input[name="username"]').fill(`e2e_a_${suffix}`);
    await pageA.locator('.auth-form input[name="display_name"]').fill('Đấu Sĩ Alpha');
    await pageA.locator('.auth-form input[name="password"]').fill('pokiwar123');
    await pageA.locator('[data-auth-submit="register"]').click();

    await expect(pageA.locator('.hub-mount')).toBeVisible();
    await expect(pageA.locator('[data-backend-status="server"]')).toBeVisible();
    await expect(pageA.locator('.pve-chip').filter({ hasText: 'Pet / Thẻ' })).toContainText(/\/\d+/);

    // Verify all 5 Regions (30 stages) and 5-element Wave 1 + Wave 2 roster options via Dev Tools
    await expect(pageA.locator('[data-region-id="region_1"]')).toBeVisible();
    await expect(pageA.locator('[data-region-id="region_2"]')).toBeVisible();
    await expect(pageA.locator('[data-region-id="region_3"]')).toBeVisible();
    await expect(pageA.locator('[data-region-id="region_4"]')).toBeVisible();
    await expect(pageA.locator('[data-region-id="region_5"]')).toBeVisible();
    // Set 2x playback speed via Dev Tools (wait for lazy BattleRuntime to mount speed buttons)
    await pageA.locator('[data-toggle-dev="true"]').click();
    const sandboxText = await pageA.locator('[data-open-sandbox="true"]').textContent();
    expect(sandboxText).toMatch(/\d+\s+Pet/);
    const selectorText = await pageA.locator('[data-select-pet="player"]').textContent();
    for (const starterName of [
      'Ferrik',
      'Konoha',
      'Mizuha',
      'Ameton',
      'Kuroba',
      'Voltfang',
      'Sylphira',
      'Yukiko',
      'Rekka',
      'Terrakid',
    ]) {
      expect(selectorText).toContain(starterName);
    }
    const speed2xA = pageA.locator('[data-speeds] button', { hasText: '2' }).first();
    await expect(speed2xA).toBeVisible({ timeout: 20_000 });
    await speed2xA.click();
    await pageA.locator('[data-toggle-dev="true"]').click();

    // 1b. Verify Living Sanctuary Hero, Vault Drawer, and Settings & Elemental Guide Modal
    await expect(pageA.locator('[data-hero-sanctuary="true"]')).toBeVisible();
    await pageA.locator('[data-toggle-vault="true"]').click();
    await expect(pageA.locator('[data-vault-drawer="true"]')).toBeVisible();
    await pageA.locator('[data-toggle-vault="true"]').click();
    await pageA.locator('.hub-mount [data-open-settings="true"]').click();
    await expect(pageA.locator('[data-settings-modal="true"]')).toBeVisible();
    await pageA.locator('[data-close-settings="true"]').click();
    await expect(pageA.locator('[data-settings-modal="true"]')).toHaveCount(0);

    // 1c. Verify Pets & Squad Auto-Squad + Pet Evolution Altar Inspector
    await pageA.locator('[data-hub-tab="pets"]').click();
    await pageA.locator('[data-auto-squad="true"]').click();
    await pageA.locator('[data-inspect-pet]').first().click();
    await expect(pageA.locator('[data-pet-inspector]')).toBeVisible();
    await pageA.locator('[data-hub-tab="campaign"]').click();

    await pageA.screenshot({
      path: path.join(SCREENSHOT_DIR, 'pokiwar_hub_5elements.png'),
      fullPage: true,
    });

    // 2. Enter PvE stage r1_s1 -> verify Pixi canvas, Matchup crest, Speed pill, real manifest assets, and legal swap
    await pageA.locator('[data-start-stage="r1_s1"]').click();
    await expect(pageA.locator('.battle-mount')).toBeVisible();
    await expect(pageA.locator('[data-element-matchup]')).toBeVisible();
    await expect(pageA.locator('[data-battle-speed-cycle="true"]')).toBeVisible();
    await expect(pageA.locator('.stage .canvas canvas')).toBeVisible();
    const canvasBox = await pageA.locator('.stage .canvas canvas').boundingBox();
    expect(canvasBox && canvasBox.width > 400 && canvasBox.height > 200).toBe(true);
    await expect(pageA.locator('.board-hit')).toHaveAttribute('data-locked', 'false', {
      timeout: 15_000,
    });

    const [fromCell, toCell] = await findLegalSwapCells(pageA);
    await pageA.locator(`.board-hit button[data-cell="${fromCell}"]`).click();
    await pageA.locator(`.board-hit button[data-cell="${toCell}"]`).click();

    // Wait until turn resolves cleanly and board unlocks again (or match ends)
    await expect(async () => {
      const locked = await pageA.locator('.board-hit').getAttribute('data-locked');
      const ended = await pageA.locator('.result').isVisible();
      expect(locked === 'false' || ended).toBe(true);
    }).toPass({ timeout: 75_000 });
    expect(failedAssetUrls).toEqual([]);

    await pageA.screenshot({
      path: path.join(SCREENSHOT_DIR, 'pokiwar_battle_r1.png'),
      fullPage: true,
    });

    await pageA.locator('[data-back-hub="true"]').click();
    await expect(pageA.locator('.hub-mount')).toBeVisible();
    await expect(pageA.locator('[data-hub-tab="orbs"]')).toBeEnabled({ timeout: 15_000 });

    // 3. Open Capture Orbs tab & summon 1 orb -> verify Visual Summon Reveal + Log + Quests tab
    await pageA.locator('[data-hub-tab="orbs"]').click();
    await expect(pageA.locator('[data-open-orb="1"]')).toBeEnabled();
    await pageA.locator('[data-open-orb="1"]').click();
    await expect(pageA.locator('[data-summon-reveal="true"]')).toBeVisible({ timeout: 10_000 });
    await expect(pageA.locator('[data-summon-card]').first()).toBeVisible();
    await expect(pageA.locator('.pve-orb-log')).toBeVisible({ timeout: 10_000 });

    await pageA.locator('[data-hub-tab="quests"]').click();
    await expect(pageA.locator('[data-quest-id]').first()).toBeVisible({ timeout: 10_000 });

    // 3b. Open full Pet Codex tab and verify dynamic catalog count, element filter, and search
    const catalogPetsData = JSON.parse(
      readFileSync(path.join(repoRoot, 'packages/pokiwar-catalog/data/pets.json'), 'utf8'),
    ) as { pets: Array<{ id: string; element: string }> };
    const expectedTotalPets = catalogPetsData.pets.length;
    const expectedWaterPets = catalogPetsData.pets.filter((pet) => pet.element === 'water').length;

    await pageA.locator('[data-hub-tab="codex"]').click();
    await expect(pageA.locator('[data-codex-pet-id]').first()).toBeVisible({ timeout: 10_000 });
    const initialCodexCount = await pageA.locator('[data-codex-pet-id]').count();
    expect(initialCodexCount).toBeGreaterThanOrEqual(expectedTotalPets);
    await pageA.locator('[data-codex-element="water"]').click();
    const waterCount = await pageA.locator('[data-codex-pet-id]').count();
    expect(waterCount).toBeGreaterThanOrEqual(expectedWaterPets);
    expect(waterCount).toBeLessThan(initialCodexCount);
    await pageA.locator('[data-codex-element="all"]').click();
    await expect(pageA.locator('[data-codex-pet-id]')).toHaveCount(initialCodexCount);
    await pageA.locator('[data-codex-search="true"]').fill('Aetherion');
    await expect(pageA.locator('[data-codex-pet-id]')).toHaveCount(1);
    await pageA.locator('[data-codex-search="true"]').fill('');
    await expect(pageA.locator('[data-codex-pet-id]')).toHaveCount(initialCodexCount);

    // 3c. World Boss Raid -> 1 valid swap -> Cash out -> Leaderboard verification
    await pageA.locator('[data-hub-tab="world_boss"]').click();
    const wbStartBtn = pageA.locator('[data-testid="world-boss-start-btn"]');
    await expect(wbStartBtn).toBeEnabled({ timeout: 15_000 });
    await wbStartBtn.click();

    await expect(pageA.locator('.battle-mount')).toBeVisible({ timeout: 15_000 });
    await expect(pageA.locator('.board-hit')).toHaveAttribute('data-locked', 'false', {
      timeout: 15_000,
    });
    const [wbFrom, wbTo] = await findLegalSwapCells(pageA);
    await pageA.locator(`.board-hit button[data-cell="${wbFrom}"]`).click();
    await pageA.locator(`.board-hit button[data-cell="${wbTo}"]`).click();

    const wbCashoutBtn = pageA.locator('[data-testid="world-boss-cashout-btn"]');
    await expect(async () => {
      const cashoutEnabled = (await wbCashoutBtn.isVisible()) && (await wbCashoutBtn.isEnabled());
      const ended = await pageA.locator('.result').isVisible();
      expect(cashoutEnabled || ended).toBe(true);
    }).toPass({ timeout: 75_000 });

    if (!(await pageA.locator('.result').isVisible())) {
      await wbCashoutBtn.click();
    }
    await expect(pageA.locator('.result')).toBeVisible({ timeout: 20_000 });
    await expect(pageA.locator('.result small')).toContainText('Server đã xác thực', {
      timeout: 20_000,
    });
    await pageA.locator('[data-result-hub="true"]').click();
    await expect(pageA.locator('.hub-mount')).toBeVisible();
    await expect(pageA.locator('[data-world-boss-leaderboard]')).toContainText('Đấu Sĩ Alpha', {
      timeout: 15_000,
    });

    // 4. Live 1v1 WebSocket PvP with Player A & Player B -> Play turn -> Forfeit -> Replay Viewer
    await pageB.goto(stack.webUrl);
    await pageB.waitForLoadState('networkidle');
    await pageB.locator('[data-auth-tab="register"]').click();
    await pageB.locator('.auth-form input[name="username"]').fill(`e2e_b_${suffix}`);
    await pageB.locator('.auth-form input[name="display_name"]').fill('Đấu Sĩ Beta');
    await pageB.locator('.auth-form input[name="password"]').fill('pokiwar123');
    await pageB.locator('[data-auth-submit="register"]').click();
    await expect(pageB.locator('.hub-mount')).toBeVisible();

    // Pre-warm Player B's BattleRuntime (Pixi + WASM) & 2x speed without starting a sandbox duel
    await pageB.locator('[data-toggle-dev="true"]').click();
    const speed2xB = pageB.locator('[data-speeds] button', { hasText: '2' }).first();
    await expect(speed2xB).toBeVisible({ timeout: 20_000 });
    await speed2xB.click();
    await pageB.locator('[data-toggle-dev="true"]').click();

    await pageA.locator('[data-hub-tab="pvp"]').click();
    await pageB.locator('[data-hub-tab="pvp"]').click();
    await expect(pageA.locator('[data-season-badge]')).toBeVisible({ timeout: 10_000 });
    await expect(pageA.locator('[data-join-queue="true"]')).toBeEnabled({ timeout: 15_000 });
    await expect(pageB.locator('[data-join-queue="true"]')).toBeEnabled({ timeout: 15_000 });

    const roomCode = `room_${suffix}`;
    await pageA.locator('.pvp-queue-box input').fill(roomCode);
    await pageB.locator('.pvp-queue-box input').fill(roomCode);
    await pageA.locator('[data-join-queue="true"]').click();
    await pageB.locator('[data-join-queue="true"]').click();

    await expect(pageA.locator('.battle-mount')).toBeVisible({ timeout: 25_000 });
    await expect(pageB.locator('.battle-mount')).toBeVisible({ timeout: 25_000 });
    await expect(pageA.locator('[data-pvp-forfeit]')).toBeVisible({ timeout: 20_000 });
    await expect(pageB.locator('[data-pvp-forfeit]')).toBeVisible({ timeout: 20_000 });
    await expect(pageA.locator('[data-battle-badge]')).toContainText('PvP 1V1');

    // Execute a real turn from whichever player currently has input focus (retry-safe around turn deadlines)
    await expect(async () => {
      const lockA = await pageA.locator('.board-hit').getAttribute('data-locked');
      const lockB = await pageB.locator('.board-hit').getAttribute('data-locked');
      const activePage = lockA === 'false' ? pageA : lockB === 'false' ? pageB : null;
      if (!activePage) {
        throw new Error(`Waiting for active PvP turn (lockA=${lockA}, lockB=${lockB})`);
      }
      const [pvpFrom, pvpTo] = await findLegalSwapCells(activePage);
      await activePage.locator(`.board-hit button[data-cell="${pvpFrom}"]`).click({ timeout: 12_000 });
      await activePage.locator(`.board-hit button[data-cell="${pvpTo}"]`).click({ timeout: 12_000 });
    }).toPass({ timeout: 60_000 });
    await pageA.waitForTimeout(1500);

    await pageA.screenshot({
      path: path.join(SCREENSHOT_DIR, 'pokiwar_pvp_1v1.png'),
      fullPage: true,
    });

    // Settle match cleanly via Player B forfeit
    await pageB.locator('[data-pvp-forfeit]').click({ timeout: 20_000 });
    await expect(pageA.locator('.result')).toBeVisible({ timeout: 20_000 });
    expect(errorsB.pageErrors).toEqual([]);
    expect(errorsB.consoleErrors).toEqual([]);
    await ctxB.close();
    ctxBClosed = true;
    await expect(pageA.locator('[data-result-watch-replay="true"]')).toBeVisible();

    // Launch Replay Viewer from post-match button, check Leaderboard matchId, then verify ?replay=<match_id> deep-link
    await pageA.locator('[data-result-watch-replay="true"]').click();
    await expect(pageA.locator('[data-replay-bar]')).toBeVisible({ timeout: 15_000 });
    await pageA.locator('[data-replay-speed="true"]').click();
    await expect(pageA.locator('[data-replay-speed="true"]')).toContainText('2x');
    if (await pageA.locator('[data-replay-toggle="true"]').isEnabled()) {
      await pageA.locator('[data-replay-toggle="true"]').click();
      if (await pageA.locator('[data-replay-step="true"]').isEnabled()) {
        await pageA.locator('[data-replay-step="true"]').click();
      }
    }
    await expect(pageA.locator('[data-replay-progress]')).toContainText(/Hoàn tất|Bước 1/, {
      timeout: 15_000,
    });
    await pageA.locator('[data-replay-exit="true"]').click();
    await expect(pageA.locator('.hub-mount')).toBeVisible();

    await pageA.locator('[data-hub-tab="leaderboard"]').click();
    const watchBtn = pageA.locator('[data-watch-replay]').first();
    await expect(watchBtn).toBeVisible({ timeout: 10_000 });
    const matchId = await watchBtn.getAttribute('data-watch-replay');
    expect(matchId).toBeTruthy();

    await pageA.goto(`${stack.webUrl}/?replay=${encodeURIComponent(matchId!)}`);
    await expect(pageA.locator('[data-replay-bar]')).toBeVisible({ timeout: 30_000 });
    await expect(pageA.locator('[data-replay-progress]')).toContainText(/Hoàn tất|Bước/, {
      timeout: 30_000,
    });

    await pageA.screenshot({
      path: path.join(SCREENSHOT_DIR, 'pokiwar_replay_viewer.png'),
      fullPage: true,
    });

    await pageA.locator('[data-replay-exit="true"]').click();
    await expect(pageA.locator('.hub-mount')).toBeVisible();

    expect(errorsA.pageErrors).toEqual([]);
    expect(errorsA.consoleErrors).toEqual([]);
    expect(errorsB.pageErrors).toEqual([]);
    expect(errorsB.consoleErrors).toEqual([]);
  } finally {
    await ctxA.close();
    if (!ctxBClosed) {
      await ctxB.close();
    }
  }
});
