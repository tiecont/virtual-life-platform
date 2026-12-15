#!/usr/bin/env node
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

function parseArg(name, fallback) {
  const flag = `--${name}`;
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] !== undefined) {
    return process.argv[idx + 1];
  }
  return fallback;
}

const baseUrl = String(parseArg('base-url', process.env.POKIWAR_BENCH_URL || 'http://127.0.0.1:4400')).replace(/\/+$/, '');
const roomsCount = Math.max(1, Number(parseArg('rooms', process.env.POKIWAR_BENCH_ROOMS || '4')));
const wsBase = baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');

async function apiJson(route, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${method} ${route}: ${JSON.stringify(data)}`);
  }
  return data;
}

function findLegalSwap(board, actor) {
  const check = (r1, c1, r2, c2) => {
    const g = board.map((row) => [...row]);
    const tmp = g[r1][c1];
    g[r1][c1] = g[r2][c2];
    g[r2][c2] = tmp;
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c <= 5; c += 1) {
        if (g[r][c] && g[r][c] === g[r][c + 1] && g[r][c] === g[r][c + 2]) return true;
      }
    }
    for (let c = 0; c < 8; c += 1) {
      for (let r = 0; r <= 5; r += 1) {
        if (g[r][c] && g[r][c] === g[r + 1][c] && g[r][c] === g[r + 2][c]) return true;
      }
    }
    return false;
  };
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (c + 1 < 8 && check(r, c, r, c + 1)) {
        return { type: 'swap', actor, from: r * 8 + c, to: r * 8 + (c + 1) };
      }
      if (r + 1 < 8 && check(r, c, r + 1, c)) {
        return { type: 'swap', actor, from: r * 8 + c, to: (r + 1) * 8 + c };
      }
    }
  }
  throw new Error('No legal swap found on board');
}

function pickAction(battle, actorSide) {
  const card = battle.action_views?.cards?.find((c) => c.available);
  if (card) {
    return { type: 'use_card', actor: actorSide, slot_index: 0 };
  }
  const rage = battle.action_views?.rage_skill;
  if (rage?.available) {
    return { type: 'use_rage_skill', actor: actorSide };
  }
  return findLegalSwap(battle.state.board, actorSide);
}

class WsClient {
  constructor(url) {
    this.ws = new globalThis.WebSocket(url);
    this.queue = [];
    this.waiters = [];
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      const idx = this.waiters.findIndex((w) => w.predicate(msg));
      if (idx >= 0) {
        const [w] = this.waiters.splice(idx, 1);
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        this.queue.push(msg);
      }
    });
  }

  async open(timeoutMs = 10000) {
    if (this.ws.readyState === globalThis.WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS open timeout')), timeoutMs);
      this.ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      this.ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('WS connection error'));
      }, { once: true });
    });
  }

  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  recv(predicate, timeoutMs = 15000) {
    const queuedIdx = this.queue.findIndex(predicate);
    if (queuedIdx >= 0) {
      return Promise.resolve(this.queue.splice(queuedIdx, 1)[0]);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error('WS message wait timeout'));
      }, timeoutMs);
      this.waiters.push({ predicate, resolve, timer });
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore close errors
    }
  }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runRoom(roomIdx, starterPetId, latenciesMs) {
  const guestA = await apiJson('/api/pokiwar/v1/auth/guest', {
    method: 'POST',
    body: { starter_pet_id: starterPetId, display_name: `BenchA_${roomIdx}` },
  });
  const guestB = await apiJson('/api/pokiwar/v1/auth/guest', {
    method: 'POST',
    body: { starter_pet_id: starterPetId, display_name: `BenchB_${roomIdx}` },
  });

  const wsA = new WsClient(`${wsBase}/ws/pokiwar/v1/pvp?token=${encodeURIComponent(guestA.token)}`);
  const wsB = new WsClient(`${wsBase}/ws/pokiwar/v1/pvp?token=${encodeURIComponent(guestB.token)}`);

  try {
    await Promise.all([wsA.open(), wsB.open()]);
    await Promise.all([
      wsA.recv((m) => m.type === 'connected'),
      wsB.recv((m) => m.type === 'connected'),
    ]);

    const roomCode = `bench-1v1-${Date.now()}-${roomIdx}`;
    wsA.send({ type: 'join_queue', mode: '1v1', room_code: roomCode });
    await wsA.recv((m) => m.type === 'queued');
    wsB.send({ type: 'join_queue', mode: '1v1', room_code: roomCode });

    const [foundA, foundB] = await Promise.all([
      wsA.recv((m) => m.type === 'match_found'),
      wsB.recv((m) => m.type === 'match_found'),
    ]);

    const matchId = foundA.match_id;
    assert.equal(foundB.match_id, matchId);

    const sideToClient = new Map([
      [foundA.your_side, wsA],
      [foundB.your_side, wsB],
    ]);
    let battle = foundA.battle;

    while (!battle.finished) {
      const actorSide = battle.state.active_side;
      const actorClient = sideToClient.get(actorSide);
      const otherClient = actorClient === wsA ? wsB : wsA;
      const action = pickAction(battle, actorSide);

      const started = performance.now();
      actorClient.send({ type: 'action', match_id: matchId, action });
      const [msgActor, msgOther] = await Promise.all([
        actorClient.recv((m) => m.type === 'turn_resolved' || m.type === 'action_rejected'),
        otherClient.recv((m) => m.type === 'turn_resolved' || m.type === 'match_ended'),
      ]);
      latenciesMs.push(performance.now() - started);

      assert.equal(msgActor.type, 'turn_resolved', `Unexpected rejection: ${JSON.stringify(msgActor)}`);
      battle = msgActor.battle;

      if (msgActor.battle.finished || msgOther.type === 'match_ended') {
        if (msgOther.type !== 'match_ended') {
          await otherClient.recv((m) => m.type === 'match_ended');
        }
        await actorClient.recv((m) => m.type === 'match_ended');
        break;
      }
    }

    return matchId;
  } finally {
    wsA.close();
    wsB.close();
  }
}

async function main() {
  const health = await apiJson('/api/pokiwar/health');
  assert.equal(health.status, 'ok');
  const catalogRes = await apiJson('/api/pokiwar/v1/catalog');
  const starterPet = catalogRes.bundle?.pets_file?.pets?.find((p) => p.tier === 'basic')?.id;
  assert.ok(starterPet, 'Catalog must expose at least one basic starter pet');

  const latenciesMs = [];
  const wallStart = performance.now();
  const matchIds = await Promise.all(
    Array.from({ length: roomsCount }, (_, idx) => runRoom(idx + 1, starterPet, latenciesMs)),
  );
  const totalElapsedMs = performance.now() - wallStart;
  latenciesMs.sort((a, b) => a - b);

  const report = {
    baseUrl,
    rooms: roomsCount,
    matchesSettled: matchIds.length,
    totalTurnsRecorded: latenciesMs.length,
    totalElapsedMs: Number(totalElapsedMs.toFixed(2)),
    turnLatencyMs: {
      p50: Number(percentile(latenciesMs, 50).toFixed(2)),
      p95: Number(percentile(latenciesMs, 95).toFixed(2)),
      p99: Number(percentile(latenciesMs, 99).toFixed(2)),
      max: Number((latenciesMs[latenciesMs.length - 1] ?? 0).toFixed(2)),
    },
  };
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('PvP load benchmark failed:', err);
  process.exit(1);
});
