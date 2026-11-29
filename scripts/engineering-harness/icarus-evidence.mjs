import { createHash } from 'node:crypto'
import { lstatSync, readdirSync } from 'node:fs'
import { join, posix } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { repositoryPath } from './execution-contract.mjs'
import { checkEvidence, checkEvidencePath, exactKeys, MAX_STATE_BYTES, requireValue, StateError } from './state-contract.mjs'
import { currentRevision, git, inspectEvidence, measureEvidence, revisionExists } from './state-portable.mjs'

const sourceManifest = 'config/icarus-first-playable-sources.json'
const rejectionLedger = 'config/icarus-first-playable-rejections.json'
const ids = ['body', 'wings', 'bow']
const revisionId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const sha256 = /^[a-f0-9]{64}$/
const visualCoverage = [
  'source-vs-import', 'source-vs-assembly', 'front', 'rear', 'side', 'three-quarter',
  'face-hair', 'hands-bow', 'thighs-garment', 'wing-spread', 'wing-intermediate', 'wing-fold',
  'continuous-motion', 'gameplay', 'return-to-rest',
]

function approvedConfig(root, revision, path) {
  const contents = git(root, ['show', `${revision}:${path}`], MAX_STATE_BYTES, true)
  const current = git(root, ['show', `${currentRevision(root)}:${path}`], MAX_STATE_BYTES, true)
  requireValue(contents && current && contents.equals(current),
    'Icarus evidence requires the current committed owner policy and immutable source manifest')
  return parse(contents, 'committed Icarus policy')
}

function parse(bytes, label) {
  try {
    return JSON.parse(bytes)
  } catch {
    throw new StateError('INVALID_STATE', `${label} must be JSON`)
  }
}

function assetMap(entries) {
  requireValue(Array.isArray(entries) && entries.length === ids.length &&
    ids.every(id => entries.filter(entry => entry?.id === id).length === 1),
  'Icarus evidence must cover the body, wings and bow exactly once')
  return new Map(entries.map(entry => [entry.id, entry]))
}

function proofFile(root, ref, expectedHash, label, { json = false, headerSize = 0 } = {}) {
  checkEvidence(ref)
  requireValue(ref.sha256 === expectedHash, `${label} must match the approved or observed SHA-256`)
  const evidence = inspectEvidence(root, ref, json ? MAX_STATE_BYTES : 0, headerSize)
  requireValue(evidence.status === 'MATCH', `${label} bytes are missing, changed, or unsafe`)
  return json ? parse(evidence.bytes, label) : evidence.header
}

function pinnedBlob(root, revision, path, expectedHash, label, limit) {
  requireValue(revisionId.test(revision) && repositoryPath(path),
    `${label} must name a committed Git blob`)
  const entry = git(root, ['--literal-pathspecs', 'ls-tree', revision, '--', path])
  requireValue(/^100(?:644|755) blob /.test(entry ?? ''), `${label} must be a regular committed Git blob`)
  const bytes = git(root, ['cat-file', 'blob', `${revision}:${path}`], limit, true)
  requireValue(bytes && createHash('sha256').update(bytes).digest('hex') === expectedHash,
    `${label} SHA-256 differs from the committed owner manifest`)
}

function unityInput(root, revision, ref, expectedHash) {
  requireValue(repositoryPath(ref?.path) && ref.sha256 === expectedHash, 'Icarus Unity input must match the approved SHA-256')
  exactKeys(ref, ['path', 'sha256'], [], 'Icarus Unity input')
  if (ref.path.startsWith('apps/unity-client/Assets/')) {
    pinnedBlob(root, revision, ref.path, expectedHash, 'Icarus Unity input', 64 * 1024 * 1024)
  } else {
    proofFile(root, ref, expectedHash, 'Icarus staged Unity input')
  }
}

