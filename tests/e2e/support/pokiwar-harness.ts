import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants as fsConstants, existsSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { Page } from '@playwright/test';

export const repoRoot = path.resolve(__dirname, '../../..');
const SHARED_LOCAL_TARGET = '/home/tiecont/Aetheria-Workspace/shared-cargo-target';
const allocatedPorts = new Set<number>();

async function canBindPort(port: number): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => {
      srv.close(() => resolve(true));
    });
  });
}

export async function findFreePort(): Promise<number> {
  const minPort = 18_100;
  const maxPort = 27_999;
  const span = maxPort - minPort + 1;
  const startOffset = Math.floor(Math.random() * span);
  for (let i = 0; i < span; i += 1) {
    const candidate = minPort + ((startOffset + i) % span);
    if (allocatedPorts.has(candidate)) continue;
    if (await canBindPort(candidate)) {
      allocatedPorts.add(candidate);
      return candidate;
    }
  }
  throw new Error(`No free port available in range ${minPort}..${maxPort}`);
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveRuntimeBinary(): string | null {
  const envTarget = process.env.CARGO_TARGET_DIR?.trim();
  if (envTarget) {
    for (const rel of ['debug/aetheria-game-runtime', 'release/aetheria-game-runtime']) {
      const candidate = path.join(envTarget, rel);
      if (isExecutable(candidate)) return candidate;
    }
  }
  const candidates = [
    path.join(repoRoot, 'artifacts/rust/target/debug/aetheria-game-runtime'),
    path.join(repoRoot, 'artifacts/rust/target/release/aetheria-game-runtime'),
    path.join(repoRoot, 'artifacts/bin/aetheria-game-runtime'),
    path.join(repoRoot, 'target/debug/aetheria-game-runtime'),
    path.join(repoRoot, 'target/release/aetheria-game-runtime'),
    existsSync(SHARED_LOCAL_TARGET)
      ? path.join(SHARED_LOCAL_TARGET, 'debug/aetheria-game-runtime')
      : null,
    existsSync(SHARED_LOCAL_TARGET)
      ? path.join(SHARED_LOCAL_TARGET, 'release/aetheria-game-runtime')
      : null,
  ].filter((v): v is string => Boolean(v) && isExecutable(v));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return candidates[0];
}

async function waitForHttpOk(url: string, proc: ChildProcess, label: string, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (proc.exitCode !== null) {
      throw new Error(`${label} exited early with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Wait for listener bind.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

async function killProcess(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.exitCode !== null) return;
  proc.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => proc.once('exit', () => resolve())),
    new Promise<void>((resolve) => {
      setTimeout(() => {
        if (proc.exitCode === null) proc.kill('SIGKILL');
        resolve();
      }, 3000);
    }),
  ]);
}

export interface PokiwarStack {
  runtimePort: number;
  webPort: number;
  runtimeUrl: string;
  webUrl: string;
  stop: () => Promise<void>;
}

export async function startPokiwarStack(options?: {
  serverUrlOverride?: string;
  platformApiUrl?: string;
  databaseUrl?: string;
}): Promise<PokiwarStack> {
  const runtimePort = await findFreePort();
  const webPort = await findFreePort();
  const runtimeUrl = `http://127.0.0.1:${runtimePort}`;
  const webUrl = `http://127.0.0.1:${webPort}`;

  const runtimeBin = resolveRuntimeBinary();
  const defaultTargetDir = existsSync(SHARED_LOCAL_TARGET)
    ? SHARED_LOCAL_TARGET
    : path.join(repoRoot, 'target');
  const runtimeEnv: NodeJS.ProcessEnv = {
    ...process.env,
    APP_ENV: 'development',
    AETHERIA_RUNTIME_BIND: `127.0.0.1:${runtimePort}`,
    ALLOWED_ORIGINS: `${webUrl},http://localhost:${webPort}`,
    POKIWAR_DEV_SEED: '1',
    POKIWAR_CATALOG_DIR: path.join(repoRoot, 'packages/pokiwar-catalog/data'),
    CARGO_BUILD_JOBS: process.env.CARGO_BUILD_JOBS ?? '4',
    CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? defaultTargetDir,
  };
  if (options?.databaseUrl) {
    runtimeEnv.DATABASE_URL = options.databaseUrl;
  } else {
    delete runtimeEnv.DATABASE_URL;
    delete runtimeEnv.AETHERIA_GAME_DATABASE_URL;
  }

  const runtimeProc = runtimeBin
    ? spawn(runtimeBin, [], { cwd: repoRoot, env: runtimeEnv, stdio: 'pipe' })
    : spawn('cargo', ['run', '-p', 'aetheria-game-runtime'], {
        cwd: repoRoot,
        env: runtimeEnv,
        stdio: 'pipe',
      });

  let runtimeLogs = '';
  runtimeProc.stderr?.on('data', (chunk: Buffer) => {
    runtimeLogs = (runtimeLogs + chunk.toString('utf8')).slice(-4000);
  });

  try {
    await waitForHttpOk(
      `${runtimeUrl}/health`,
      runtimeProc,
      'aetheria-game-runtime',
      runtimeBin ? 60_000 : 240_000,
    );
  } catch (err) {
    await killProcess(runtimeProc);
    throw new Error(`${err instanceof Error ? err.message : String(err)}\n${runtimeLogs}`);
  }

  const viteEnv: NodeJS.ProcessEnv = {
    ...process.env,
    POKIWAR_SERVER_URL: options?.serverUrlOverride ?? runtimeUrl,
  };
  if (options?.platformApiUrl) {
    viteEnv.PLATFORM_API_URL = options.platformApiUrl;
  }

  const webProc = spawn(
    'pnpm',
    ['--filter', 'pokiwar-web', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    { cwd: repoRoot, env: viteEnv, stdio: 'pipe' },
  );

  let viteLogs = '';
  webProc.stderr?.on('data', (chunk: Buffer) => {
    viteLogs = (viteLogs + chunk.toString('utf8')).slice(-4000);
  });

  try {
    await waitForHttpOk(`${webUrl}/`, webProc, 'pokiwar-web vite');
  } catch (err) {
    await killProcess(webProc);
    await killProcess(runtimeProc);
    throw new Error(`${err instanceof Error ? err.message : String(err)}\n${viteLogs}`);
  }

  return {
    runtimePort,
    webPort,
    runtimeUrl,
    webUrl,
    async stop() {
      await Promise.all([killProcess(webProc), killProcess(runtimeProc)]);
    },
  };
}

export function attachErrorCollectors(page: Page): {
  pageErrors: string[];
  consoleErrors: string[];
} {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

export async function findLegalSwapCells(page: Page): Promise<[number, number]> {
  const pair = await page.locator('.board-hit button[data-cell]').evaluateAll((buttons) => {
    const grid: string[][] = Array.from({ length: 8 }, () => Array(8).fill(''));
    for (const btn of buttons) {
      const idx = Number(btn.getAttribute('data-cell'));
      const aria = btn.getAttribute('aria-label') ?? '';
      const gem = aria.split(':').slice(1).join(':').trim();
      const r = Math.floor(idx / 8);
      const c = idx % 8;
      if (r >= 0 && r < 8 && c >= 0 && c < 8) {
        grid[r][c] = gem === 'trống' ? '' : gem;
      }
    }
    const hasMatch = (g: string[][]): boolean => {
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c <= 5; c += 1) {
          const v = g[r][c];
          if (v && v === g[r][c + 1] && v === g[r][c + 2]) return true;
        }
      }
      for (let c = 0; c < 8; c += 1) {
        for (let r = 0; r <= 5; r += 1) {
          const v = g[r][c];
          if (v && v === g[r + 1][c] && v === g[r + 2][c]) return true;
        }
      }
      return false;
    };
    const swapAndTest = (r1: number, c1: number, r2: number, c2: number): boolean => {
      const copy = grid.map((row) => [...row]);
      const tmp = copy[r1][c1];
      copy[r1][c1] = copy[r2][c2];
      copy[r2][c2] = tmp;
      return hasMatch(copy);
    };
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if (c + 1 < 8 && swapAndTest(r, c, r, c + 1)) {
          return [r * 8 + c, r * 8 + (c + 1)] as [number, number];
        }
        if (r + 1 < 8 && swapAndTest(r, c, r + 1, c)) {
          return [r * 8 + c, (r + 1) * 8 + c] as [number, number];
        }
      }
    }
    return null;
  });

  if (!pair) {
    throw new Error('No legal 3-match swap found in rendered Pokiwar board DOM');
  }
  return pair;
}
