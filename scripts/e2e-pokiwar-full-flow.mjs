#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apply_action_json,
  choose_ai_action_json,
  initSync,
  start_match_json,
} from '../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = (process.env.POKIWAR_E2E_URL || 'http://127.0.0.1:5178').replace(/\/+$/, '');
const wsBase = baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');

const wasmBytes = await readFile(
  path.join(repoRoot, 'crates/pokiwar-combat-wasm/browser/dist/pokiwar_bg.wasm'),
);
initSync({ module: wasmBytes });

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
  return { status: res.status, ok: res.ok, data };
}

function findLegalSwapOnBoard(board, actor) {
  const cloneAndCheck = (r1, c1, r2, c2) => {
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
      if (c + 1 < 8 && cloneAndCheck(r, c, r, c + 1)) {
        return { type: 'swap', actor, from: r * 8 + c, to: r * 8 + (c + 1) };
      }
      if (r + 1 < 8 && cloneAndCheck(r, c, r + 1, c)) {
        return { type: 'swap', actor, from: r * 8 + c, to: (r + 1) * 8 + c };
      }
    }
  }
  throw new Error('No legal 3-match swap found on board');
}

function simulatePveStageReplay(seedStr, config) {
  let resolution = JSON.parse(start_match_json(BigInt(seedStr), JSON.stringify(config)));
  let state = JSON.parse(resolution.state_json);
  const playerActions = [];
  const configStr = JSON.stringify(config);
  let steps = 0;
  while (state.phase?.type === 'playing') {
    const action = JSON.parse(choose_ai_action_json(resolution.state_json, configStr));
    if (state.active_side === 'player') {
      playerActions.push(action);
    }
    resolution = JSON.parse(apply_action_json(resolution.state_json, configStr, JSON.stringify(action)));
    state = JSON.parse(resolution.state_json);
    steps += 1;
    if (steps > 400) throw new Error('PvE replay exceeded 400 steps');
  }
  return { playerActions, endedPhase: state.phase };
}

const NativeWebSocket = globalThis.WebSocket;

