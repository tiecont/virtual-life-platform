#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bindAddr = process.env.POKIWAR_SERVER_BIND?.trim() || '127.0.0.1:4410';
const serverUrl = process.env.POKIWAR_SERVER_URL?.trim() || `http://${bindAddr}`;
const webPort = process.env.POKIWAR_WEB_PORT?.trim() || '5178';

let stopping = false;
let serverProc = null;
let webProc = null;

function shutdown(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  if (webProc && webProc.exitCode === null) webProc.kill(signal);
  if (serverProc && serverProc.exitCode === null) serverProc.kill(signal);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function waitForServer(url, timeoutMs = 180_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (stopping || serverProc?.exitCode !== null) {
      throw new Error(`pokiwar-server exited early with code ${serverProc?.exitCode ?? 'unknown'}`);
    }
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return await res.json();
    } catch {
      // Wait for cargo compilation and Axum listener bind.
    }
    await new Promise((ok) => setTimeout(ok, 400));
  }
  throw new Error(`Timed out waiting for pokiwar-server at ${url}/health`);
}

async function main() {
  const storeKind = process.env.DATABASE_URL?.trim() ? 'PostgreSQL' : 'InMemoryStore';
  console.log(`[play:pokiwar:full] Starting pokiwar-server on ${bindAddr} (${storeKind})...`);

  serverProc = spawn('cargo', ['run', '-p', 'pokiwar-server'], {
    cwd: rootDir,
    env: {
      ...process.env,
      POKIWAR_SERVER_BIND: bindAddr,
    },
    stdio: 'inherit',
  });

  serverProc.once('exit', (code) => {
    if (!stopping) {
      console.error(`[play:pokiwar:full] pokiwar-server exited unexpectedly (${code ?? 1}).`);
      shutdown('SIGTERM');
      process.exitCode = code ?? 1;
    }
  });

  const health = await waitForServer(serverUrl);
  console.log(
    `[play:pokiwar:full] pokiwar-server ready (${health.pets} pets, ${health.stages} stages). Starting pokiwar-web on http://127.0.0.1:${webPort}...`,
  );

  webProc = spawn('pnpm', ['--filter', 'pokiwar-web', 'exec', 'vite', '--host', '127.0.0.1', '--port', webPort], {
    cwd: rootDir,
    env: {
      ...process.env,
      POKIWAR_SERVER_URL: serverUrl,
    },
    stdio: 'inherit',
  });

  await new Promise((resolve) => {
    webProc.once('exit', (code) => {
      shutdown('SIGTERM');
      process.exitCode = code ?? 0;
      resolve();
    });
  });
}

void main().catch((err) => {
  console.error('[play:pokiwar:full] Failed:', err instanceof Error ? err.message : String(err));
  shutdown('SIGTERM');
  process.exitCode = 1;
});
