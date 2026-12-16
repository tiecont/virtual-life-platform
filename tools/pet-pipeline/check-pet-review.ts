// Read-only smoke for the private local review instance. No votes are submitted.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
import { totp } from '../../apps/platform-api/src/features/identity/modules/operators/infrastructure/operator-crypto';

async function main() {
  const origin = 'http://127.0.0.1:3411',
    api = origin + '/api/admin/pet-review';
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1430, height: 1040 } });
    const page = await context.newPage();
    const response = await context.request.get(api);
    assert.equal(response.status(), 401);
    const { password, totpSecret } = JSON.parse(
      await readFile(homedir() + '/.local/share/aetheria/pet-review-local/login.json', 'utf8'),
    );
    const auth = await context.request.post(origin + '/api/admin/login', {
      headers: { origin },
      maxRedirects: 0,
      data: { password, code: totp(totpSecret, Date.now()) },
    });
    assert.equal(auth.status(), 200, 'local operator login failed');
    const list = await context.request.get(api);
    assert.equal(list.status(), 200);
    const { rows } = await list.json();
    assert(rows.length > 0);
    console.log(rows.length, 'authenticated rows');
    const first = rows[0];
    const forgery = await context.request.post(api, {
      headers: { origin },
      data: { items: [first], status: 'approved' },
    });
    assert.equal(forgery.status(), 403);
    const history = await context.request.get(api + '/' + first.sha256 + '/history');
    assert.equal((await history.json()).history[0].status, first.status);
    const original = await context.request.get(api + '/' + first.sha256 + '/original');
    assert.equal(original.status(), 200);
    assert.match(original.headers()['content-type'], /^image\//);
    await page.goto(origin + '/admin/pet-studio?tab=review');
    await page.getByRole('heading', { name: 'Duyệt Pet', exact: true }).waitFor({ timeout: 18000 });
    await page.getByLabel('Chọn lô').selectOption('lo-08');
    await page.getByLabel('Tìm Pet').fill('1165');
    const images = page.locator('article img');
    await images.first().waitFor();
    assert.equal(await images.count(), 3);
    await images.evaluateAll(async (nodes) =>
      Promise.all(nodes.map((node) => (node as HTMLImageElement).decode())),
    );
    await page.getByRole('button', { name: 'Cần sửa', exact: true }).first().click();
    await page.getByLabel('Ghi chú cần sửa').fill('Test');
    await page.getByText('Hủy', { exact: true }).click();
    await page.getByRole('button', { name: 'Duyệt cả 3 dạng' }).waitFor();
    for (const width of [1430, 390]) {
      await page.setViewportSize({ width, height: 980 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: 'artifacts/pet-review/admin-' + width + '.png' });
    }
    await page.getByLabel('Tìm Pet').fill('0055');
    await page.getByRole('button', { name: /Đã duyệt 3/ }).click();
    await page.getByRole('heading', { name: 'Pet #0055' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Duyệt cả 3 dạng' }).count(), 0);
    console.log(
      'PASS signed-out denial, MFA login, CSRF rejection, history, R2, search, status, approvals, three previews, desktop and mobile',
    );
    await context.request.post(origin + '/api/admin/logout', {
      headers: { origin, 'x-csrf-token': (await auth.json()).csrfToken },
      data: {},
    });
  } finally {
    await browser.close();
  }
}
void main();
