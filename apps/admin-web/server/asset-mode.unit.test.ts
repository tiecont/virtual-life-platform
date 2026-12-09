import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertLocalAssetMode,
  assertProductionAssetMode,
  getAdminAssetMode,
  proxyProductionRelease,
} from './asset-mode';
import { findRepoRoot, scanLocalOverview } from './local-studio';

describe('admin-web asset-mode & local-studio isolation (SOP Law 13)', () => {
  it('defaults to local mode when ADMIN_ASSET_MODE is unset or not production', () => {
    expect(getAdminAssetMode({})).toBe('local');
    expect(getAdminAssetMode({ ADMIN_ASSET_MODE: 'local' })).toBe('local');
    expect(getAdminAssetMode({ ADMIN_ASSET_MODE: 'staging' })).toBe('local');
    expect(getAdminAssetMode({ ADMIN_ASSET_MODE: 'production' })).toBe('production');
  });

  it('strictly blocks local routes in production mode and release routes in local mode', async () => {
    const localBlocked = assertLocalAssetMode({ ADMIN_ASSET_MODE: 'production' });
    expect(localBlocked?.status).toBe(403);
    expect(await localBlocked?.json()).toMatchObject({ error: 'MODE_FORBIDDEN', mode: 'production' });

    expect(assertLocalAssetMode({ ADMIN_ASSET_MODE: 'local' })).toBeNull();

    const prodBlocked = assertProductionAssetMode({ ADMIN_ASSET_MODE: 'local' });
    expect(prodBlocked?.status).toBe(403);
    expect(await prodBlocked?.json()).toMatchObject({ error: 'MODE_FORBIDDEN', mode: 'local' });

    const req = new Request('http://localhost/api/admin/releases/queue');
    const proxyBlocked = await proxyProductionRelease(req, 'queue', { ADMIN_ASSET_MODE: 'local' });
    expect(proxyBlocked.status).toBe(403);
  });

  it('keeps local-studio.ts free of pg imports and PostgreSQL connection strings', async () => {
    const localStudioSource = await readFile(path.join(__dirname, 'local-studio.ts'), 'utf8');
    expect(localStudioSource).not.toMatch(/from\s+['"]pg['"]/);
    expect(localStudioSource).not.toMatch(/DATABASE_URL/);
  });

  it('scans repository intake assets including wood_jade_mantis_s and computes wing quota', async () => {
    const repoRoot = findRepoRoot(process.cwd());
    const overview = await scanLocalOverview(repoRoot, {});
    expect(overview.counts_by_type.pet).toBeGreaterThanOrEqual(1);
    const mantis = overview.assets.find(
      (item) => item.asset_type === 'pet' && item.asset_key === 'wood_jade_mantis_s',
    );
    expect(mantis).toBeDefined();
    expect(mantis?.blueprint_valid).toBe(true);
    expect(overview.wing_quota.limitPercent).toBe(25);
    expect(overview.wing_quota.exceedsLimit).toBe(false);
  });
});
