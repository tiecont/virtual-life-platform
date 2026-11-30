import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readlink, realpath, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';
import { privatePetDuelBundle } from './private-pet-duel-config.mjs';
import { alphaProfiles,ensureAlphaProfile,privateDirectory } from './private-alpha-profile.mjs';
import { requestAlphaLocalPlayer } from './private-alpha-local-players.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
process.umask(0o077);
const candidate = 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json';
const manifest = JSON.parse(await readFile(join(root, 'distribution.json'), 'utf8'));
const binary = join(root, 'bin', 'aetheria-game-runtime');
const wrapper = join(root, 'scripts', 'with-test-db.mjs');
const launcher = join(root, 'scripts', 'play-linux-functional.mjs');
const args = process.argv.slice(2);

const inside = args[0] === '--inside';
const locked = args[0] === '--alpha-locked';
const mode = inside || locked ? args[1] : args[0] ?? '--play';
const alpha = manifest.mode === 'private-alpha';
const duel = manifest.mode === 'private-pet-duel';
const sessions = new Map(alpha ? [['--play', '--private-alpha-campaign'],
  ['--play-1080p','--private-alpha-campaign'],['--duel','--private-alpha-duel']] : duel ? [['--play', '--pet-b-duel'], ['--play-1080p', '--pet-b-duel']] : [
  ['--play', '--icarus-cinder-campaign'],
  ['--capture', '--icarus-cinder-capture'],
  ['--capture-fixture', '--icarus-cinder-capture-fixture'],
  ['--ultimate', '--icarus-ultimate-capture'],
]);
const film = mode === '--cinematic' || mode === '--cinematic-once';
const allowed = [...sessions.keys(), '--check', '--check-files',
  ...(alpha ? ['--local-player'] : []), ...(duel || alpha ? [] : ['--cinematic', '--cinematic-once'])];
const within = path => path.startsWith(root + sep);
assert.ok(process.platform === 'linux' && process.arch === 'x64', 'Gói này dành cho Linux x86-64.');
assert.ok(allowed.includes(mode) && args.length <= (inside && alpha ? 4 : inside || locked ? 2 : 1)
  && (!locked || alpha), alpha ? 'Use ./start-alpha.sh [--check|--play-1080p|--duel|--local-player]' :
  'Dùng ./start-icarus.sh [--check|--capture|--capture-fixture|--ultimate|--cinematic]');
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
  if(alpha){
    for(const path of ['Aetheria Alpha.desktop','Aetheria Add Local Player.desktop','start-alpha.sh',
      'scripts/private-alpha-local-players.mjs'])
      assert.match(listed.get(path)??'',/^[a-f0-9]{64}$/,'Missing private Alpha entry: '+path);
    for(const path of ['Aetheria Alpha.desktop','Aetheria Add Local Player.desktop','start-alpha.sh'])
      assert.ok((await lstat(join(root,path))).mode&0o100,'Alpha entry is not executable: '+path);
  }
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
    const checkDigest = (file,digest) => {
      const verdict=JSON.parse(run(binary,['--check-gameplay-config',file],'Rust could not validate the packaged rules.'));
      assert.equal(verdict.digest,digest,'Packaged gameplay digest differs.');
    };
    if (duel || alpha) {
      const path=join(temp,'duel.json');
      await writeFile(path,JSON.stringify(await privatePetDuelBundle(root)));
      checkDigest(path,alpha ? manifest.duelGameplayDigest : manifest.gameplayDigest);
    }
    if (!duel) checkDigest(join(root,candidate),manifest.gameplayDigest);
  } finally { await rm(temp, {recursive: true, force: true}); }
  const require = createRequire(import.meta.url);
  if(alpha)require.resolve('../apps/platform-api/dist/worker.js');
  for (const name of ['pg', '../apps/platform-api/dist/app.js',
    '../apps/platform-api/dist/shared/config/environment.js', '../apps/platform-api/dist/shared/database/migrations.js',
    '../apps/platform-api/dist/features/gameplay/modules/config/application/seed-gameplay-config.js',
    '../apps/platform-api/dist/features/gameplay/modules/config/infrastructure/engine-validator.js'])
    require(name);
}

function verifyHost() {
  run('docker', ['compose', 'version'], 'Cần Docker Engine và Docker Compose trên máy này.');
  if(alpha)run('docker',['info','--format','{{.ServerVersion}}'],
    'Start Docker Engine and verify that your user can access it, then reopen Aetheria Alpha.');
  run('docker', ['image', 'inspect', manifest.postgresImage],
    'Docker chưa có image ' + manifest.postgresImage + '. Gói này chạy với image đã lưu sẵn.');
  run('openssl', ['version'], 'Cần OpenSSL để tạo khóa TLS tạm cho mỗi lượt chơi.');
  run('ip', ['-Version'], 'Cần iproute2 để dò subnet cục bộ khi Docker cần subnet riêng.');
  if(alpha)run('flock',['--version'],'The private alpha requires the Linux flock utility.');
}

