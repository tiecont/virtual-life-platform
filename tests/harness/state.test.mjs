import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'

const digest = 'a'.repeat(64)

function fixture(t, registry) {
  const cwd = mkdtempSync(join(tmpdir(), 'aetheria-harness-state-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const scripts = join(cwd, 'scripts', 'engineering-harness')
  mkdirSync(scripts, { recursive: true })
  const files = ['state.mjs', 'state-contract.mjs', 'state-store.mjs', 'state-portable.mjs',
    'state-execution.mjs', 'execution-contract.mjs', 'icarus-evidence.mjs']
  for (const file of files) {
    copyFileSync(new URL(`../../scripts/engineering-harness/${file}`, import.meta.url), join(scripts, file))
  }
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  git('init', '-q')
  writeFileSync(join(cwd, '.gitignore'), 'artifacts/\n')
  if (registry) {
    mkdirSync(join(cwd, 'config'))
    writeFileSync(join(cwd, 'config', 'engineering-execution.json'), JSON.stringify(registry))
  }
  git('add', '.')
  git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--allow-empty', '--no-gpg-sign', '-m', 'fixture')
  const script = join(scripts, 'state.mjs')
  function run(...args) {
    return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' })
  }
  function call(...args) {
    const result = run(...args)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  function clone() {
    const target = mkdtempSync(join(tmpdir(), 'aetheria-harness-portable-'))
    t.after(() => rmSync(target, { recursive: true, force: true }))
    git('clone', '--quiet', '--local', cwd, target)
    return (...args) => spawnSync(process.execPath, [join(target, 'scripts', 'engineering-harness', 'state.mjs'), ...args], { cwd: target, encoding: 'utf8' })
  }
  return {
    cwd, script, run, call, git, clone,
    revision: git('rev-parse', 'HEAD'),
    database: join(cwd, 'artifacts', 'harness-state', 'checkpoints.sqlite'),
  }
}

function task(id = 'inspect', fields = {}) {
  return { id, owner: 'lead', acceptance: ['Confirm source revision'], dependsOn: [], writePaths: [], ...fields }
}

function plan(tasks = [task()]) {
  return { objective: 'Inspect the checkout', tasks }
}

function rejects(result, code = 'INVALID_STATE', messagePattern) {
  assert.notEqual(result.status, 0)
  assert.equal(result.stdout, '')
  const error = JSON.parse(result.stderr)
  assert.equal(error.error, code)
  if (messagePattern) assert.match(error.message, messagePattern)
}

test('fresh processes recover checkpoints and release completed dependencies', (t) => {
  const { revision, call, run } = fixture(t)
  const initial = call('init', 'run', JSON.stringify(plan([task(), task('review', { dependsOn: ['inspect'] })])))
  assert.deepEqual(initial.ready, ['inspect'])
  assert.equal(initial.version, 1)
  assert.equal(initial.baseRevision, revision)
  assert.match(initial.stateSha256, /^[0-9a-f]{64}$/)
  rejects(run('update', 'run', '1', 'review', '{"status":"IN_PROGRESS"}'), 'INVALID_STATE', /dependencies/)
  const checkpoint = call('update', 'run', '1', 'inspect', JSON.stringify({
    status: 'IN_PROGRESS',
    decisions: ['Use the existing Git checkout'],
    evidence: [{ path: 'artifacts/repo.json', sha256: digest }],
    remainingActions: ['Request review'],
  }))
  const recovered = call('recover', 'run', 'inspect')
  assert.deepEqual(recovered, checkpoint)
  assert.equal(recovered.objective, 'Inspect the checkout')
  assert.equal(recovered.task.owner, 'lead')
  assert.deepEqual(recovered.task.acceptance, ['Confirm source revision'])
  assert.deepEqual(recovered.task.decisions, ['Use the existing Git checkout'])
  assert.deepEqual(recovered.task.remainingActions, ['Request review'])
  assert.equal(call('show', 'run', '1').state.tasks[0].status, 'PENDING')
  assert.notEqual(recovered.stateSha256, initial.stateSha256)

  const handoff = {
    summary: 'Confirmed current checkout revision',
    revision,
    files: [],
    checks: [{ name: 'revision', status: 'PASS', command: 'git rev-parse HEAD' }],
  }
  rejects(run('update', 'run', '2', 'inspect', '{"status":"REVIEW"}'), 'INVALID_STATE', /handoff/)
  call('update', 'run', '2', 'inspect', JSON.stringify({ status: 'REVIEW', handoff }))
  rejects(run('update', 'run', '3', 'inspect', '{"status":"DONE"}'), 'INVALID_STATE', /remaining/)
  const complete = call('update', 'run', '3', 'inspect', '{"status":"DONE","remainingActions":[]}')
  assert.deepEqual(complete.complete, ['inspect'])
  assert.deepEqual(complete.ready, ['review'])
  assert.deepEqual(complete.task.handoff, handoff)
})

test('validates untrusted input, bounds stdin and excludes credential-shaped text', (t) => {
  const { cwd, script, run } = fixture(t)
  rejects(run('init', 'bad', JSON.stringify(plan([task('one'), task('one')]))), 'INVALID_STATE', /duplicate/)
  rejects(run('init', 'bad', JSON.stringify(plan([task('one', { dependsOn: ['missing'] })]))), 'INVALID_STATE', /unknown/)
  rejects(run('init', 'bad', JSON.stringify(plan([task('one', { dependsOn: ['two'] }), task('two', { dependsOn: ['one'] })]))), 'INVALID_STATE', /cycle/)
  rejects(run('init', 'bad', JSON.stringify(plan([task('one', { writePaths: ['src/../outside'] })]))), 'INVALID_STATE', /normalized/)
  rejects(run('init', 'bad', JSON.stringify({ ...plan(), unexpected: true })), 'INVALID_STATE', /unknown/)
  const credential = 'TEST-EXAMPLE-STRING'
  const result = run('init', 'bad', JSON.stringify({ ...plan(), objective: `password=${credential}` }))
  rejects(result, 'INVALID_STATE', /credentials/)
  assert.doesNotMatch(result.stderr, new RegExp(credential))
  const oversized = spawnSync(process.execPath, [script, 'init', 'big', '-'], { cwd, input: 'x'.repeat(64 * 1024 + 1), encoding: 'utf8' })
  rejects(oversized, 'INVALID_STATE', /64 KiB/)
  const stdin = spawnSync(process.execPath, [script, 'init', 'stdin', '-'], { cwd, input: JSON.stringify(plan()), encoding: 'utf8' })
  assert.equal(stdin.status, 0, stdin.stderr)
})

test('requires distinct workspaces and disjoint write scopes across active tasks and runs', (t) => {
  const { revision, call, run } = fixture(t)
  const first = task('first', { writePaths: ['scripts'], workspace: 'worktree-one' })
  const overlapping = task('overlap', { writePaths: ['Scripts/sample.mjs'], workspace: 'worktree-two' })
  const sameWorkspace = task('other', { writePaths: ['tests'], workspace: 'worktree-one' })
  call('init', 'scope', JSON.stringify(plan([first, overlapping, sameWorkspace])))
  call('init', 'separate', JSON.stringify(plan([overlapping])))
  call('update', 'scope', '1', 'first', '{"status":"IN_PROGRESS"}')
  rejects(run('update', 'scope', '2', 'overlap', '{"status":"IN_PROGRESS"}'), 'INVALID_STATE', /overlapping/)
  rejects(run('update', 'scope', '2', 'other', '{"status":"IN_PROGRESS"}'), 'INVALID_STATE', /distinct workspaces/)
  rejects(run('update', 'separate', '1', 'overlap', '{"status":"IN_PROGRESS"}'), 'INVALID_STATE', /overlapping/)
  rejects(run('update', 'scope', '2', 'first', '{"owner":"new-owner"}'), 'INVALID_STATE', /reassigning/)
  rejects(run('update', 'scope', '2', 'first', '{"evidence":[{"path":"README.md","sha256":"invalid"}]}'), 'INVALID_STATE', /under artifacts/)
  const outOfScope = {
    status: 'REVIEW',
    handoff: {
      summary: 'Report changes',
      revision,
      files: ['README.md'],
      checks: [{ name: 'check', status: 'PASS' }],
    },
  }
  rejects(run('update', 'scope', '2', 'first', JSON.stringify(outOfScope)), 'INVALID_STATE', /write scope/)
  rejects(run('update', 'scope', '2', 'first', '{"status":"BLOCKED"}'), 'INVALID_STATE', /blockers/)
  call('update', 'scope', '2', 'first', '{"status":"BLOCKED","blockers":["Waiting for review"]}')
  call('update', 'separate', '1', 'overlap', '{"status":"IN_PROGRESS"}')
  rejects(run('update', 'scope', '3', 'first', '{"status":"IN_PROGRESS"}'), 'INVALID_STATE', /overlapping/)
})

test('only one concurrent writer can advance an expected version', async (t) => {
  const { call, cwd, script } = fixture(t)
  call('init', 'lock', JSON.stringify(plan()))
  function update(action) {
    const patch = JSON.stringify({ status: 'IN_PROGRESS', remainingActions: [action] })
    return new Promise((resolve) => {
      execFile(process.execPath, [script, 'update', 'lock', '1', 'inspect', patch], { cwd }, (error, stdout, stderr) => {
        resolve({ status: error?.code ?? 0, stdout, stderr })
      })
    })
  }
  const results = await Promise.all([update('one'), update('two')])
  assert.deepEqual(results.map(({ status }) => status).sort(), [0, 3])
  rejects(results.find(({ status }) => status === 3), 'CONFLICT', /recover/)
  assert.deepEqual(call('recover', 'lock', 'inspect'), JSON.parse(results.find(({ status }) => !status).stdout))
})

test('protects the database from symlink redirection and detects changed state', { skip: process.platform === 'win32' }, (t) => {
  const { cwd, database, call, run } = fixture(t)
  const other = join(cwd, 'other')
  mkdirSync(other)
  symlinkSync(other, join(cwd, 'artifacts'))
  rejects(run('init', 'storage', JSON.stringify(plan())), 'UNSAFE_STORAGE')
  rmSync(join(cwd, 'artifacts'))
  call('init', 'storage', JSON.stringify(plan()))
  assert.equal(lstatSync(database).mode & 0o777, 0o600)
  assert.equal(lstatSync(join(database, '..')).mode & 0o777, 0o700)
  const db = new DatabaseSync(database)
  const forged = JSON.stringify({ schemaVersion: 1, objective: 'Malformed checkpoint' })
  const stmt = db.prepare('UPDATE checkpoints SET state = ?, sha256 = ?')
  stmt.run(forged, digest)
  rejects(run('recover', 'storage'), 'CORRUPT_STATE', /integrity/)
  stmt.run(forged, createHash('sha256').update(forged).digest('hex'))
  db.close()
  rejects(run('recover', 'storage'), 'CORRUPT_STATE', /schema/)
})

test('discovers an unfinished checkpoint by run ID and recovers it in a fresh process', (t) => {
  const { call, revision } = fixture(t)
  assert.deepEqual(call('list'), { runs: [] })
  call('init', 'coop', JSON.stringify(plan([task('VL-200')])))
  const result = call('list')
  assert.deepEqual(result.runs, [{
    id: 'coop', version: 1, baseRevision: revision, active: [], ready: ['VL-200'], blocked: [],
  }])
  assert.deepEqual(call('recover', result.runs[0].id).ready, ['VL-200'])
})

test('moves a legacy checkpoint to a fresh clone with source and evidence diagnostics', (t) => {
  const { cwd, call, clone, git } = fixture(t)
  const workspace = join(cwd, 'artifacts', 'worker')
  call('init', 'legacy', JSON.stringify(plan([task('inspect', { writePaths: ['scripts'], workspace })])))
  const evidence = { path: 'artifacts/note.txt', sha256: createHash('sha256').update('evidence').digest('hex') }
  writeFileSync(join(cwd, evidence.path), 'evidence')
  call('update', 'legacy', '1', 'inspect', JSON.stringify({ status: 'IN_PROGRESS', evidence: [evidence] }))
  const exported = call('export', 'legacy')
  assert.equal(exported.state.tasks[0].workspace, 'artifacts/worker')
  assert.equal(JSON.stringify(exported).includes(cwd), false)
  assert.equal(call('verify', JSON.stringify(exported), 'inspect').evidence[0].status, 'MATCH')
  assert.equal(call('export', 'legacy', '1').state.version, 1)

  const destination = clone()
  const result = destination('import', JSON.stringify(exported))
  assert.equal(result.status, 0, result.stderr)
  const imported = JSON.parse(result.stdout)
  assert.equal(imported.version, 2)
  assert.equal(imported.target.relation, 'EXACT')
  assert.deepEqual(imported.evidence, [{ ...evidence, status: 'MISSING' }])
  rejects(destination('import', JSON.stringify(exported)), 'CONFLICT')
  const advanced = destination('update', 'legacy', '2', 'inspect', '{"status":"BLOCKED","blockers":["Restore evidence"]}')
  assert.equal(advanced.status, 0, advanced.stderr)
  assert.equal(JSON.parse(advanced.stdout).version, 3)
  rejects(destination('verify', JSON.stringify({ ...exported, source: { ...exported.source, dirty: true } })), 'CORRUPT_STATE')
  writeFileSync(join(cwd, evidence.path), 'modified')
  assert.equal(call('verify', JSON.stringify(exported)).evidence[0].status, 'CHANGED')
  git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--allow-empty', '--no-gpg-sign', '-m', 'advance')
  assert.equal(call('verify', JSON.stringify(exported)).target.relation, 'DESCENDANT')
})

const registry = {
  version: 2,
  scopedRules: [],
  stages: { scope: 'Scope the work', validate: 'Run checks', review: 'Get decision', handoff: 'Deliver' },
  routes: { delivery: { paths: [], skills: [], stages: ['scope', 'validate', 'review', 'handoff'], gates: ['migration', 'owner'] } },
  gates: {
    migration: { kind: 'workflow', stage: 'validate', workflow: 'migration-compat', input: { mode: 'runtime' } },
    owner: { kind: 'owner', stage: 'review' },
  },
}

test('requires pinned route stages, configured workflow input and an explicit owner receipt', (t) => {
  const { cwd, revision, call, run, clone } = fixture(t, registry)
  const base = plan([task('inspect', { execution: { route: 'delivery' } })])
  rejects(run('start', 'missing-route', JSON.stringify(plan())), 'INVALID_STATE', /required/)
  rejects(run('start', 'forged', JSON.stringify(plan([task('inspect', { execution: { route: 'delivery', gate: [] } })]))), 'INVALID_STATE', /unknown/)
  const initial = call('start', 'candidate', JSON.stringify(base))
  assert.equal(initial.schemaVersion, 2)
  const update = (version, patch, invoke = call) => invoke('update', 'candidate', String(version), 'inspect', JSON.stringify(patch))
  rejects(update(1, { status: 'IN_PROGRESS', execution: { stage: 'review' } }, run), 'INVALID_STATE', /one step/)
  update(1, { status: 'IN_PROGRESS', execution: { stage: 'validate' } })
  rejects(update(2, { execution: { stage: 'review' } }, run), 'INVALID_STATE', /required gate migration/)
  rejects(update(2, { execution: { policy: {} } }, run), 'INVALID_STATE', /unknown/)

  const runId = '00000000-0000-0000-0000-000000000000'
  const result = (id, path, content, extra) => {
    const encoded = JSON.stringify(content)
    mkdirSync(join(cwd, path, '..'), { recursive: true })
    writeFileSync(join(cwd, path), encoded)
    return { id, status: 'PASS', revision, evidence: { path, sha256: createHash('sha256').update(encoded).digest('hex') }, ...extra }
  }
  const workflow = (mode, worktreeDirty = false, status = 'PASS') => result('migration',
    `artifacts/engineering-harness/runs/${runId}/report.json`, {
      schemaVersion: 1, runId, workflow: 'migration-compat', status, revision, worktreeDirty, steps: [{ id: 'migration', status }],
      reproduce: { argv: ['node', 'scripts/engineering-harness/workflow.mjs', 'run', 'migration-compat', JSON.stringify({ mode })] },
    })
  rejects(update(2, { execution: { stage: 'review', results: [workflow('static')] } }, run), 'INVALID_STATE', /mandatory gate inputs/)
  rejects(update(2, { execution: { stage: 'review', results: [workflow('runtime', true)] } }, run), 'INVALID_STATE', /clean committed source/)
  rejects(update(2, { execution: { stage: 'review', results: [workflow('runtime', false, 'FAIL')] } }, run), 'INVALID_STATE', /successful harness report/)
  const migration = workflow('runtime')
  update(2, { execution: { stage: 'review', results: [migration] } })
  const handoff = { summary: 'Migration and owner gate', revision, files: [], checks: [{ name: 'migration', status: 'PASS' }] }
  rejects(update(3, { status: 'REVIEW', handoff, execution: { stage: 'handoff' } }, run), 'INVALID_STATE', /required gate owner/)

  const destination = clone()
  const active = destination('import', JSON.stringify(call('export', 'candidate')))
  assert.equal(active.status, 0, active.stderr)
  assert.equal(JSON.parse(active.stdout).evidence[0].status, 'MISSING')
  const missing = destination('update', 'candidate', '3', 'inspect', '{"execution":{"resources":{"attempts":1}}}')
  rejects(missing, 'INVALID_STATE', /evidence is missing/)

  const owner = result('owner', 'artifacts/approval.json',
    { schemaVersion: 1, gate: 'owner', revision, status: 'PASS', decision: 'APPROVED', reference: 'Owner decision fixture' })
  rejects(update(3, { execution: { stage: 'handoff', results: [migration, owner] } }, run), 'INVALID_STATE', /explicit owner approval/)
  update(3, { status: 'REVIEW', handoff, execution: { stage: 'handoff', results: [migration, { ...owner, approval: 'APPROVED' }], resources: { attempts: 1 } } })
  rejects(clone()('import', JSON.stringify(call('export', 'candidate'))), 'INVALID_STATE', /evidence is missing/)
  const ceased = update(4, { status: 'IN_PROGRESS', execution: { stage: 'review' } })
  assert.deepEqual(ceased.task.execution.results, [migration])
})

const nativeRouteId = 'icarus-first-playable'
const nativeGate = 'icarus-native-source'
const runtimeGate = 'icarus-runtime-selection'
const renderedGate = 'icarus-rendered-review'
const nativeOwnerGate = 'icarus-owner-review'
const nativeGateDefinitions = {
  [nativeGate]: { kind: 'technical', stage: 'validate', evidenceContract: nativeGate },
  [runtimeGate]: { kind: 'technical', stage: 'validate', evidenceContract: runtimeGate },
  [renderedGate]: { kind: 'review', stage: 'review', evidenceContract: renderedGate },
  [nativeOwnerGate]: { kind: 'owner', stage: 'review', evidenceContract: nativeOwnerGate },
}
const nativeRegistry = {
  ...registry,
  routes: { ...registry.routes, [nativeRouteId]: {
    ...registry.routes.delivery, gates: Object.keys(nativeGateDefinitions),
  } },
  gates: { ...registry.gates, ...nativeGateDefinitions },
  supersededCheckpoints: { legacy: { route: nativeRouteId, tasks: ['wing'] } },
}
const hash = content => createHash('sha256').update(content).digest('hex')
function commit(git, subject) {
  git('add', '.')
  git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test',
    'commit', '--allow-empty', '--no-gpg-sign', '-m', subject)
  return git('rev-parse', 'HEAD')
}

test('current Icarus owner policy retires obsolete tasks without erasing previous checkpoints', (t) => {
  const { cwd, call, run, git } = fixture(t, registry)
  call('init', 'legacy', JSON.stringify(plan([task('wing'), task('unrelated')])))
  call('update', 'legacy', '1', 'wing', '{"status":"IN_PROGRESS","remainingActions":["Resume historical LOD"]}')
  const portable = call('export', 'legacy')
  writeFileSync(join(cwd, 'config', 'engineering-execution.json'), JSON.stringify(nativeRegistry))
  commit(git, 'owner policy')
  const recovered = call('recover', 'legacy', 'wing')
  assert.deepEqual(recovered.superseded, [{ id: 'wing', route: nativeRouteId }])
  assert.deepEqual(recovered.active, [])
  assert.deepEqual(recovered.ready, ['unrelated'])
  assert.deepEqual(recovered.task.remainingActions, ['Resume historical LOD'])
  assert.deepEqual(call('verify', JSON.stringify(portable)).superseded, recovered.superseded)
  assert.deepEqual(call('list').runs[0].superseded, recovered.superseded)
  rejects(run('update', 'legacy', '2', 'wing', '{"remainingActions":["Change budget"]}'), 'INVALID_STATE', /current owner policy supersedes/)
  const blocked = call('update', 'legacy', '2', 'wing', '{"status":"BLOCKED","blockers":["Owner preservation decision"]}')
  assert.equal(blocked.task.status, 'BLOCKED')
})

test('Icarus first playable binds native inputs, packaged runtime, independent rendered review and owner decision', (t) => {
  const { cwd, revision: ownerDecisionRevision, call, run, git } = fixture(t, nativeRegistry)
  function artifact(path, content) {
    const encoded = typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content)
    mkdirSync(join(cwd, path, '..'), { recursive: true })
    writeFileSync(join(cwd, path), encoded)
    return { path, sha256: hash(encoded) }
  }
  const approvalReceipt = artifact('config/source-provenance.txt', 'native original proof\n')
  const approvalReceiptRevision = commit(git, 'source provenance')
  const approvedMasters = ['body', 'wings', 'bow'].map(id => {
    const source = artifact(`artifacts/masters/${id}.bin`, `native ${id}\n`)
    const unityInput = id === 'body' ? artifact('apps/unity-client/Assets/Icarus.vrm', 'native body\n') : source
    return { id, master: source, unityInput }
  })
  const experimental = artifact('artifacts/trials/wing-lod.bin', 'optimized wing')
  const equivalenceReceipt = artifact('artifacts/trials/equivalence.json', {
    schemaVersion: 1, sourceSha256: approvedMasters[1].master.sha256, outputSha256: experimental.sha256,
    verified: { topology: true, uvs: true, normals: true, materialAssignments: true, textureContent: true, restPose: true },
  })
  const nativeVisuals = {
    body: { triangles: 101991, baseColorDimensions: [[4096, 4096], [4096, 4096]] },
    wings: { triangles: 17782, baseColorDimensions: [[4096, 4096]] },
    bow: { triangles: 4989, baseColorDimensions: [[4096, 4096], [512, 512]] },
  }
  const pin = ({ id, master }) => ({
    id, sha256: master.sha256, approvalReceiptSha256: approvalReceipt.sha256, nativeVisuals: nativeVisuals[id],
    approvalReceiptPath: approvalReceipt.path, approvalReceiptRevision,
    ...(id === 'wings' ? { losslessAdaptations: [
      { method: 'wing-feather-decimation', sha256: experimental.sha256, equivalenceReceiptSha256: equivalenceReceipt.sha256 },
    ] } : {}),
  })
  artifact('config/icarus-first-playable-sources.json', {
    schemaVersion: 1, ownerDecisionRevision, assets: approvedMasters.map(pin),
  })
  artifact('config/icarus-first-playable-rejections.json', {
    schemaVersion: 1, ownerDecisionRevision, methods: [{ id: 'wing-feather-decimation' }],
  })
  const revision = commit(git, 'first-playable candidate')
  const current = call('start', 'playable', JSON.stringify(plan([task('native', { execution: { route: nativeRouteId } })])))
  assert.equal(current.schemaVersion, 2)
  const update = (version, patch, invoke = call) => invoke('update', 'playable', String(version), 'native', JSON.stringify(patch))
  update(1, { status: 'IN_PROGRESS', execution: { stage: 'validate' } })

  const checks = [{ name: 'Unity import', status: 'PASS' }]
  const receipt = (id, content, extra) => ({ id, status: 'PASS', revision, evidence: artifact(`artifacts/${id}.json`,
    { schemaVersion: 1, gate: id, revision, status: 'PASS', ...content }), ...extra })
  const nativeProof = (assets = approvedMasters) => receipt(nativeGate, { checks, ownerDecisionRevision, assets })
  const packagedData = { globalgamemanagers: 'built manager', level0: 'packaged scene', 'sharedassets0.assets': 'packed assets' }
  function writePackagedData(data) {
    for (const [path, bytes] of Object.entries(data)) artifact(`artifacts/playable_Data/${path}`, bytes)
  }
  writePackagedData(packagedData)
  const dataPackageSha256 = hash(Object.keys(packagedData).sort()
    .map(path => `${path}\t${hash(packagedData[path])}\n`).join(''))
  const runtime = (native, selectedAssets, mode = 'packaged-player') => {
    const executable = artifact('artifacts/playable.x86_64', Buffer.from('7f454c46', 'hex'))
    const observation = artifact('artifacts/player-runtime.json', {
      schemaVersion: 1, revision, mode, executableSha256: executable.sha256, dataPackageSha256, selectedAssets,
    })
    return receipt(runtimeGate, { checks, executable, observation, nativeReceiptSha256: native.evidence.sha256 })
  }
  const observe = assets => assets.map(({ id, master, unityInput }) => ({
    id, sha256: unityInput.sha256, nativeSha256: master.sha256, triangles: nativeVisuals[id].triangles,
    baseColorMaps: nativeVisuals[id].baseColorDimensions.map(([width, height]) => ({ width, height })).reverse(),
  }))
  const wrong = approvedMasters.map(asset => asset.id === 'wings' ? { ...asset, unityInput: experimental } : asset)
  rejects(update(2, { execution: { results: [receipt(nativeGate, { checks })] } }, run), 'INVALID_STATE', /typed evidence/)
  rejects(update(2, { execution: { results: [nativeProof(wrong)] } }, run), 'INVALID_STATE', /Unity input must match/)
  const rejected = wrong.map(asset => asset.id === 'wings' ? { ...asset,
    adaptation: { method: 'wing-feather-decimation', equivalenceReceipt } } : asset)
  rejects(update(2, { execution: { results: [nativeProof(rejected)] } }, run), 'INVALID_STATE', /rejected method/)

  const native = nativeProof()
  const attemptRuntime = (selected, mode) => ({
    execution: { stage: 'review', results: [native, runtime(native, selected, mode)] },
  })
  rejects(update(2, attemptRuntime(observe(wrong)), run), 'INVALID_STATE', /runtime assets differ/)
  rejects(update(2, attemptRuntime(observe(approvedMasters), 'unity-import'), run), 'INVALID_STATE', /packaged player observation/)
  const relabelledMesh = observe(approvedMasters).map(asset => asset.id === 'wings' ? { ...asset, triangles: 999 } : asset)
  rejects(update(2, attemptRuntime(relabelledMesh), run), 'INVALID_STATE', /runtime wings topology/)
  const relabelledTextures = observe(approvedMasters).map(asset => asset.id === 'body' ? { ...asset,
    baseColorMaps: [{ width: 2048, height: 2048 }, { width: 2048, height: 2048 }] } : asset)
  rejects(update(2, attemptRuntime(relabelledTextures), run), 'INVALID_STATE', /runtime body topology/)
  writePackagedData({ ...packagedData, 'sharedassets0.assets': 'another package with the same executable' })
  rejects(update(2, attemptRuntime(observe(approvedMasters)), run), 'INVALID_STATE', /built Unity data package/)
  writePackagedData(packagedData)
  const goodRuntime = runtime(native, observe(approvedMasters))
  update(2, { execution: { stage: 'review', results: [goodRuntime, native] } })

  const matchedSettings = { camera: true, lighting: true, pose: true, resolution: [1920, 1080] }
  const captures = ['source-vs-import', 'source-vs-assembly', 'front', 'rear', 'side', 'three-quarter',
    'face-hair', 'hands-bow', 'thighs-garment', 'wing-spread', 'wing-intermediate', 'wing-fold',
    'continuous-motion', 'gameplay', 'return-to-rest'].map(kind => ({
    kind, evidence: artifact(`artifacts/captures/${kind}`, Buffer.concat([
      Buffer.from(kind === 'continuous-motion' || kind === 'gameplay' ? '0000000866747970' : '89504e470d0a1a0a', 'hex'),
      Buffer.from(kind),
    ])),
  }))
  const visual = (mode, defects = [], scenes = captures) => receipt(renderedGate, {
    mode, defects, captures: scenes, matchedSettings, reviewer: 'Independent QA', summary: 'Reviewed rendered output',
    runtimeReceiptSha256: goodRuntime.evidence.sha256,
  })
  const attemptVisual = review => ({ execution: { results: [native, goodRuntime, review] } })
  rejects(update(3, attemptVisual(visual('SELF_REVIEW')), run), 'INVALID_STATE', /independent inspection/)
  rejects(update(3, attemptVisual(visual('INDEPENDENT', ['Anatomy distorted despite lower intersection counts'])), run),
    'INVALID_STATE', /unresolved visual defects/)
  rejects(update(3, attemptVisual(visual('INDEPENDENT', [], captures.filter(({ kind }) => kind !== 'gameplay'))), run),
    'INVALID_STATE', /every mandated comparison/)
  const stillOnly = captures.map(capture => capture.kind === 'gameplay' ? { ...capture,
    evidence: artifact('artifacts/captures/gameplay-still.png', Buffer.from('89504e470d0a1a0a99', 'hex')) } : capture)
  rejects(update(3, attemptVisual(visual('INDEPENDENT', [], stillOnly)), run),
    'INVALID_STATE', /requires actual video evidence/)
  const rendered = visual('INDEPENDENT')
  const owner = (visualReceiptSha256) => receipt(nativeOwnerGate, {
    decision: 'APPROVED', reference: 'Owner playback review', visualReceiptSha256,
  }, { approval: 'APPROVED' })
  const handoff = { summary: 'Exact first-playable evidence', revision, files: [], checks }
  const finish = (approval) => ({ status: 'REVIEW', handoff,
    execution: { stage: 'handoff', results: [native, goodRuntime, rendered, approval] } })
  rejects(update(3, finish(owner(digest)), run), 'INVALID_STATE', /exact rendered-review receipt/)
  assert.equal(update(3, finish(owner(rendered.evidence.sha256))).task.status, 'REVIEW')

  const newRevision = commit(git, 'change after review')
  rejects(update(4, { status: 'IN_PROGRESS', execution: { revision: newRevision } }, run),
    'INVALID_STATE', /execution revision/)
  artifact('config/icarus-first-playable-rejections.json', {
    schemaVersion: 1, ownerDecisionRevision, methods: [{ id: 'wing-feather-decimation' }, { id: 'hidden-body' }],
  })
  commit(git, 'superseding owner policy')
  rejects(update(4, { status: 'DONE', remainingActions: [] }, run), 'INVALID_STATE', /current committed owner policy/)
})