class WsClient {
  constructor(url) {
    this.ws = new NativeWebSocket(url);
    this.queue = [];
    this.waiters = [];
    this.closed = false;
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      const idx = this.waiters.findIndex((w) => w.predicate(msg));
      if (idx >= 0) {
        const [waiter] = this.waiters.splice(idx, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(msg);
      } else {
        this.queue.push(msg);
      }
    });
    this.ws.addEventListener('close', () => {
      this.closed = true;
    });
  }

  async waitOpen(timeoutMs = 10000) {
    if (this.ws.readyState === NativeWebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS open timeout')), timeoutMs);
      this.ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`WS open error: ${err?.message ?? 'unknown'}`));
      });
    });
  }

  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  async nextMatching(predicate, label, timeoutMs = 15000) {
    const existingIdx = this.queue.findIndex(predicate);
    if (existingIdx >= 0) {
      return this.queue.splice(existingIdx, 1)[0];
    }
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out waiting for WS message: ${label}`)),
        timeoutMs,
      );
      this.waiters.push({ predicate, timer, resolve });
    });
  }

  nextType(type, timeoutMs = 15000) {
    return this.nextMatching((m) => m.type === type, `type=${type}`, timeoutMs);
  }

  async close() {
    if (!this.closed && this.ws.readyState <= NativeWebSocket.OPEN) {
      this.ws.close();
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

async function connectWs(token) {
  const client = new WsClient(`${wsBase}/ws/pokiwar/v1/pvp?token=${encodeURIComponent(token)}`);
  await client.waitOpen();
  const connected = await client.nextType('connected');
  return { client, connected };
}

async function registerAndLogin(prefix, starterPetId) {
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const username = `${prefix}_${suffix}`;
  const password = 'pokiwar_e2e_password';

  const reg = await apiJson('/api/pokiwar/v1/auth/register', {
    method: 'POST',
    body: {
      username,
      password,
      display_name: `E2E ${prefix}`,
      starter_pet_id: starterPetId,
    },
  });
  assert.equal(reg.status, 201, `register ${username} failed: ${JSON.stringify(reg.data)}`);

  // Verify persistence in PostgreSQL via fresh login + /auth/me.
  const login = await apiJson('/api/pokiwar/v1/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(login.status, 200, `login ${username} failed: ${JSON.stringify(login.data)}`);
  const token = login.data.token;
  const playerId = login.data.account.player_id;
  assert.ok(token && playerId);

  const me = await apiJson('/api/pokiwar/v1/auth/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.data.account.player_id, playerId);

  return { username, playerId, token, profile: me.data.profile };
}

async function winStageUntilRequired(player, stageId, petId, targetWins) {
  let wins = player.profile.stage_progress?.[stageId]?.wins ?? 0;
  let attempts = 0;
  let lastComplete = null;
  while (wins < targetWins) {
    attempts += 1;
    assert.ok(attempts <= 12, `${player.username} exceeded 12 attempts for ${stageId}`);
    const started = await apiJson('/api/pokiwar/v1/pve/start', {
      method: 'POST',
      token: player.token,
      body: { player_id: player.playerId, stage_id: stageId, pet_id: petId },
    });
    assert.equal(started.status, 200, `pve/start failed: ${JSON.stringify(started.data)}`);
    const sim = simulatePveStageReplay(started.data.seed, started.data.config);
    const completed = await apiJson('/api/pokiwar/v1/pve/complete', {
      method: 'POST',
      token: player.token,
      body: { match_id: started.data.match_id, actions: sim.playerActions },
    });
    assert.equal(completed.status, 200, `pve/complete failed: ${JSON.stringify(completed.data)}`);
    assert.equal(completed.data.verified, true);
    player.profile = completed.data.profile;
    if (completed.data.won) {
      wins = completed.data.outcome.total_wins;
      lastComplete = completed.data;
    }
  }
  return { wins, attempts, lastComplete };
}

async function main() {
  const catalogDir = path.join(repoRoot, 'packages/pokiwar-catalog/data');
  const [petsFile, cardsFile, campaignsFile] = await Promise.all([
    readFile(path.join(catalogDir, 'pets.json'), 'utf8').then((s) => JSON.parse(s)),
    readFile(path.join(catalogDir, 'cards.json'), 'utf8').then((s) => JSON.parse(s)),
    readFile(path.join(catalogDir, 'campaigns.json'), 'utf8').then((s) => JSON.parse(s)),
  ]);
  const stage1 = campaignsFile.stages.find((s) => s.id === 'r1_s1') ?? campaignsFile.stages[0];
  assert.ok(stage1, 'Expected at least one PvE stage in campaigns.json');
  const milestonePetId = stage1.milestone_pet_id;
  const milestonePet = petsFile.pets.find((p) => p.id === milestonePetId);
  assert.ok(milestonePet, `Missing milestone pet ${milestonePetId} in pets.json`);
  const milestoneLine = milestonePet.evolution_line;
  const alicePetId =
    (petsFile.pets.find((p) => p.tier === 'basic' && p.id !== milestonePetId) ?? petsFile.pets[0]).id;
  const bobPetId = milestonePetId;

  // 1. Verify Web Proxy & Runtime Health
  const webRes = await fetch(`${baseUrl}/`);
  assert.equal(webRes.status, 200, 'pokiwar-web index failed');
  const html = await webRes.text();
  assert.ok(html.includes('<html') || html.includes('<!doctype html'), 'unexpected web index HTML');

  const health = await apiJson('/api/pokiwar/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.service, 'aetheria-game-runtime');
  assert.equal(health.data.pets, petsFile.pets.length);
  assert.equal(health.data.stages, campaignsFile.stages.length);

  // 2. Register + Re-login two players persisted in PostgreSQL
  const alice = await registerAndLogin('e2e_alice', alicePetId);
  const bob = await registerAndLogin('e2e_bob', bobPetId);

  // 3. PvE Stage 1 (milestone_pet_id):
  //    - Alice gets new Pet `milestonePetId`
  //    - Bob already owns `milestonePetId`, so duplicate converts to 10 `milestoneLine` shards
  const alicePve = await winStageUntilRequired(alice, stage1.id, alicePetId, stage1.required_wins);
  assert.equal(alicePve.wins, stage1.required_wins);
  assert.equal(alicePve.lastComplete.outcome.milestone_pet?.kind, 'unlocked_new');
  assert.equal(alicePve.lastComplete.outcome.milestone_pet?.pet_id, milestonePetId);
  assert.ok(alice.profile.owned_pets[milestonePetId]);

  const bobPve = await winStageUntilRequired(bob, stage1.id, bobPetId, stage1.required_wins);
  assert.equal(bobPve.wins, stage1.required_wins);
  assert.equal(bobPve.lastComplete.outcome.milestone_pet?.kind, 'converted_duplicate_to_shards');
  assert.equal(bobPve.lastComplete.outcome.milestone_pet?.pet_id, milestonePetId);
  assert.equal(bobPve.lastComplete.outcome.milestone_pet?.shards_awarded, 10);
  assert.ok((bob.profile.pet_shards[milestoneLine] ?? 0) >= 10);

  // 4. Progression: Level up Pet -> Equip & Upgrade Card -> Open Capture Orbs Batch -> Update Squads
  const levelUp = await apiJson(`/api/pokiwar/v1/profiles/${alice.playerId}/level-up`, {
    method: 'POST',
    token: alice.token,
    body: { pet_id: alicePetId },
  });
  assert.equal(levelUp.status, 200, `level-up failed: ${JSON.stringify(levelUp.data)}`);
  assert.equal(levelUp.data.outcome.new_level, 2);

  const testCardId = Object.keys(alice.profile.owned_cards ?? {})[0] ?? cardsFile.cards[0].id;
  const equip = await apiJson(`/api/pokiwar/v1/profiles/${alice.playerId}/cards/equip`, {
    method: 'POST',
    token: alice.token,
    body: { pet_id: alicePetId, card_id: testCardId },
  });
  assert.equal(equip.status, 200);
  assert.equal(equip.data.outcome.card_id, testCardId);

  const cardUpgrade = await apiJson(`/api/pokiwar/v1/profiles/${alice.playerId}/cards/upgrade`, {
    method: 'POST',
    token: alice.token,
    body: { card_id: testCardId },
  });
  assert.equal(cardUpgrade.status, 200, `card upgrade failed: ${JSON.stringify(cardUpgrade.data)}`);
  assert.equal(cardUpgrade.data.outcome.new_level, 2);

  const orbs = await apiJson(`/api/pokiwar/v1/profiles/${alice.playerId}/open-orbs`, {
    method: 'POST',
    token: alice.token,
    body: { orb_tier: 1, count: 2 },
  });
  assert.equal(orbs.status, 200, `open-orbs failed: ${JSON.stringify(orbs.data)}`);
  assert.equal(orbs.data.outcome.results.length, 2);

  const aliceTeam = [alicePetId, milestonePetId];
  const aliceSquads = await apiJson(`/api/pokiwar/v1/profiles/${alice.playerId}/squads`, {
    method: 'POST',
    token: alice.token,
    body: {
      squads: {
        pve_pet_id: alicePetId,
        pvp_1v1: [alicePetId],
        pvp_3v3: aliceTeam,
        pvp_5v5_attack: aliceTeam,
        pvp_5v5_defense: aliceTeam,
      },
    },
  });
  assert.equal(aliceSquads.status, 200);
  assert.deepEqual(aliceSquads.data.outcome.squads.pvp_5v5_attack, aliceTeam);

  const bobSquads = await apiJson(`/api/pokiwar/v1/profiles/${bob.playerId}/squads`, {
    method: 'POST',
    token: bob.token,
    body: {
      squads: {
        pve_pet_id: bobPetId,
        pvp_1v1: [bobPetId],
        pvp_3v3: [bobPetId],
        pvp_5v5_attack: [bobPetId],
        pvp_5v5_defense: [bobPetId],
      },
    },
  });
  assert.equal(bobSquads.status, 200);

  // 5A. Real 2-player 1v1 PvP over WebSocket (through pokiwar-web WS proxy)
  let { client: wsAlice } = await connectWs(alice.token);
  let { client: wsBob } = await connectWs(bob.token);

  const roomCode = `e2e_${Date.now().toString(36)}`;
  wsAlice.send({ type: 'join_queue', mode: '1v1', room_code: roomCode, vs_bot: false });
  wsBob.send({ type: 'join_queue', mode: '1v1', room_code: roomCode, vs_bot: false });

  const matchAlice = await wsAlice.nextType('match_found');
  const matchBob = await wsBob.nextType('match_found');
  const matchId1v1 = matchAlice.match_id;
  assert.equal(matchBob.match_id, matchId1v1);
  assert.notEqual(matchAlice.your_side, matchBob.your_side);

  let aliceBattle = matchAlice.battle;
  let bobBattle = matchBob.battle;

  // Play 2 valid authoritative turns (handling active side + checking sync across both clients)
  const playOneTurn = async () => {
    const activeSide = aliceBattle.state.active_side;
    const isAliceTurn = activeSide === matchAlice.your_side;
    const sender = isAliceTurn ? wsAlice : wsBob;
    const action = findLegalSwapOnBoard(aliceBattle.state.board, activeSide);
    sender.send({ type: 'action', match_id: matchId1v1, action });
    const [resA, resB] = await Promise.all([
      wsAlice.nextMatching((m) => m.type === 'turn_resolved' || m.type === 'match_ended', 'alice turn'),
      wsBob.nextMatching((m) => m.type === 'turn_resolved' || m.type === 'match_ended', 'bob turn'),
    ]);
    assert.equal(resA.type, resB.type);
    aliceBattle = resA.battle;
    bobBattle = resB.battle;
    assert.equal(aliceBattle.state_hash, bobBattle.state_hash);
    return resA.type;
  };

  let endedEarly = false;
  for (let turn = 0; turn < 2; turn += 1) {
    if (aliceBattle.finished) {
      endedEarly = true;
      break;
    }
    const kind = await playOneTurn();
    if (kind === 'match_ended') {
      endedEarly = true;
      break;
    }
  }

  // 5B. Disconnect Bob & Reconnect within 45s grace window
  let reconnectedResumed = false;
  if (!endedEarly && !aliceBattle.finished) {
    await wsBob.close();
    const oppDisc = await wsAlice.nextType('opponent_disconnected');
    assert.equal(oppDisc.match_id, matchId1v1);
    assert.equal(oppDisc.grace_secs, 45);

    const reconnected = await connectWs(bob.token);
    wsBob = reconnected.client;
    assert.equal(reconnected.connected.active_match_id, matchId1v1);
    const resumed = await wsBob.nextType('match_resumed');
    assert.equal(resumed.match_id, matchId1v1);
    assert.equal(resumed.battle.state_hash, aliceBattle.state_hash);
    const oppReconn = await wsAlice.nextType('opponent_reconnected');
    assert.equal(oppReconn.match_id, matchId1v1);
    reconnectedResumed = true;

    // Play 1 more authoritative turn after reconnect if match is still active
    if (!aliceBattle.finished) {
      await playOneTurn();
    }
    if (!aliceBattle.finished) {
      wsBob.send({ type: 'forfeit', match_id: matchId1v1 });
      const [endA, endB] = await Promise.all([
        wsAlice.nextType('match_ended'),
        wsBob.nextType('match_ended'),
      ]);
      assert.equal(endA.winner_id, alice.playerId);
      assert.equal(endB.winner_id, alice.playerId);
    }
  }

  // 5C. 5v5 Defense Challenge + Leaderboard verification on Postgres
  const targets = await apiJson('/api/pokiwar/v1/pvp/5v5/targets', { token: alice.token });
  assert.equal(targets.status, 200);
  const bobTarget = targets.data.targets.find((t) => t.player_id === bob.playerId);
  assert.ok(bobTarget, `Expected Bob (${bob.playerId}) in 5v5 targets`);

  wsAlice.send({
    type: 'join_queue',
    mode: '5v5',
    target_defender_id: bob.playerId,
  });
  const match5v5 = await wsAlice.nextType('match_found');
  assert.equal(match5v5.mode, '5v5');
  assert.equal(match5v5.opponent.player_id, bob.playerId);

  if (match5v5.battle.state.active_side === match5v5.your_side && !match5v5.battle.finished) {
    const action5v5 = findLegalSwapOnBoard(match5v5.battle.state.board, match5v5.your_side);
    wsAlice.send({ type: 'action', match_id: match5v5.match_id, action: action5v5 });
    const msg5v5 = await wsAlice.nextMatching(
      (m) => m.type === 'turn_resolved' || m.type === 'match_ended',
      '5v5 turn',
    );
    if (msg5v5.type !== 'match_ended') {
      wsAlice.send({ type: 'forfeit', match_id: match5v5.match_id });
      await wsAlice.nextType('match_ended');
    }
  } else if (!match5v5.battle.finished) {
    wsAlice.send({ type: 'forfeit', match_id: match5v5.match_id });
    await wsAlice.nextType('match_ended');
  }

  const lb1v1 = await apiJson('/api/pokiwar/v1/pvp/leaderboard?mode=1v1');
  assert.equal(lb1v1.status, 200);
  assert.ok(lb1v1.data.entries.some((e) => e.player_id === alice.playerId));

  const lb5v5 = await apiJson('/api/pokiwar/v1/pvp/leaderboard?mode=5v5');
  assert.equal(lb5v5.status, 200);
  assert.ok(lb5v5.data.entries.some((e) => e.player_id === alice.playerId));

  await Promise.all([wsAlice.close(), wsBob.close()]);

  console.log(
    JSON.stringify(
      {
        e2e: 'PASS',
        baseUrl,
        alice: { playerId: alice.playerId, wins: alicePve.wins, newPet: milestonePetId, cardLv: 2 },
        bob: { playerId: bob.playerId, r1_s1_wins: bobPve.wins, duplicateShards: 10 },
        orbsOpened: orbs.data.outcome.results.length,
        pvp1v1: { matchId: matchId1v1, reconnectVerified: reconnectedResumed },
        pvp5v5: { matchId: match5v5.match_id, defenderId: bob.playerId },
        leaderboard1v1Count: lb1v1.data.entries.length,
        leaderboard5v5Count: lb5v5.data.entries.length,
      },
      null,
      2,
    ),
  );
}

void main().catch((err) => {
  console.error('[e2e-pokiwar-full-flow] FAILED:', err);
  process.exitCode = 1;
});
