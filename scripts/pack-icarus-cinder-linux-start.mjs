import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readlink, realpath, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { privatePetDuelBundle } from './private-pet-duel-config.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const candidate = 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json';
const manifest = JSON.parse(await readFile(join(root, 'distribution.json'), 'utf8'));
const binary = join(root, 'bin', 'aetheria-game-runtime');
const wrapper = join(root, 'scripts', 'with-test-db.mjs');
const launcher = join(root, 'scripts', 'play-linux-functional.mjs');
const args = process.argv.slice(2);

const inside = args[0] === '--inside';
const mode = inside ? args[1] : args[0] ?? '--play';
const duel = manifest.mode === 'private-pet-duel';
const sessions = new Map(duel ? [['--play', '--pet-b-duel'], ['--play-1080p', '--pet-b-duel']] : [
  ['--play', '--icarus-cinder-campaign'],
  ['--capture', '--icarus-cinder-capture'],
  ['--capture-fixture', '--icarus-cinder-capture-fixture'],
  ['--ultimate', '--icarus-ultimate-capture'],
]);
const film = mode === '--cinematic' || mode === '--cinematic-once';
const allowed = [...sessions.keys(), '--check', '--check-files', ...(duel ? [] : ['--cinematic', '--cinematic-once'])];
const within = path => path.startsWith(root + sep);
assert.ok(process.platform === 'linux' && process.arch === 'x64', 'Gói này dành cho Linux x86-64.');
assert.ok(allowed.includes(mode) && args.length <= (inside ? 2 : 1), 'Dùng ./start-icarus.sh [--check|--capture|--capture-fixture|--ultimate|--cinematic]');
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.classification, 'DRAFT_ONLY / OFFLINE_ONLY / NO_GO_PUBLIC');
assert.equal(process.versions.node, manifest.node);
assert.equal(manifest.postgresImage, 'postgres:17.7-alpine');
process.chdir(root);

function run(command, args, reason) {
  const result = spawnSync(command, args, { encoding: 'utf8', cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  if (result.error || result.status !== 0) throw Error(reason);
  return result.stdout;
}

async function verifyPackage() {
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 10);
  const seen = new Set();
  for (const item of manifest.files) {
    const path = resolve(root, item.path);
    assert.ok(within(path) && !seen.has(path), 'Manifest path invalid: ' + item.path);
    seen.add(path);
    const stat = await lstat(path);
    if (item.link !== undefined) {
      assert.ok(stat.isSymbolicLink() && !isAbsolute(item.link));
      assert.equal(await readlink(path), item.link);
      assert.ok(within(await realpath(path)), 'Link leaves the private package: ' + item.path);
      continue;
    }
    assert.ok(stat.isFile() && within(await realpath(path)), 'Gói thiếu file: ' + item.path);
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(path)) hash.update(bytes);
    assert.equal(hash.digest('hex'), item.sha256, 'File không khớp manifest: ' + item.path);
  }
  const listed = new Map(manifest.files.map(file => [file.path,file.sha256]));
  assert.equal(listed.get('bin/aetheria-game-runtime'), manifest.runtimeSha256);
  assert.equal(listed.get('player/Aetheria'), manifest.unityExecutableSha256);
  assert.equal(listed.get('scripts/play-linux-functional.mjs'), manifest.compiledLauncherSha256);
  const dataPrefix = 'player/Aetheria_Data/';
  const dataFiles = manifest.files.filter(file => file.path.startsWith(dataPrefix));
  const dataIndex = dataFiles.map(file => file.path.slice(dataPrefix.length) + '\t' + file.sha256 + '\n').join('');
  assert.ok(dataFiles.length > 0 && dataFiles.every(file => file.sha256));
  assert.equal(createHash('sha256').update(dataIndex).digest('hex'), manifest.unityDataPackageSha256);
  const temp = await mkdtemp(join(tmpdir(), 'pet-arena-config-'));
  try {
    const input = duel ? join(temp, 'duel.json') : join(root, candidate);
    if (duel) await writeFile(input, JSON.stringify(await privatePetDuelBundle(root)));
    const check = run(binary, ['--check-gameplay-config', input], 'Rust could not validate the packaged rules.');
    assert.ok(check.includes(manifest.gameplayDigest), 'Packaged gameplay digest differs.');
  } finally { await rm(temp, {recursive: true, force: true}); }
  const require = createRequire(import.meta.url);
  for (const name of ['pg', '../apps/platform-api/dist/app.js',
    '../apps/platform-api/dist/shared/config/environment.js', '../apps/platform-api/dist/shared/database/migrations.js',
    '../apps/platform-api/dist/features/gameplay/modules/config/application/seed-gameplay-config.js',
    '../apps/platform-api/dist/features/gameplay/modules/config/infrastructure/engine-validator.js'])
    require(name);
}

