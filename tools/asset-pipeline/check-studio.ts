// Integration test against a disposable local clone of a seeded development DB.
// Requires loopback Admin dev and Vite. Never bootstrap an operator in a live DB.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { Pool } from 'pg';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const Fastify = createRequire(resolve('apps/platform-api/package.json'))('fastify');
import { registerStudio } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/presentation/http';
import { PostgresAssetReleaseStore } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/infrastructure/store';
import { UniversalAssetReleaseService } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/application/service';
import { OperatorService } from '../../apps/platform-api/src/features/identity/modules/operators/application/operator-service';
import { totp } from '../../apps/platform-api/src/features/identity/modules/operators/infrastructure/operator-crypto';
import capabilities from '../../assets/style-guide/registries/capabilities.json';

async function test() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.search, '');
  assert.equal(url.port, '55452');
  url.pathname = '/pokiwar_studio_test';
  const db = new Pool({ connectionString: url.href });
  const api = Fastify();
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--mute-audio'],
  });
  try {
    const now = Date.now();
    let time = now - 60000;
    const op = new OperatorService(db, randomBytes(32).toString('hex'), () => time);
    const password = randomBytes(28).toString('hex');
    const totpSecret = randomBytes(32).toString('hex').replace(/[0-9]/g, 'P').slice(0, 32).toUpperCase();
    await op.bootstrap({ password, totpSecret, code: totp(totpSecret, time) });
    time = now;
    const { token, session } = await op.login({ password, code: totp(totpSecret, time) });
    const cookie = 'city_operator=' + token;
    api.get('/v1/operator/session', (req: { headers: { cookie: string } }) => {
      assert(req.headers.cookie === cookie);
      return op.session(token);
    });
    registerStudio(
      api,
      db,
      op,
      new UniversalAssetReleaseService(new PostgresAssetReleaseStore(db), capabilities),
      'city_operator',
    );
    await api.listen({ host: '127.0.0.1', port: 4300 });
    const route = '/api/admin/pokiwar';
    assert.equal((await api.inject({ url: route })).statusCode, 401);
    const workspace = (await api.inject({ url: route, headers: { cookie } })).json();
    assert(workspace.body);
    const change = (payload: object, csrf = session.csrfToken) =>
      api.inject({ url: route, method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, payload });
    const expected = workspace.revision;
    const body = structuredClone(workspace.body);
    const published = async () => (await api.inject({ url: '/api/catalog/pokiwar' })).json();
    assert.equal((await change({ action: 'draft', expected, body }, 'a'.repeat(64))).statusCode, 403);
    body.timing.board_refill.fall_ms = -1;
    assert.equal((await change({ action: 'draft', expected, body })).statusCode, 422);
    body.timing.board_refill.fall_ms = 247;
    const broken = structuredClone(body);
    broken.catalog.pets_file.pets = [];
    assert.equal((await change({ action: 'draft', expected, body: broken })).statusCode, 422);
    const draft = (await change({ action: 'draft', expected, body })).json();
    assert(draft.revision);
    assert.equal((await published()).revision, expected);
    assert.equal((await change({ action: 'draft', expected, body })).statusCode, 409);
    const live = (await change({ action: 'publish', expected: draft.revision })).json();
    assert.equal((await published()).body.timing.board_refill.fall_ms, 247);
    const rolled = await change({ action: 'rollback', target: expected, expected: live.revision });
    assert.equal(rolled.statusCode, 200);
    assert.deepEqual((await published()).body, workspace.body);
    console.log('PASS PostgreSQL session, CSRF, timing, Rust, draft isolation, conflict, publish, rollback');
    const context = await browser.newContext({ viewport: { width: 1570, height: 1060 } });
    await context.addCookies([
      {
        name: 'city_operator',
        value: token,
        url: 'http://127.0.0.1:3400',
        httpOnly: true,
        sameSite: 'Strict',
      },
    ]);
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(e.message.slice(0, 260)));
    page.on('response', (response) => {
      if (response.status() >= 400) console.log(response.status(), response.url().slice(0, 130));
    });
    const start = Date.now();
    const urlAdmin = 'http://127.0.0.1:3400/admin/pokiwar';
    await page.goto(urlAdmin);
    try {
      const replay = page.getByRole('button', { name: 'Phát lại' });
      const waitReady = async () => {
        await replay.waitFor({ timeout: 25000 });
        await page
          .locator('button:enabled')
          .filter({ hasText: 'Phát lại' })
          .first()
          .waitFor({ timeout: 25000 });
      };
      await waitReady();
      console.log('initial ready ms', Date.now() - start);
      await page.screenshot({ path: 'artifacts/studio-check.png' });
      const rest = workspace.assets
        .filter((a) => a.type === 'pet' && ![body.defaults.player, body.defaults.opponent].includes(a.key))
        .map((a) => a.key);
      for (const id of [body.defaults.opponent, ...rest, body.defaults.player]) {
        const pet = body.catalog.pets_file.pets.find((p) => p.id === id);
        const begin = Date.now();
        await page
          .getByRole('button', { name: new RegExp(pet.name) })
          .first()
          .click();
        await page.getByRole('heading', { name: pet.name, exact: true }).waitFor();
        await waitReady();
        console.log('switch ms', pet.name, Date.now() - begin);
        await page
          .getByText(/Chuyển động gốc/)
          .first()
          .waitFor({ timeout: 8000 });
        const target = body.catalog.pets_file.pets.find((p) => p.id === body.defaults.opponent);
        assert((await page.getByText('Mục tiêu cố định · ' + target.name, { exact: false }).count()) === 1);
        const scene = page.frameLocator('iframe').locator('#app');
        assert.equal(await scene.getAttribute('data-pet'), id);
        assert.equal(await scene.getAttribute('data-target'), target.id);
        for (const label of pet.tier === 'basic'
          ? ['Đánh thường', 'Nộ']
          : ['Đánh thường', 'Ultimate', 'Thử lượt ngọc']) {
          const mark = Date.now();
          await page.getByRole('button', { name: label, exact: true }).click();
          await waitReady();
          assert((await page.getByText(/Chuyển động gốc/).count()) > 0);
          console.log('playback ms', label, Date.now() - mark);
        }
      }
      await page.getByRole('button', { name: 'Timing', exact: true }).click();
      await page.getByRole('spinbutton', { name: 'fall ms', exact: true }).fill('231');
      await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await page.getByText('Đã lưu nháp', { exact: true }).waitFor({ timeout: 8000 });
      assert.equal(
        (await published()).body.timing.board_refill.fall_ms,
        workspace.body.timing.board_refill.fall_ms,
      );
      console.log('PASS Admin playback + saved draft');
      await page.goto('http://127.0.0.1:5179');
      await page.locator('.canvas canvas').waitFor();
      await page.locator('.opening').waitFor({ state: 'detached' });
      await page.screenshot({ path: 'artifacts/studio-game.png' });
    } catch (error) {
      await page.screenshot({ path: 'artifacts/studio-failure.png' });
      console.log((await page.locator('body').innerText()).slice(-500));
      throw error;
    }
  } finally {
    await browser.close();
    await api.close();
    await db.end();
  }
}
test().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
