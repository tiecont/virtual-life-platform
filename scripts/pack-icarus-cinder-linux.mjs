import assert from 'node:assert/strict';
import {privatePetDuelBundle, privatePetDuelPatch} from './private-pet-duel-config.mjs';
import {unityDataDigest} from './private-linux-player-files.mjs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, constants } from 'node:fs';
import { access, chmod, copyFile, cp, lstat, mkdir, mkdtemp, open, readFile, readdir, readlink, realpath,
  rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
process.umask(0o077);
const options = parseArgs({ options: {
  player: { type: 'string' }, runtime: { type: 'string' },
  'runtime-revision': { type: 'string' }, output: { type: 'string' }, alpha: { type: 'boolean' }, help: { type: 'boolean' },
} }).values;
const usage = 'node scripts/pack-icarus-cinder-linux.mjs --player <built-player-directory> --runtime <rust-binary> --runtime-revision <full-source-sha> --output <new-archive.tar.gz> [--alpha]';
if (options.help) {
  console.log(usage);
  process.exit(0);
}

const privateMode = 'DRAFT_ONLY / OFFLINE_ONLY / NO_GO_PUBLIC';
const config = 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json';
const scripts = ['with-test-db.mjs', 'test-environment.mjs', 'postgres-backup.mjs',
  'runtime-admission-test-tls.mjs', 'private-alpha-profile.mjs', 'private-alpha-local-players.mjs',
  'private-pet-duel-config.mjs', 'packaged-solo-nature-probe.mjs', 'pack-icarus-cinder-linux-start.mjs'];
const app = 'apps/platform-api';
const git = args => run('git', args);
const shaPattern = /^[0-9a-f]{40}$/;
const blockedPath = /(^|\/)(\.env[^/]*|\.git[^/]*|\.npmrc|\.pnpmfile\.cjs|[^/]+\.(pem|key|p12|pfx|jks))($|\/)/i;
const within = (parent, child) => child === parent || child.startsWith(parent + sep);
const linux = process.platform === 'linux' && process.arch === 'x64';

function run(command, args, cwd = root, stdout = 'pipe') {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8',
    stdio: ['ignore', stdout, 'inherit'] });
  if (result.error || result.status !== 0) throw Error(command + ' failed: ' + (result.error?.code ?? result.status));
  return result.stdout?.trim();
}

async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function sha(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}

