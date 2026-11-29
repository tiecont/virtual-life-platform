import {spawn, spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {hashRegularFile, unityDataDigest} from './private-linux-player-files.mjs';
import {privatePetDuelBundle} from './private-pet-duel-config.mjs';

const action = process.argv[2] ?? 'tests';
if (!['prepare', 'tests', 'linux', 'linux-player-tests', 'windows-mono', 'world', 'icarus-first-playable', 'pet-duel-linux', 'pet-duel-layout'].includes(action) || process.argv.length > 3) throw Error('Unknown Unity validation action');
const project = resolve('apps/unity-client');
const directory = resolve('artifacts/unity', new Date().toISOString().replaceAll(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8));
await mkdir(directory, {recursive: true});
const report = {action, sourceRevision: spawnSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).stdout.trim(), platform: process.platform, editorVersion: '6000.3.14f1', commands: [], classification: 'MISSING_OPTIONAL_LOCAL_TOOLING'};
const file = resolve(directory, 'result.json');
async function save() {
  await writeFile(file, JSON.stringify(report, null, 2) + '\n');
}
async function checkDuelArt() {
  const root = process.env.AETHERIA_DUEL_ART;
  if (!root || resolve(root) !== root)
    throw Error('AETHERIA_DUEL_ART must be the absolute directory of the private actor intake');
  const bundle = await privatePetDuelBundle(process.cwd());
  const intake = JSON.parse(await readFile(resolve(root, 'duel-art.json'), 'utf8'));
  const {petIds} = bundle.privateDuel;
  if (!Array.isArray(intake.actors) || intake.actors.length !== petIds.length)
    throw Error('The private build must bind exactly the published Pet pair');
  for (const petId of petIds) {
    const pet = bundle.pets.find(entry => entry.id === petId);
    const actor = intake.actors.find(entry => entry.petId === petId);
    if (pet?.powerClass !== 'b' || !actor || actor.displayName !== pet.catalog.name || typeof actor.sourceFacesRight !== 'boolean')
      throw Error('The private build must use the canonical rank B identity for ' + petId);
    const expected = [pet.guard, pet.skill, pet.signature, pet.ultimate].filter(Boolean).sort();
    const moves = actor.clips.filter(clip => clip.pose === 'Skill');
    if (moves.some(move => !Array.isArray(move.impacts) || move.impacts.length === 0))
      throw Error('Each canonical move needs its own authored visual effect for ' + petId);
    const actual = moves.map(move => move.skillId).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual))
      throw Error('The private build must bind every canonical move exactly once for ' + petId);
  }
}