function launchEnvironment() {
  const env = { ...process.env };
  for (const key of ['TEST_DATABASE_URL', 'DATABASE_URL', 'NODE_OPTIONS', 'NODE_PATH']) delete env[key];
  return env;
}

function withDisposableDatabase() {
  const env=launchEnvironment();
  const child = spawn(process.execPath, [wrapper, process.execPath, fileURLToPath(import.meta.url), '--inside', mode],
    { cwd: root, env, stdio: 'inherit' });
  return waitForPlayer(child);
}

const alphaRoot=() => join(
  isAbsolute(process.env.XDG_DATA_HOME??'') ? process.env.XDG_DATA_HOME : join(homedir(),'.local','share'),
  'Aetheria','PrivateAlpha',
);

async function lockAlpha() {
  const directory=alphaRoot();
  await privateDirectory(directory);
  const child=spawn('flock',['--nonblock','--conflict-exit-code','75','--no-fork',join(directory,'session.lock'),process.execPath,
    fileURLToPath(import.meta.url),'--alpha-locked',mode],{cwd:root,env:launchEnvironment(),stdio:'inherit'});
  const code=await waitForPlayer(child);
  if(code===75)throw Error('Close the current Aetheria Alpha window before launching again.');
  return code;
}

async function playAlpha() {
  const directory=alphaRoot();
  await privateDirectory(directory);
  let profile=mode==='--duel' ? 'duel' : 'campaign';
  let stopping=false;
  const stop=()=>{stopping=true;};
  process.on('SIGINT',stop);
  process.on('SIGTERM',stop);
  try{
    while(!stopping){
      const state=await ensureAlphaProfile(join(directory,profile));
      const requests=await mkdtemp(join(state.directory,'route-'));
      const request=join(requests,'next');
      try{
        const child=spawn(process.execPath,[wrapper,'--private-alpha-profile',state.directory,
          process.execPath,fileURLToPath(import.meta.url),'--inside',mode,profile,request],
        {cwd:root,env:launchEnvironment(),stdio:'inherit'});
        const code=await waitForPlayer(child);
        if(stopping)return code;
        if(code!==0){
          if(profile!=='duel'||mode==='--duel')return code;
          console.error('Pet Duel could not start. Returning to the saved Central Plaza profile.');
          profile='campaign';
          continue;
        }
        const stat=await lstat(request).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
        if(!stat)return 0;
        assert.ok(stat.isFile()&&stat.uid===process.getuid()&&stat.size<=16,'Invalid private alpha mode request');
        const next=(await readFile(request,'utf8')).trim();
        assert.ok(alphaProfiles.includes(next)&&profile!==next,'Invalid private alpha mode request');
        profile=next;
      }finally{await rm(requests,{recursive:true,force:true});}
    }
    return 0;
  }finally{
    process.off('SIGINT',stop);
    process.off('SIGTERM',stop);
  }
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
    let session=sessions.get(mode);
    if(alpha){
      const [, ,profile,request]=args;
      assert.ok(alphaProfiles.includes(profile)&&isAbsolute(request),'Private alpha mode requires a generated profile request');
      assert.ok(process.env.AETHERIA_PRIVATE_ALPHA_PROFILE?.endsWith(sep+profile));
      process.env.AETHERIA_ALPHA_PLAYER_OUTPUT=join(root,'player');
      process.env.AETHERIA_ALPHA_RUNTIME=binary;
      process.env.AETHERIA_ALPHA_ROUTE_REQUEST=request;
      session='--private-alpha-'+profile;
    }else{
      process.env[duel ? 'AETHERIA_DUEL_PLAYER_OUTPUT' : 'AETHERIA_ICARUS_PLAYER_OUTPUT'] = join(root, 'player');
      process.env[duel ? 'AETHERIA_DUEL_RUNTIME' : 'AETHERIA_ICARUS_RUNTIME'] = binary;
    }
    if (duel || alpha) process.env.AETHERIA_DUEL_RESOLUTION = mode === '--play-1080p' ? '1080p' : '720p';
    process.argv = [process.execPath, launcher, session];
    await import('./play-linux-functional.mjs');
  } else if(locked) {
    assert.ok(sessions.has(mode));
    await verifyPackage();
    verifyHost();
    process.exitCode=await playAlpha();
  } else if(alpha&&sessions.has(mode)) {
    process.exitCode=await lockAlpha();
  } else if(alpha&&mode==='--local-player') {
    const seat=await requestAlphaLocalPlayer(join(alphaRoot(),'campaign'));
    console.log('Opened the private Alpha profile for local player '+seat+'.');
  } else {
    await verifyPackage();
    if (film) {
      process.exitCode = await playCinderFilm();
    } else {
      if (mode !== '--check-files') verifyHost();
      if (mode === '--check' || mode === '--check-files')
        console.log((alpha ? 'Playable Alpha' : duel ? 'Pet Duel' : 'Icarus') + ' private Linux verified · Unity ' + manifest.unityRevision + ' · Rust ' + manifest.runtimeRevision);
      else process.exitCode = await withDisposableDatabase();
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