function selectedAssets(root, result, record) {
  const manifest = approvedConfig(root, result.revision, sourceManifest)
  const rejected = approvedConfig(root, result.revision, rejectionLedger)
  requireValue(manifest?.schemaVersion === 1 && rejected?.schemaVersion === 1 &&
    revisionExists(root, manifest.ownerDecisionRevision) && manifest.ownerDecisionRevision === rejected.ownerDecisionRevision &&
    record.ownerDecisionRevision === manifest.ownerDecisionRevision,
  'Icarus native source receipt must match the current owner decision')
  const pinned = assetMap(manifest.assets)
  const selected = assetMap(record.assets)
  for (const [id, asset] of selected) {
    exactKeys(asset, ['id', 'unityInput'], ['master', 'adaptation'], 'Icarus native source')
    const approval = pinned.get(id)
    requireValue(sha256.test(approval.sha256) && sha256.test(approval.approvalReceiptSha256),
      'Icarus source manifest must pin the exact native source and provenance receipt')
    pinnedBlob(root, approval.approvalReceiptRevision, approval.approvalReceiptPath,
      approval.approvalReceiptSha256, 'Icarus source provenance receipt', MAX_STATE_BYTES)
    if (asset.master) {
      proofFile(root, asset.master, approval.sha256, 'Icarus native master')
    } else {
      pinnedBlob(root, result.revision, approval.sourcePath, approval.sha256, 'Icarus native master', 64 * 1024 * 1024)
    }
    if (!asset.adaptation) {
      unityInput(root, result.revision, asset.unityInput, approval.sha256)
      continue
    }
    exactKeys(asset.adaptation, ['method', 'equivalenceReceipt'], [], 'Icarus lossless adaptation')
    requireValue(Array.isArray(rejected.methods) &&
      !rejected.methods.some(({ id: method }) => method === asset.adaptation.method),
    'a rejected method cannot supply the first playable')
    const allowed = Array.isArray(approval.losslessAdaptations) && approval.losslessAdaptations.find(({ method, sha256: hash }) =>
      method === asset.adaptation.method && hash === asset.unityInput?.sha256)
    requireValue(allowed, 'Icarus adaptation requires explicit committed approval of the method and output SHA-256')
    const equivalence = proofFile(root, asset.adaptation.equivalenceReceipt,
      allowed.equivalenceReceiptSha256, 'Icarus lossless equivalence receipt', { json: true })
    requireValue(equivalence?.schemaVersion === 1 && equivalence.sourceSha256 === approval.sha256 &&
      equivalence.outputSha256 === allowed.sha256 &&
      ['topology', 'uvs', 'normals', 'materialAssignments', 'textureContent', 'restPose'].every(
        field => equivalence.verified?.[field] === true),
    'Icarus lossless equivalence must verify topology, UVs, normals, materials, textures and rest pose')
    unityInput(root, result.revision, asset.unityInput, allowed.sha256)
  }
}

function dataPackageDigest(root, executable) {
  const { dir, name } = posix.parse(executable.path)
  const relative = posix.join(dir, name + '_Data')
  const data = join(root, relative)
  const files = []
  function collect(directory) {
    for (const entry of readdirSync(join(data, directory), { withFileTypes: true })) {
      const path = posix.join(directory, entry.name)
      requireValue(entry.isDirectory() || entry.isFile(), 'Icarus Unity data package must contain only regular files and directories')
      if (entry.isDirectory()) collect(path)
      else files.push(path)
    }
  }
  try {
    requireValue(lstatSync(data).isDirectory(), 'Icarus Unity data package must be an existing regular directory')
    collect('')
  } catch (error) {
    if (error instanceof StateError) throw error
    throw new StateError('INVALID_STATE', 'Icarus Unity data package is missing or unreadable')
  }
  requireValue(files.includes('globalgamemanagers') && files.some(path => /(?:^|\/)level\d+$/.test(path)),
    'Icarus Unity data package must contain the built scene and global managers')
  const hash = createHash('sha256')
  for (const path of files.sort()) {
    const artifactPath = posix.join(relative, path)
    checkEvidencePath(artifactPath)
    const measured = measureEvidence(root, artifactPath)
    requireValue(measured.status === 'MATCH', 'Icarus Unity data package contains missing or unsafe evidence')
    hash.update(`${path}\t${measured.sha256}\n`)
  }
  return hash.digest('hex')
}

function dimensionsEqual(actual, expected) {
  return Array.isArray(actual) && actual.length > 0 && Array.isArray(expected) &&
    expected.every(pair => Array.isArray(pair) && pair.length === 2 &&
      pair.every(size => Number.isSafeInteger(size) && size > 0)) &&
    isDeepStrictEqual(actual.map(map => [map?.width, map?.height]).sort(), [...expected].sort())
}

