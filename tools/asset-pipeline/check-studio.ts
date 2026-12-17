// Integration test against a disposable local clone of a seeded development DB.
// Requires loopback Admin dev and Vite. Never bootstrap an operator in a live DB.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
    args: process.argv.includes('--vulkan')
      ? [
          '--use-gl=angle',
          '--use-angle=vulkan',
          '--enable-features=Vulkan',
          '--disable-vulkan-surface',
          '--enable-gpu',
          ...(process.argv.includes('--gpu-compositing') ? [] : ['--disable-gpu-compositing']),
          '--mute-audio',
        ]
      : ['--enable-unsafe-swiftshader', '--mute-audio'],
  });
  try {
    if (process.argv.includes('--profile') || process.argv.some((arg) => arg.startsWith('--profile-element='))) {
      const session = await browser.newBrowserCDPSession();
      try {
        const { gpu } = await session.send('SystemInfo.getInfo');
        console.log('Chromium GPU', JSON.stringify({
          compositing: gpu.featureStatus?.gpu_compositing,
          webgl: gpu.featureStatus?.webgl,
          raster: gpu.featureStatus?.rasterization,
        }));
      } finally {
        await session.detach();
      }
    }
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
    const service = new UniversalAssetReleaseService(new PostgresAssetReleaseStore(db), capabilities);
    const candidates = process.argv
      .filter((arg) => arg.startsWith('--candidate='))
      .map((arg) => arg.split('=')[1]);
    if (candidates.length) {
      assert.equal(process.env.POKIWAR_MEDIA_CACHE, resolve('assets/runtime'));
      const manifests = await Promise.all(
        candidates.map(async (id) => {
          assert(/^[a-z0-9_-]+$/.test(id));
          const m = JSON.parse(await readFile('assets/runtime/pet/' + id + '/manifest.json', 'utf8'));
          assert.equal(m.asset_key, id);
          assert(
            m.asset_type === 'pet' &&
              m.qa_report.validated &&
              m.qa_report.sim_matches >= 20 &&
              m.qa_report.sim_crashes === 0,
          );
          return m;
        }),
      );
      await service.executeRelease({
        items: manifests.map(({ asset_type, asset_key, version }) => ({ asset_type, asset_key, version })),
        manifests,
        actor: 'local-preview-test',
      });
    }
    registerStudio(api, db, op, service, 'city_operator');
    await api.listen({ host: '127.0.0.1', port: 4300 });
    const route = '/api/admin/pokiwar';
    assert.equal((await api.inject({ url: route })).statusCode, 401);
    const workspace = (await api.inject({ url: route, headers: { cookie } })).json();
    assert(workspace.body);
    const change = (payload: object, csrf = session.csrfToken) =>
      api.inject({ url: route, method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, payload });
    const expected = workspace.revision;
    const body = structuredClone(workspace.body);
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
    try {
      if (process.argv.includes('--overview')) {
        const home = new URL('/admin', urlAdmin).href;
        await page.goto(home);
        const table = page.locator('.pet-table tbody tr');
        const pets: { name: string; element: string }[] = body.catalog.pets_file.pets;
        await table.first().waitFor();
        assert.equal(await table.count(), pets.length);
        const shot = async (name: string) => {
          await page.evaluate(async () => {
            await Promise.allSettled(
              document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished),
            );
          });
          await page.evaluate(() =>
            Promise.all(
              Array.from(document.images)
                .filter((img) => img.loading !== 'lazy')
                .map((img) => img.decode()),
            ),
          );
          await page.screenshot({ path: 'artifacts/dashboard-' + name + '.png' });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        };
        await shot('desktop');
        const bar = page.locator('.element-bars button').first();
        await bar.click();
        const selected = await page.getByLabel('Lọc Pet theo hệ').inputValue();
        assert.equal(await table.count(), pets.filter((p) => p.element === selected).length);
        await bar.click();
        await page.getByLabel('Tìm Pet').fill(pets[0].name);
        await table
          .getByRole('link', { name: new RegExp(pets[0].name) })
          .first()
          .waitFor();
        await page.getByLabel('Tìm Pet').fill('');
        await page.getByRole('button', { name: 'Bảng màu' }).click();
        await page.getByRole('button', { name: 'Ocean' }).click();
        await page.locator('[data-tone=Ocean].admin-frame').waitFor();
        await page.getByRole('button', { name: 'Giao diện tối' }).click();
        await page.locator('.admin-frame[data-dark=true]').waitFor();
        await page.reload();
        await table.first().waitFor();
        await page.locator('.admin-frame[data-tone=Ocean][data-dark=true]').waitFor();
        await shot('dark');
        await page.getByRole('button', { name: 'Giao diện sáng' }).click();
        await page.locator('.admin-frame[data-dark=false]').waitFor();
        for (const width of [1024, 768, 390]) {
          await page.setViewportSize({ width, height: 860 });
          await shot(String(width));
        }
        await page.getByRole('button', { name: 'Điều hướng', exact: true }).click();
        await page.getByRole('link', { name: 'Control Tower' }).first().waitFor();
        console.log(
          'PASS overview counts, chart filter, search, palette, dark mode, persistence and responsive navigation',
        );
        return;
      }
      const published = async () => (await api.inject({ url: '/api/catalog/pokiwar' })).json();
      assert.equal((await change({ action: 'draft', expected, body }, 'a'.repeat(64))).statusCode, 403);
      body.timing.board_refill.fall_ms = -1;
      assert.equal((await change({ action: 'draft', expected, body })).statusCode, 422);
      body.timing.board_refill.fall_ms = 247;
      const stroke = body.profiles[body.defaults.player].sword_strike;
      Object.assign(stroke, {
        joints: { arm: { at: 0.5, angle: 70, x: 1, y: 2 } },
        sound: 0.8,
        soundAt: 0.2,
        flash: 0.4,
      });
      assert.equal((await change({ action: 'draft', expected, body })).statusCode, 422);
      stroke.joints.arm.angle = 12;
      const broken = structuredClone(body);
      broken.catalog.pets_file.pets = [];
      assert.equal((await change({ action: 'draft', expected, body: broken })).statusCode, 422);
      assert.equal(
        (await change({ action: 'draft', expected, body, validateOnly: true })).json().validated,
        true,
      );
      assert.equal(
        (await change({ action: 'draft', expected, body: broken, validateOnly: true })).statusCode,
        422,
      );
      const draft = (await change({ action: 'draft', expected, body })).json();
      assert(draft.revision);
      assert.equal((await published()).revision, expected);
      assert.equal((await change({ action: 'draft', expected, body })).statusCode, 409);
      const live = (await change({ action: 'publish', expected: draft.revision })).json();
      assert.equal((await published()).body.timing.board_refill.fall_ms, 247);
      assert.deepEqual((await published()).body.profiles[body.defaults.player].sword_strike, stroke);
      const rolled = await change({ action: 'rollback', target: expected, expected: live.revision });
      assert.equal(rolled.statusCode, 200);
      assert.deepEqual((await published()).body, workspace.body);
      console.log(
        'PASS PostgreSQL session, CSRF, timing, Rust, draft isolation, conflict, publish, rollback',
      );
      await page.goto(urlAdmin);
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
      const navStart = Date.now();
      await page.reload();
      await waitReady();
      const soundOptions = page.getByRole('combobox', { name: 'Nguồn âm thanh' });
      assert.equal(await soundOptions.locator('option').count(), workspace.soundSlots.length + 1);
      console.log('warm ready ms', Date.now() - navStart);
      await page.screenshot({ path: 'artifacts/studio-check.png' });
      await page.keyboard.press('Control+k');
      await page.getByRole('dialog').waitFor();
      await page.keyboard.press('Escape');
      const search = page.getByRole('searchbox', { name: 'Tìm Pet' });
      const paintTime = async (control: typeof search, value: string) =>
        control.evaluate(async (element, value) => {
          const input = element as HTMLInputElement;
          const start = performance.now();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          return Math.round(performance.now() - start);
        }, value);
      console.log('search to second RAF ms', await paintTime(search, 'Tidecrest'));
      assert.equal(await page.getByRole('button', { name: /Tidecrest/ }).count(), 1);
      await search.clear();
      const idle = page.getByRole('spinbutton', { name: 'Nhịp chờ' });
      const initIdle = await idle.inputValue();
      await page.getByLabel('Tự lưu').uncheck();
      console.log('idle input to second RAF ms', await paintTime(idle, '1.26'));
      await waitReady();
      await page.keyboard.press('Control+z');
      assert.equal(await idle.inputValue(), initIdle);
      await page.keyboard.press('Control+Shift+z');
      assert.equal(await idle.inputValue(), '1.26');
      await page.getByRole('button', { name: 'Hoàn tác' }).click();
      const angle = page.getByRole('spinbutton', { name: 'Góc xoay °' });
      await angle.fill('12');
      assert.equal(await angle.inputValue(), '12');
      assert(await page.getByRole('button', { name: 'Trả về dáng gốc' }).isEnabled());
      await page.getByRole('button', { name: 'Hoàn tác' }).click();
      assert.equal(await angle.inputValue(), '0');
      await page.getByLabel('Tự lưu').check();
      await page.getByRole('button', { name: 'Chạm', exact: false }).first().click();
      await page.getByRole('button', { name: 'Dáng chờ' }).click();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 840 });
        await page.screenshot({ path: 'artifacts/studio-' + width + '.png', fullPage: true });
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          'overflow at ' + width,
        );
      }
      await page.setViewportSize({ width: 1570, height: 1060 });
      const rate = page.getByLabel('Tốc độ xem');
      await rate.selectOption('0.5');
      await replay.click();
      const scrub = page.getByRole('slider', { name: 'Tua tư thế' });
      await page.waitForFunction(
        () => Number(document.querySelector<HTMLInputElement>('[aria-label="Tua tư thế"]')?.value) > 0,
      );
      await page.getByRole('button', { name: 'Tạm dừng' }).click();
      await page.getByRole('button', { name: 'Tiếp tục' }).waitFor();
      await page.getByRole('button', { name: 'Bước một khung' }).click();
      assert(Number(await scrub.inputValue()) > 0);
      await page.getByRole('button', { name: 'Tiếp tục' }).click();
      await waitReady();
      const playbackRate = process.argv.includes('--realtime') ? '1' : '2';
      await rate.selectOption(playbackRate);
      console.log('playback rate', playbackRate);
      console.log('PASS quick navigation, filter, undo/redo, scrub, responsive widths');
      const rest = workspace.assets
        .filter((a) => a.type === 'pet' && ![body.defaults.player, body.defaults.opponent].includes(a.key))
        .map((a) => a.key);
      console.log(
        'Renderer',
        await page
          .frameLocator('iframe')
          .locator('canvas')
          .evaluate((c: HTMLCanvasElement) => {
            const gl = c.getContext('webgl2');
            const ext = gl?.getExtension('WEBGL_debug_renderer_info');
            return ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL);
          }),
      );
      const focus = process.argv.find((arg) => arg.startsWith('--profile-element='))?.split('=')[1];
      const floor = process.argv.find((arg) => arg.startsWith('--min-cast-fps='))?.split('=')[1];
      if (floor !== undefined) assert(focus && Number.isFinite(Number(floor)) && Number(floor) > 0);
      if (focus) {
        assert(!candidates.length && playbackRate === '1', 'Use a released Pet at --realtime');
        assert(workspace.assets.some((a) => a.type === 'pet' && a.key === focus), 'Missing released Pet');
      }
      for (const id of focus ? [focus] : candidates.length
        ? candidates
        : [body.defaults.opponent, ...rest, body.defaults.player]) {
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
        if (candidates.length) {
          await page.getByText('Chuyển động gốc', { exact: true }).waitFor({ timeout: 3000 });
          const canvas = page.frameLocator('iframe').locator('canvas');
          await canvas.screenshot({ path: 'artifacts/' + id + '-rest.png' });
          await page.getByRole('button', { name: 'Chạm', exact: false }).first().click();
          await canvas.screenshot({ path: 'artifacts/' + id + '-contact.png' });
          await page.getByRole('button', { name: 'Dáng chờ' }).click();
        }
        if (focus) {
          const runs = Number(process.argv.find((arg) => arg.startsWith('--runs='))?.split('=')[1] ?? 12);
          assert(Number.isInteger(runs) && runs > 0 && runs <= 100);
          const cast = page.getByRole('button', { name: 'Chiêu hệ', exact: true });
          let expectedHash: string | null = null;
          const rates: number[] = [];
          for (let run = 1; run <= runs; run++) {
            const monitor = () => {
              const frames: number[] = [];
              const start = performance.now();
              const sampler = {
                tick() {
                  frames.push(performance.now());
                  handle = requestAnimationFrame(sampler.tick);
                },
              };
              let handle = requestAnimationFrame(sampler.tick);
              const long: { start: number; duration: number; script: number }[] = [];
              const observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  const frame = entry as PerformanceEntry & { scripts?: PerformanceEntry[] };
                  long.push({ start: Math.round(entry.startTime - start), duration: Math.round(entry.duration),
                    script: Math.round(frame.scripts?.reduce((sum, s) => sum + s.duration, 0) ?? 0) });
                }
              });
              const type = window === top ? 'long-animation-frame' : 'longtask';
              if (PerformanceObserver.supportedEntryTypes.includes(type)) observer.observe({ type });
              return () => {
                cancelAnimationFrame(handle);
                observer.disconnect();
                const gaps = frames.slice(1).map((time, i) => time - frames[i]).sort((a, b) => a - b);
                const [p95, p99, max] = [.95, .99, 1].map((p) =>
                  Math.round(gaps[Math.ceil(gaps.length * p) - 1] * 10) / 10);
                return { frames: frames.length, p95, p99, max,
                  over25: gaps.filter((ms) => ms > 25).length, long };
              };
            };
            const [sample, outer] = await Promise.all([
              scene.evaluateHandle(monitor), page.evaluateHandle(monitor),
            ]);
            await cast.click();
            await waitReady();
            const [stats, host] = await Promise.all([
              sample.evaluate((finish) => finish()), outer.evaluate((finish) => finish()),
            ]);
            await Promise.all([sample.dispose(), outer.dispose()]);
            const output = page.locator('[data-hash]');
            const hash = await output.getAttribute('data-hash');
            assert(hash && stats.frames > 1);
            expectedHash ??= hash;
            assert.equal(hash, expectedHash, 'Rehearsal changed at the same seed');
            const fps = Number((await output.innerText()).match(/(\d+) FPS/)?.[1]);
            assert(fps > 0);
            rates.push(fps);
            console.log('cast', JSON.stringify({ run, id, hash, fps, ...stats, host }));
          }
          const minimum = Math.min(...rates);
          console.log('Elemental FPS', { runs, minimum, maximum: Math.max(...rates) });
          if (floor !== undefined) assert(minimum >= Number(floor), 'Cast below requested FPS floor');
          return;
        }
        for (const label of pet.tier === 'basic'
          ? ['Đánh thường', 'Chiêu hệ', 'Nộ']
          : ['Đánh thường', 'Ultimate', 'Thử lượt ngọc']) {
          const mark = Date.now();
          await page.getByRole('button', { name: label, exact: true }).click();
          await waitReady();
          assert((await page.getByText(/Chuyển động gốc/).count()) > 0);
          assert(await page.locator('[data-hash]').getAttribute('data-hash'));
          console.log('wasm', await page.locator('[data-hash]').innerText());
          if (label === 'Ultimate') await page.screenshot({ path: 'artifacts/studio-' + pet.id + '.png' });
          console.log('playback ms', label, Date.now() - mark);
        }
      }
      console.log(
        'Pet scene ms',
        await page.evaluate(() =>
          performance.getEntriesByName('studio-pet-ready').map((x) => Math.round(x.duration)),
        ),
      );
      await page.getByRole('button', { name: 'Timing', exact: true }).click();
      await page.getByRole('spinbutton', { name: 'fall ms', exact: true }).fill('231');
      await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await page.getByText('Đã lưu nháp', { exact: true }).waitFor({ timeout: 8000 });
      assert.equal(
        (await published()).body.timing.board_refill.fall_ms,
        workspace.body.timing.board_refill.fall_ms,
      );
      await page.getByRole('spinbutton', { name: 'fall ms', exact: true }).fill('253');
      await page.getByText(/Đã tự lưu v/).waitFor({ timeout: 12000 });
      await page.getByRole('button', { name: 'Lịch sử', exact: true }).click();
      await page
        .getByText(/231|253/)
        .first()
        .waitFor();
      await page.getByRole('button', { name: 'Xem bản live' }).click();
      await waitReady();
      await page.getByRole('button', { name: 'Về bản nháp' }).click();
      await waitReady();
      console.log('PASS Admin playback + saved draft, autosave, diff, compare');
      if (process.argv.includes('--portal')) {
        const home = new URL('/admin', urlAdmin).href;
        for (const path of ['', '/assets', '/pet-studio', '/assets/flow-library']) {
          const t0 = Date.now();
          if (path === '/assets/flow-library') await page.goto(home + path);
          else {
            await page.keyboard.press('Control+k');
            const menu = page.getByRole('dialog');
            await menu
              .getByRole('searchbox')
              .fill(
                path === '/pet-studio'
                  ? 'Pet Studio'
                  : path === '/assets'
                    ? 'Universal Assets'
                    : 'Control Tower',
              );
            await page.keyboard.press('Enter');
            await page.waitForURL(home + path);
          }
          if (!path) await page.getByText('City at a glance').waitFor();
          if (path === '/assets') {
            await page.getByRole('searchbox', { name: 'Tìm tài nguyên' }).fill(body.board);
            await page.getByRole('row').filter({ hasText: body.board }).first().waitFor();
          }
          if (path === '/pet-studio') {
            const selector = page.locator('#pokiwar-catalog-pet');
            await selector
              .locator('option[value="' + body.defaults.player + '"]')
              .waitFor({ state: 'attached' });
            await selector.selectOption(body.defaults.player);
            await page.getByRole('tab', { name: /Blueprint/i }).click();
            await page.getByRole('link', { name: 'Xem chuyển động và chỉnh hiệu ứng' }).waitFor();
            await page.getByRole('region', { name: 'Chuyển động Blender' }).waitFor();
            await page.getByRole('heading', { name: /Biên Tập Blueprint/ }).waitFor();
          }
          if (path === '/assets/flow-library') {
            await page.getByRole('group', { name: 'Chọn ảnh hàng loạt' }).waitFor();
            await page
              .locator('[role="status"][aria-busy="false"]')
              .filter({ hasText: /\d+\/\d+ ảnh/ })
              .waitFor();
            const images = page.locator('article img');
            if (await images.count()) await page.locator('article img[src]').first().waitFor();
            if (await images.count())
              await images.first().evaluate((image: HTMLImageElement) => image.decode());
            const select = page.getByRole('button', { name: /Chọn ảnh chưa đồng bộ/ });
            if (await select.isEnabled()) {
              await select.click();
              await page.getByRole('button', { name: 'Bỏ chọn', exact: true }).click();
              assert(await page.getByRole('button', { name: 'Bỏ chọn', exact: true }).isDisabled());
              console.log('PASS Flow selection + deselection');
            }
          }
          console.log('portal ms', path || 'overview', Date.now() - t0);
          if (path === '/assets/flow-library' && process.argv.includes('--profile')) {
            const stats = await page.evaluate(() => {
              const images = performance.getEntriesByType('resource').filter(
                (r): r is PerformanceResourceTiming => r instanceof PerformanceResourceTiming
                  && r.initiatorType === 'img' && r.name.includes('/api/admin/assets/flow-library/'),
              );
              return {
                count: images.length,
                bytes: images.reduce((total, r) => total + r.encodedBodySize, 0),
                previews: images.filter((r) => new URL(r.name).searchParams.get('size') === 'preview').length,
              };
            });
            console.log('Flow loaded', stats);
          }
          const tag = 'artifacts/admin' + path.replaceAll('/', '-');
          await page.screenshot({ path: tag + '.png' });
          await page.setViewportSize({ width: 390, height: 840 });
          await page.screenshot({ path: tag + '-mobile.png' });
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert(overflow <= 1, path + ' mobile overflow ' + overflow);
          console.log('portal overflow', path, overflow);
          await page.setViewportSize({ width: 1570, height: 1060 });
        }
      }
      await page.goto(process.env.POKIWAR_GAME_ORIGIN || 'http://127.0.0.1:5178');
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