function verifyHost() {
  run('docker', ['compose', 'version'], 'Cần Docker Engine và Docker Compose trên máy này.');
  run('docker', ['image', 'inspect', manifest.postgresImage],
    'Docker chưa có image ' + manifest.postgresImage + '. Gói này chạy với image đã lưu sẵn.');
  run('openssl', ['version'], 'Cần OpenSSL để tạo khóa TLS tạm cho mỗi lượt chơi.');
  run('ip', ['-Version'], 'Cần iproute2 để dò subnet cục bộ khi Docker cần subnet riêng.');
}

function withDisposableDatabase() {
  const env = { ...process.env };
  for (const key of ['TEST_DATABASE_URL', 'DATABASE_URL', 'NODE_OPTIONS', 'NODE_PATH']) delete env[key];
  const child = spawn(process.execPath, [wrapper, process.execPath, fileURLToPath(import.meta.url), '--inside', mode],
    { cwd: root, env, stdio: 'inherit' });
  return waitForPlayer(child);
}

function playCinderFilm() {
  const env = { ...process.env };
  for (const key of ['AETHERIA_WAVE1_API', 'AETHERIA_ARENA8_API', 'AETHERIA_ARENA8_NATIVE', 'AETHERIA_ARENA8_FUNCTIONAL'])
    delete env[key];
  const filmArgs = ['-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720',
    '-aetheria-icarus-cinder-film'];
  if (mode === '--cinematic-once') filmArgs.push('-aetheria-icarus-film-once');
  return waitForPlayer(spawn(join(root, 'player', 'Aetheria'), filmArgs,
    { cwd: root, env, stdio: 'inherit' }));
}

function waitForPlayer(child) {
  const terminate = signal => child.kill(signal);
  const onInt = () => terminate('SIGINT');
  const onTerm = () => terminate('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  return new Promise((done, fail) => {
    child.once('close', code => {
      process.removeListener('SIGINT', onInt);
      process.removeListener('SIGTERM', onTerm);
      done(code ?? 1);
    });
    child.once('error', fail);
  });
}

try {
  if (inside) {
    assert.match(process.env.AETHERIA_TEST_DB_PROJECT ?? '', /^aetheria-soulbound-test-[a-f0-9]{8}$/);
    assert.ok(sessions.has(mode));
    process.env[duel ? 'AETHERIA_DUEL_PLAYER_OUTPUT' : 'AETHERIA_ICARUS_PLAYER_OUTPUT'] = join(root, 'player');
    process.env[duel ? 'AETHERIA_DUEL_RUNTIME' : 'AETHERIA_ICARUS_RUNTIME'] = binary;
    if (duel) process.env.AETHERIA_DUEL_RESOLUTION = mode === '--play-1080p' ? '1080p' : '720p';
    process.argv = [process.execPath, launcher, sessions.get(mode)];
    await import('./play-linux-functional.mjs');
  } else {
    await verifyPackage();
    if (film) {
      process.exitCode = await playCinderFilm();
    } else {
      if (mode !== '--check-files') verifyHost();
      if (mode === '--check' || mode === '--check-files')
        console.log((duel ? 'Pet Duel' : 'Icarus') + ' private Linux verified · Unity ' + manifest.unityRevision + ' · Rust ' + manifest.runtimeRevision);
      else process.exitCode = await withDisposableDatabase();
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