function checkVisualFile(root, { kind, evidence }) {
  const header = proofFile(root, evidence, evidence?.sha256, kind, { headerSize: 12 })
  const hex = header.toString('hex')
  const video = kind === 'continuous-motion' || kind === 'gameplay'
  const valid = video
    ? header.toString('ascii', 4, 8) === 'ftyp' || hex.startsWith('1a45dfa3')
    : hex.startsWith('89504e470d0a1a0a') || hex.startsWith('ffd8ff') ||
      (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP')
  requireValue(valid, video ? `${kind} requires actual video evidence` : `${kind} requires actual image evidence`)
}

export function validateIcarusReceipt(root, gate, result, receipt, receipts) {
  const { evidenceContract: contract } = gate
  const fields = {
    'icarus-native-source': ['ownerDecisionRevision', 'assets'],
    'icarus-runtime-selection': ['nativeReceiptSha256', 'executable', 'observation'],
    'icarus-rendered-review': ['runtimeReceiptSha256', 'captures', 'reviewer', 'defects', 'matchedSettings'],
    'icarus-owner-review': ['visualReceiptSha256'],
  }[contract]
  requireValue(receipt && typeof receipt === 'object' && !Array.isArray(receipt) &&
    fields.every(field => Object.hasOwn(receipt, field)), 'Icarus gate requires the typed evidence fields')
  const baseReceipt = Object.fromEntries(Object.entries(receipt).filter(([key]) => !fields.includes(key)))
  if (contract === 'icarus-native-source') selectedAssets(root, result, receipt)
  if (contract === 'icarus-runtime-selection') {
    const { nativeReceiptSha256, executable, observation } = receipt
    const native = receipts.get('icarus-native-source')
    requireValue(native?.digest && native.digest === nativeReceiptSha256,
      'Icarus runtime selection must bind to the validated native-source receipt')
    const binary = proofFile(root, executable, executable?.sha256, 'Icarus packaged executable', { headerSize: 4 })
    const magic = binary.toString('hex')
    requireValue(magic === '7f454c46' || magic.startsWith('4d5a'), 'Icarus runtime evidence requires a packaged Unity executable')
    const report = proofFile(root, observation, observation?.sha256, 'Icarus packaged player observation', { json: true })
    requireValue(report?.schemaVersion === 1 && report.revision === result.revision &&
      report.mode === 'packaged-player' && report.executableSha256 === executable.sha256,
    'Icarus packaged player observation must match the candidate executable and exact source revision')
    requireValue(sha256.test(report.dataPackageSha256) && report.dataPackageSha256 === dataPackageDigest(root, executable),
      'Icarus packaged player observation must match the built Unity data package')
    const observed = assetMap(report.selectedAssets)
    const originals = assetMap(approvedConfig(root, result.revision, sourceManifest).assets)
    for (const asset of native.record.assets) {
      const actual = observed.get(asset.id)
      const original = originals.get(asset.id)
      const identity = original.nativeVisuals
      requireValue(actual.sha256 === asset.unityInput.sha256 && actual.nativeSha256 === original.sha256,
        'Icarus runtime assets differ from the verified Unity inputs')
      requireValue(Number.isSafeInteger(identity?.triangles) && identity.triangles > 0 &&
        actual.triangles === identity.triangles && dimensionsEqual(actual.baseColorMaps, identity.baseColorDimensions),
      `Icarus runtime ${asset.id} topology or base color texture dimensions differ from the native master`)
    }
  }
  if (contract === 'icarus-rendered-review') {
    const { runtimeReceiptSha256, captures, reviewer, defects, matchedSettings } = receipt
    const runtime = receipts.get('icarus-runtime-selection')
    requireValue(runtime?.digest && runtime.digest === runtimeReceiptSha256 && baseReceipt.mode === 'INDEPENDENT' &&
      typeof reviewer === 'string' && /^[\p{L}\p{N} ._-]{1,100}$/u.test(reviewer.trim()) && Array.isArray(defects) && defects.length === 0,
    'Icarus rendered review requires independent inspection and zero unresolved visual defects')
    requireValue(Array.isArray(captures) && captures.length === visualCoverage.length &&
      isDeepStrictEqual(captures.map(item => item?.kind ?? '').sort(), [...visualCoverage].sort()),
    'Icarus rendered review requires every mandated comparison, pose, detail, motion and gameplay capture')
    exactKeys(matchedSettings, ['camera', 'lighting', 'pose', 'resolution'], [], 'Icarus matched capture settings')
    requireValue(['camera', 'lighting', 'pose'].every(field => matchedSettings[field] === true) &&
      Array.isArray(matchedSettings.resolution) && matchedSettings.resolution.length === 2 &&
      matchedSettings.resolution.every(value => Number.isSafeInteger(value) && value > 0),
    'Icarus comparisons require matched camera, lighting, pose and output resolution')
    requireValue(new Set(captures.map(capture => capture.evidence?.sha256)).size === captures.length,
      'Icarus visual coverage requires a distinct capture for each required view or sequence')
    for (const capture of captures) checkVisualFile(root, capture)
  }
  if (contract === 'icarus-owner-review') {
    const visual = receipts.get('icarus-rendered-review')
    requireValue(visual?.digest && visual.digest === receipt.visualReceiptSha256,
      'Icarus owner decision must identify the exact rendered-review receipt')
  }
  return baseReceipt
}