async function run(args, name) {
  const command = [process.env.UNITY_EDITOR, '-batchmode', '-nographics', '-projectPath', project, '-logFile', resolve(directory, name + '.log'), ...args];
  const code = await new Promise(ok => {
    const child = spawn(command[0], command.slice(1), {stdio: 'ignore'});
    child.once('error', () => ok(127));
    child.once('close', exitCode => ok(exitCode ?? 1));
  });
  report.commands.push({command, exitCode: code});
  await save();
  if (code !== 0) throw Error('Unity batch command failed. See artifact log.');
  const log = await readFile(resolve(directory, name + '.log'), 'utf8');
  if (/^Unable to parse file (?:ProjectSettings|Assets)\//m.test(log))
    throw Error('Unity project asset parsing failed. See artifact log.');
}

async function runPlayer(executable, args, timeoutMs) {
  return await new Promise(ok => {
    const child = spawn(executable, args, {stdio: 'ignore'});
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.once('error', () => { clearTimeout(timer); ok(127); });
    child.once('close', exitCode => { clearTimeout(timer); ok(exitCode ?? 1); });
  });
}

// Renders the committed hub and six arenas from a real Linux development
// player, exercises portal interactions and verifies the captured PNGs.
async function runWorldEvidence() {
  if (process.platform !== 'linux') throw Error('World render evidence requires a Linux workstation');
  await run(['-executeMethod', 'Aetheria.Editor.ProjectBuild.Linux', '-quit'], 'Linux');
  // Unity's process working directory is the project path, so ProjectBuild.Linux
  // writes the player under apps/unity-client, not the repository root.
  const player = resolve('apps/unity-client/Builds/Linux/Aetheria');
  const renders = resolve(directory, 'world-renders');
  const playerLog = resolve(directory, 'WorldPlayer.log');
  const playerArgs = ['-aetheria-world-capture', renders, '-screen-width', '1280', '-screen-height', '720',
    '-screen-fullscreen', '0', '-logFile', playerLog];
  const code = await runPlayer(player, playerArgs, 240000);
  report.commands.push({command: [player, ...playerArgs], exitCode: code});
  await save();
  if (code !== 0) throw Error('World evidence player failed. See WorldPlayer.log.');
  const facts = JSON.parse(await readFile(resolve(renders, 'facts.json'), 'utf8'));
  if (facts.status !== 'ok') throw Error('World evidence capture reported failure: ' + facts.error);
  if (!facts.graphicsDeviceType || /Null/i.test(facts.graphicsDeviceType))
    throw Error('World evidence ran without a graphics device.');
  const arenas = [
    ['cinder-terraces', 'CinderTerraces'], ['tideglass-lagoon', 'TideglassLagoon'],
    ['stormcoil-fields', 'StormcoilFields'], ['lantern-necropolis', 'LanternNecropolis'],
    ['ochre-labyrinth', 'OchreLabyrinth'], ['dawn-prism-sanctum', 'DawnPrismSanctum'],
  ];
  const expected = ['01-central-plaza-spawn.png', '02-central-plaza-fire-portal.png', '04-central-plaza-return.png',
    ...arenas.map(([id]) => id + '-arena.png')];
  const byFile = new Map((facts.captures ?? []).map(capture => [capture.file, capture]));
  for (const name of expected) {
    const capture = byFile.get(name);
    if (!capture) throw Error('Missing rendered world capture: ' + name);
    const bytes = await readFile(resolve(renders, name));
    if (bytes.length < 15000) throw Error('Rendered evidence is too small: ' + name);
    if (bytes[0] !== 0x89 || bytes.toString('ascii', 1, 4) !== 'PNG') throw Error('Rendered evidence is not a PNG: ' + name);
    if (bytes.readUInt32BE(16) !== 1280 || bytes.readUInt32BE(20) !== 720)
      throw Error('Rendered evidence has unexpected dimensions: ' + name);
    if (!capture.scene || capture.rendererCount < 50) throw Error('Rendered scene is empty: ' + name);
  }
  const scenes = new Set((facts.captures ?? []).map(capture => capture.scene));
  const transitions = facts.transitions ?? '';
  if (!scenes.has('CentralPlaza')) throw Error('World evidence did not load Central Plaza.');
  for (const [id, scene] of arenas) {
    const capture = byFile.get(id + '-arena.png');
    if (capture.scene !== scene || capture.boardTileCount !== 64)
      throw Error('Expected a visible 64-tile arena in ' + scene);
    for (const transition of ['CentralPlaza -> ' + scene, scene + ' -> CentralPlaza'])
      if (!transitions.includes(transition)) throw Error('World evidence missed transition: ' + transition);
  }
  report.worldEvidence = {
    graphicsDeviceType: facts.graphicsDeviceType,
    graphicsDeviceName: facts.graphicsDeviceName,
    unityVersion: facts.unityVersion,
    screenshots: expected,
    scenes: [...scenes],
    transitions,
  };
  await save();
}
try {
  if (!process.env.UNITY_EDITOR) {
    report.reason = 'Set UNITY_EDITOR to an installed, licensed Linux Editor executable.';
    process.exitCode = 2;
  } else {
    const prepared = spawnSync(process.execPath, ['scripts/unity-native-prepare.mjs'], {stdio: 'inherit'});
    report.commands.push({command: ['node', 'scripts/unity-native-prepare.mjs'], exitCode: prepared.status ?? 1});
    if (prepared.status !== 0) throw Error('Native binding preparation failed');
    report.classification = 'UNVERIFIED';
    await run(['-executeMethod', 'Aetheria.Editor.ProjectBuild.Prepare', '-quit'], 'prepare');
    if (action === 'tests') {
      for (const mode of ['EditMode', 'PlayMode']) {
        const results = resolve(directory, mode + '.xml');
        // The external-process fixture has its own licensed Linux player runner.
        // Ordinary Editor tests must all pass without counting an ignored fixture.
        await run(['-runTests', '-testPlatform', mode, '-testCategory', '!NativePlayerFixture', '-testResults', results], mode);
        const xml = await readFile(results, 'utf8');
        if (!/<test-run\b[^>]*result="Passed"/.test(xml) || !/\bpassed="[1-9]\d*"/.test(xml))
          throw Error('Unity test results contain no passing test run');
      }
    } else if (action === 'linux-player-tests') {
      if (process.platform !== 'linux') throw Error('Linux player tests require a Linux workstation');
      const results = resolve(directory, 'LinuxPlayer.xml');
      await run(['-runTests', '-testPlatform', 'StandaloneLinux64', '-testFilter', 'Aetheria.Blockout.Tests.BlockoutTests',
        '-buildPlayerPath', resolve(directory, 'Player'), '-testResults', results, '-playerHeartbeatTimeout', '120'], 'LinuxPlayer');
      const xml = await readFile(results, 'utf8');
      if (!/<test-run\b[^>]*result="Passed"/.test(xml) || !/\bpassed="2"/.test(xml) || !/\bskipped="0"/.test(xml))
        throw Error('Both actual Linux player blockout tests must pass without skips');
    } else if (action === 'world') {
      await runWorldEvidence();
    } else if (action === 'pet-duel-linux' || action === 'pet-duel-layout') {
      if (action === 'pet-duel-linux') await checkDuelArt();
      const target = resolve(project, 'Builds/PrivateDuel');
      const method = action === 'pet-duel-layout' ? 'ProjectBuild.PrivateDuelLinux' : 'PrivateDuelBuild.Linux';
      await run(['-executeMethod', 'Aetheria.Editor.' + method, '-quit'], action);
      const receipt = {revision: report.sourceRevision, mode: action === 'pet-duel-layout' ? 'layout-only' : 'private-pet-duel',
        executableSha256: await hashRegularFile(resolve(target, 'Aetheria')),
        dataPackageSha256: await unityDataDigest(resolve(target, 'Aetheria_Data'))};
      if (action === 'pet-duel-linux') {
        const intake = resolve(process.env.AETHERIA_DUEL_ART, 'duel-art.json');
        receipt.artManifestSha256 = await hashRegularFile(intake);
        receipt.petIds = JSON.parse(await readFile(intake, 'utf8')).actors.map(a => a.petId);
      }
      await writeFile(resolve(target, 'assembly.json'), JSON.stringify(receipt, null, 2) + '\n');
    } else if (action === 'icarus-first-playable') {
      process.env.AETHERIA_ICARUS_BUILD_REVISION = report.sourceRevision;
      await run(['-executeMethod', 'Aetheria.Editor.IcarusFirstPlayableBuild.Linux', '-quit'], action);
    } else if (action !== 'prepare') {
      const method = action === 'linux' ? 'Linux' : 'WindowsMono';
      await run(['-executeMethod', 'Aetheria.Editor.ProjectBuild.' + method, '-quit'], action);
    }
    report.classification = 'PASS';
  }
} catch (error) {
  report.classification = 'UNCLASSIFIED_FAILURE';
  report.reason = error.message;
  process.exitCode = 1;
}
await save();
console.log(JSON.stringify({report: file, classification: report.classification}));