async function hashText(content) {
  return createHash('sha256').update(content).digest('hex');
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function fileIndex(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await fileIndex(path, name + '/'));
    else if (entry.isFile()) files.push({ path: name, sha256: await sha(path) });
    else if (entry.isSymbolicLink()) files.push({ path: name, link: await readlink(path) });
    else throw Error('Cannot index non-file package content: ' + name);
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

async function copyRegular(source, target) {
  assert.ok((await lstat(source)).isFile(), 'Expected a normal source file: ' + source);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
}

async function copyDependencyFiles(source, target) {
  await cp(source, target, { recursive: true, filter: async file => {
    const path = relative(source, file);
    if (blockedPath.test(path) || path.split(sep).includes('node_modules') ||
        path.split(sep).some(piece => /(^__tests__$|^tests?$|\.test\.[cm]?js$)/.test(piece))) return false;
    if ((await lstat(file)).isSymbolicLink()) throw Error('Dependency contains a package-local symbolic link: ' + path);
    return true;
  } });
}

function requireElf(path) {
  return open(path, 'r').then(async file => {
    try {
      const header = Buffer.alloc(20);
      const { bytesRead } = await file.read(header, 0, header.length, 0);
      assert.ok(bytesRead === 20 && header.subarray(0, 7).toString('hex') === '7f454c46020101' &&
        header.readUInt16LE(18) === 62, 'Expected a Linux x86-64 ELF: ' + basename(path));
    } finally { await file.close(); }
  });
}

async function packageModules(target) {
  const installed = join(root, 'node_modules', '.pnpm');
  const workspaces = join(root, 'packages');
  const captured = new Map();
  const dependencyBase = join(target, 'node_modules', '.deps');
  async function locate(parent, name) {
    for (let cursor = parent; within(root, cursor); cursor = dirname(cursor)) {
      const candidate = join(cursor, 'node_modules', name);
      if (await exists(candidate)) return realpath(candidate);
    }
  }

  async function linkDependency(parent, name, dependency) {
    const destination = join(parent, name);
    await mkdir(dirname(destination), { recursive: true });
    await symlink(relative(dirname(destination), dependency), destination, 'dir');
  }

  async function materialize(path, destination) {
    const saved = captured.get(path);
    if (saved) return saved;
    if (!within(installed, path) && !within(workspaces, path) && path !== join(root, app))
      throw Error('Dependency resolves outside the pinned workspace: ' + path);
    const data = await readJson(join(path, 'package.json'));
    const nodeModules = destination ? join(destination, 'node_modules') :
      join(dependencyBase, String(captured.size).padStart(3, '0'), 'node_modules');
    const directory = destination ?? join(nodeModules, data.name);
    captured.set(path, directory);
    await mkdir(dirname(directory), { recursive: true });
    if (within(installed, path)) await copyDependencyFiles(path, directory);
    else {
      await copyRegular(join(path, 'package.json'), join(directory, 'package.json'));
      await copyDependencyFiles(join(path, 'dist'), join(directory, 'dist'));
    }

    const optional = new Set([...Object.keys(data.optionalDependencies ?? {}),
      ...Object.keys(data.peerDependencies ?? {}).filter(peer => data.peerDependenciesMeta?.[peer]?.optional)]);
    for (const name of new Set([...Object.keys(data.dependencies ?? {}),
      ...Object.keys(data.optionalDependencies ?? {}), ...Object.keys(data.peerDependencies ?? {})])) {
      const dependency = await locate(path, name);
      if (!dependency) {
        if (optional.has(name)) continue;
        throw Error('Missing installed production package ' + name + ' for ' + data.name);
      }
      await linkDependency(nodeModules, name, await materialize(dependency));
    }
    return directory;
  }

  const appPath = join(root, app);
  await materialize(appPath, join(target, app));
  const pg = await locate(appPath, 'pg');
  assert.ok(pg, 'The launcher requires the pinned pg dependency.');
  await linkDependency(join(target, 'node_modules'), 'pg', await materialize(pg));
  return captured.size;
}

async function stageLaunchers(target, duel, alpha) {
  for (const name of scripts) await copyRegular(join(root, 'scripts', name), join(target, 'scripts', name));
  const original = await readFile(join(root, 'scripts', 'play-linux-functional.mjs'), 'utf8');
  const compiled = original.replaceAll(/'\.\.\/apps\/platform-api\/src\/([^']+)\.ts'/g,
    "'../apps/platform-api/dist/$1.js'");
  assert.equal([...compiled.matchAll(/require\('\.\.\/apps\/platform-api\/dist\//g)].length, 5);
  assert.ok(!compiled.includes("require('../apps/platform-api/src/"));
  await writeFile(join(target, 'scripts', 'play-linux-functional.mjs'), compiled);

  for (const path of [config, ...(duel ? [privatePetDuelPatch] : []), 'config/native-runtime-db-privileges.json', 'config/native-game-db-privileges.json'])
    await copyRegular(join(root, path), join(target, path));
  const compose = await readFile(join(root, 'infra/compose/test.yml'), 'utf8');
  assert.ok(compose.includes('    image: postgres:17.7-alpine\n'));
  await mkdir(join(target, 'infra', 'compose'), { recursive: true });
  await writeFile(join(target, 'infra/compose/test.yml'),
    compose.replace('    image: postgres:17.7-alpine\n', '    image: postgres:17.7-alpine\n    pull_policy: never\n'));
  await writeFile(join(target, alpha ? 'start-alpha.sh' : duel ? 'start-duel.sh' : 'start-icarus.sh'), `#!/bin/sh
set -eu
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)"
unset TEST_DATABASE_URL DATABASE_URL NODE_OPTIONS NODE_PATH
exec ./bin/node scripts/pack-icarus-cinder-linux-start.mjs "$@"
`, { mode: 0o755 });
  if(alpha)for(const [name,comment,argument] of [
    ['Aetheria Alpha','Open the private Aetheria campaign',''],
    ['Aetheria Add Local Player','Open another player in the running private campaign',' --local-player'],
  ])await writeFile(join(target,name+'.desktop'),String.raw`#!/usr/bin/env xdg-open
[Desktop Entry]
Type=Application
Name=${name}
Comment=${comment}
Exec=sh -c "cd -- \\"\\$(dirname -- \\"\\$1\\")\\" && ./start-alpha.sh${argument} || { echo Press Enter to close.; read -r reply; }" aetheria %k
Terminal=true
Categories=Game;
`, {mode:0o755});
  return { originalLauncherSha256: await hashText(original), compiledLauncherSha256: await hashText(compiled) };
}

async function main() {
  assert.ok(linux, 'Run the packager on the target Linux x86-64 workstation.');
  assert.ok(options.player && options.runtime && options.output?.endsWith('.tar.gz') && options['runtime-revision'],
    usage);
  const player = resolve(options.player);
  const runtime = resolve(options.runtime);
  const output = resolve(options.output);
  assert.ok(!await exists(output), 'Choose a new archive output path.');
  await Promise.all([access(join(player, 'Aetheria'), constants.X_OK), access(runtime, constants.X_OK),
    requireElf(join(player, 'Aetheria')), requireElf(runtime), requireElf(process.execPath)]);
  const receipt = await readJson(join(player, 'assembly.json'));
  assert.notEqual(receipt.mode, 'layout-only', 'A layout review cannot be packaged as a match.');
  const duel = receipt.mode === 'private-pet-duel';
  const alpha=options.alpha===true;
  assert.ok(!alpha||duel,'Alpha needs a private duel player built with the existing campaign scenes.');
  if(alpha){
    // A private duel player before the integrated world scene build is not
    // eligible for the combined package.
    const builder=git(['show',receipt.revision+':apps/unity-client/Assets/Aetheria/Editor/ProjectBuild.cs']);
    assert.match(builder,/PrivateDuelLinux\(\)[\s\S]*?Build\(BuildTarget\.StandaloneLinux64, "Builds\/PrivateDuel\/Aetheria", ProjectScenes\.PlayerScenes\)/,
      'The alpha player must pack the common world and Pet Arena scenes.');
  }
  const source = git(['rev-parse', 'HEAD']);
  const runtimeRevision = options['runtime-revision'];
  assert.match(receipt.revision, shaPattern);
  assert.match(runtimeRevision, shaPattern);
  git(['cat-file', '-e', runtimeRevision + '^{commit}']);
  git(['cat-file', '-e', receipt.revision + '^{commit}']);
  const buildScope = ['apps/platform-api', 'apps/unity-client/Assets', 'apps/unity-client/Packages',
    'apps/unity-client/ProjectSettings', 'packages', 'package.json', 'pnpm-workspace.yaml',
    'pnpm-lock.yaml', config, ...(duel ? [privatePetDuelPatch] : []), 'infra/compose/test.yml', 'config/native-runtime-db-privileges.json',
    'config/native-game-db-privileges.json', 'scripts/play-linux-functional.mjs', ...scripts.filter(name =>
      !name.startsWith('pack-icarus')).map(name => 'scripts/' + name), 'scripts/copy-migrations.mjs'];
  git(['diff', '--exit-code', '--quiet', receipt.revision, source, '--', ...buildScope]);
  git(['diff', '--exit-code', '--quiet', 'HEAD', '--', ...buildScope]);
  const runtimeScope = ['crates', 'contracts', 'Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', '.cargo'];
  git(['diff', '--exit-code', '--quiet', runtimeRevision, receipt.revision, '--', ...runtimeScope]);
  const runtimeSha256 = await sha(runtime);
  assert.equal(await sha(join(player, 'Aetheria')), receipt.executableSha256);
  assert.equal(await unityDataDigest(join(player, 'Aetheria_Data')), receipt.dataPackageSha256);
  const configTemp = await mkdtemp(join(tmpdir(), 'pet-arena-config-'));
  let engineDigest,duelGameplayDigest;
  try {
    const input = duel ? join(configTemp, 'duel.json') : join(root, config);
    if (duel) {
      const bundle = await privatePetDuelBundle(root);
      assert.match(receipt.artManifestSha256, /^[a-f0-9]{64}$/);
      assert.deepEqual([...receipt.petIds].sort(), [...bundle.privateDuel.petIds].sort());
      await writeFile(input, JSON.stringify(bundle));
    }
    const check=file=>{
      const verdict=JSON.parse(run(runtime,['--check-gameplay-config',file]));
      assert.match(verdict.digest,/^[a-f0-9]{64}$/,'The matching Rust runtime must validate the published input.');
      return verdict.digest;
    };
    engineDigest=check(alpha?join(root,config):input);
    if(alpha)duelGameplayDigest=check(input);
  } finally { await rm(configTemp, {recursive: true, force: true}); }
  const requiredNode = (await readJson(join(root, 'package.json'))).engines.node.replace(/\.x$/, '.');
  assert.ok(process.versions.node.startsWith(requiredNode), 'Pack with the package.json Node version.');
  const nodeLicense = resolve(dirname(process.execPath), '..', 'LICENSE');
  assert.ok(await exists(nodeLicense), 'The pinned Node distribution license is required beside its binary.');

  run('pnpm', ['build:packages'], root, 'inherit');
  run('pnpm', ['--filter', '@aetheria/platform-api', 'build'], root, 'inherit');
  const temp = await mkdtemp(join(tmpdir(), 'icarus-linux-package-'));
  const name = (alpha ? 'Aetheria-Private-Alpha-' : duel ? 'Aetheria-Pet-Duel-' : 'Aetheria-Icarus-Cinder-') + receipt.revision.slice(0, 8);
  const target = join(temp, name);
  const partialArchive = output + '.partial-' + process.pid;
  try {
    await mkdir(join(target, 'player'), { recursive: true });
    for (const file of ['Aetheria', 'Aetheria.config', 'UnityPlayer.so', 'assembly.json'])
      await copyRegular(join(player, file), join(target, 'player', file));
    for (const item of await readdir(player))
      if (/^lib[^/]+\.so(?:\.[^/]+)*$/.test(item)) await copyRegular(join(player, item), join(target, 'player', item));
    await cp(join(player, 'Aetheria_Data'), join(target, 'player', 'Aetheria_Data'), { recursive: true });
    await copyRegular(runtime, join(target, 'bin', 'aetheria-game-runtime'));
    await copyRegular(process.execPath, join(target, 'bin', 'node'));
    await copyRegular(nodeLicense, join(target, 'licenses', 'Node-LICENSE'));
    for (const binary of ['bin/node', 'bin/aetheria-game-runtime', 'player/Aetheria'])
      await chmod(join(target, binary), 0o755);
    const packages = await packageModules(target);
    const launch = await stageLaunchers(target, duel, alpha);
    await writeFile(join(target, 'PLAY.md'), (alpha ? [
      '# Aetheria · Private Playable Alpha','',
      'Giải nén rồi nhấp đúp Aetheria Alpha.desktop. Nếu trình quản lý tệp hỏi quyền chạy, chọn cho phép. Có thể chạy ./start-alpha.sh.',
      'Bắt đầu tại Central Plaza. Chọn Pet, vào Fire hoặc Water bằng portal và nhận phần thưởng trong game theo luật đang được công bố cục bộ.',
      'Khi cửa sổ campaign chính đã mở, nhấp đúp Aetheria Add Local Player.desktop hoặc chạy ./start-alpha.sh --local-player để mở từng cửa sổ khách, tối đa bốn cửa sổ. Mỗi vị trí lưu phiên khách riêng. Đóng cửa sổ chính hoặc chuyển sang Pet Duel sẽ đóng các cửa sổ phụ.',
      'Mở Settings tại Central Plaza để đổi tên, màu avatar, âm lượng, tắt tiếng, giảm chuyển động, hiệu ứng, tốc độ và ngôn ngữ.',
      'Chọn Pet Duel trong menu để mở sân đấu hai Pet. Chọn Central Plaza để trở về campaign. Mỗi chế độ có phiên khách riêng.',
      'Thoát sạch rồi mở lại để dùng phiên khách và tiến độ đã lưu. Dữ liệu campaign và duel được lưu trong hai Docker volumes riêng.',
      'Cần Linux x86-64, đồ họa Unity Linux, Docker Engine/Compose, image postgres:17.7-alpine đã có sẵn, OpenSSL, iproute2 và flock.',
      'Chạy ./start-alpha.sh --check để kiểm tra; --play-1080p cho cửa sổ 1920 × 1080; --duel mở thẳng sân đấu.',
      privateMode,'',
    ] : duel ? [
      '# Aetheria · Pet Duel', '',
      'Giải nén rồi chạy ./start-duel.sh. Chọn một Pet để vào đấu trường. Đổi hai ngọc liền kề hoặc dùng kỹ năng khi đủ tài nguyên.',
      'Chọn Play again ở màn kết quả để chơi lại hoặc đổi bên. Trong gói Alpha, mở Settings từ Central Plaza để chỉnh âm thanh và hình ảnh.',
      'Gói phát triển riêng cho Linux x86-64 dùng Docker Engine/Compose, image postgres:17.7-alpine đã có sẵn, OpenSSL và iproute2.',
      'Chạy ./start-duel.sh --play-1080p để mở cửa sổ 1920 × 1080 hoặc dùng --check để kiểm tra phụ thuộc.',
      'Dữ liệu trong phiên nằm trong cơ sở dữ liệu cục bộ dùng một lần.',
      privateMode, '',
    ] : [
      '# Aetheria · Icarus và Cinder Warden', '',
      'Giải nén thư mục vào vị trí có quyền ghi. Từ thư mục đã giải nén, chạy `./start-icarus.sh`.',
      'Để xem phim Icarus và Pyrecrown dựng bằng nhân vật 3D trong Unity, chạy `./start-icarus.sh --cinematic`. Chọn Xem phim hoặc nhấn Space trên sân. Chế độ trình chiếu chạy cục bộ và không cần Docker.',
      'Để kiểm tra gói và phụ thuộc mà chưa mở game, chạy `./start-icarus.sh --check`.',
      'Cần Linux x86-64, đồ họa Unity Linux, Docker Engine/Compose cục bộ, image `postgres:17.7-alpine` đã có sẵn, OpenSSL và iproute2.',
      'Docker tạo cơ sở dữ liệu dùng một lần trên loopback. Nhân vật và tiến độ trong lần chơi này được dọn khi thoát sạch.',
      'Vào Central Plaza, đi tới Cinder Terraces, chọn Icarus và Cinder Warden.',
      'Chạy `./start-icarus.sh --capture` để xem Icarus tự đấu Pyrecrown ở độ khó gốc. Các đòn xuất hiện tùy vào trận thực tế.',
      'Chạy `./start-icarus.sh --capture-fixture` để xem toàn bộ chuỗi đòn trên cùng sân đấu. Đây là trận kiểm thử riêng có tăng Mana/Nộ và điều chỉnh chỉ số Boss. Nest và Rust xử lý lệnh và quyết toán như trong trận gốc.',
      'Trong đòn đánh ngắn, chọn Trở lại bàn đấu hoặc nhấn Esc. Đồng hồ lượt tiếp tục chạy trong khi diễn đòn.',
      'Chạy `./start-icarus.sh --ultimate` để xem Icarus tích nộ và dùng Ultimate trong trận Ghost tự chơi. Chế độ này dùng cùng nhân vật và camera chiến đấu.',
      'Bản riêng cho người sở hữu. ' + privateMode, '',
    ]).join('\n'));
    const files = await fileIndex(target);
    assert.ok(files.every(file => !blockedPath.test(file.path) &&
      (file.sha256 || (!isAbsolute(file.link) && within(target, resolve(dirname(join(target, file.path)), file.link))))));
    await writeFile(join(target, 'distribution.json'), JSON.stringify({
      schemaVersion: 1, classification: privateMode, ...(alpha ? {mode:'private-alpha',duelGameplayDigest} : duel ? {mode: 'private-pet-duel'} : {}), source, unityRevision: receipt.revision,
      runtimeRevision, runtimeSha256, unityExecutableSha256: receipt.executableSha256,
      unityDataPackageSha256: receipt.dataPackageSha256, gameplayDigest: engineDigest,
      node: process.versions.node, postgresImage: 'postgres:17.7-alpine', packages, ...launch, files,
    }, null, 2) + '\n');
    run(join(target, 'bin', 'node'), ['scripts/pack-icarus-cinder-linux-start.mjs', '--check-files'], target, 'inherit');
    await mkdir(dirname(output), { recursive: true });
    run('tar', ['--no-same-owner', '-czf', partialArchive, '-C', temp, name], root, 'inherit');
    run('tar', ['-tzf', partialArchive], root, 'ignore');
    // Link is atomic and preserves the no-overwrite contract even under concurrent packaging.
    const { link } = await import('node:fs/promises');
    await link(partialArchive, output);
    console.log('Archive ' + output + '\nSHA-256 ' + await sha(output));
  } finally {
    await rm(partialArchive, { force: true });
    await rm(temp, { recursive: true, force: true });
  }
}

try { await main(); }
catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
