import { validateAssetManifest } from './schema';
import type {
  ActiveAssetRecord,
  AssetDiffSummary,
  AssetManifestV32,
  BatchCompatibilityReport,
  CompatibilityGateContext,
  CompatibilityGateReport,
} from './types';
import { satisfiesMinVersion } from './version';

function assetIdentity(type: string, key: string): string {
  return `${type}:${key}`;
}

function computeDiffSummary(
  candidate: AssetManifestV32,
  current: ActiveAssetRecord | undefined,
): AssetDiffSummary {
  if (!current) {
    return {
      is_new: true,
      previous_version: null,
      added_files: candidate.files.map((file) => file.path),
      removed_files: [],
      changed_files: [],
      metadata_changes: ['new asset release'],
    };
  }

  const prevFiles = new Map(current.active_manifest.files.map((file) => [file.path, file.sha256]));
  const nextFiles = new Map(candidate.files.map((file) => [file.path, file.sha256]));

  const addedFiles: string[] = [];
  const changedFiles: string[] = [];
  const removedFiles: string[] = [];

  for (const [path, sha] of nextFiles.entries()) {
    const oldSha = prevFiles.get(path);
    if (oldSha === undefined) {
      addedFiles.push(path);
    } else if (oldSha !== sha) {
      changedFiles.push(path);
    }
  }
  for (const path of prevFiles.keys()) {
    if (!nextFiles.has(path)) {
      removedFiles.push(path);
    }
  }

  const metadataChanges: string[] = [];
  if (current.active_manifest.display_name !== candidate.display_name) {
    metadataChanges.push(
      `display_name: "${current.active_manifest.display_name}" -> "${candidate.display_name}"`,
    );
  }
  if (current.active_manifest.content_sha256 !== candidate.content_sha256) {
    metadataChanges.push(
      `content_sha256: ${current.active_manifest.content_sha256.slice(0, 8)} -> ${candidate.content_sha256.slice(0, 8)}`,
    );
  }

  return {
    is_new: false,
    previous_version: current.active_version,
    added_files: addedFiles,
    removed_files: removedFiles,
    changed_files: changedFiles,
    metadata_changes: metadataChanges,
  };
}

/**
 * Runs all 4 SOP v3.2 Compatibility Gate checks for a candidate immutable bundle manifest.
 * Any missing code capability, unreleased dependency, or failed QA/R2 check blocks release.
 */
export function evaluateCompatibilityGate(
  manifest: AssetManifestV32,
  context: CompatibilityGateContext,
): CompatibilityGateReport {
  const schemaCheck = validateAssetManifest(manifest);
  const engine = context.engineCapabilities;

  // 1. Code Capability Check
  const codeReasons: string[] = [];
  if (!schemaCheck.valid) {
    codeReasons.push(...schemaCheck.errors);
  } else {
    const req = manifest.required_capabilities;
    if (!satisfiesMinVersion(engine.engine_schema_version, req.min_engine_schema)) {
      codeReasons.push(
        `BLOCKED: Cần deploy code Production chứa engine_schema >= ${req.min_engine_schema} (hiện tại ${engine.engine_schema_version})`,
      );
    }
    const knownBoardOps = new Set(engine.board_ops);
    const knownMotionRigs = new Set(engine.motion_rigs ?? engine.motion_presets);
    const knownMotions = new Set([...engine.motion_presets, ...(engine.motion_rigs ?? [])]);
    const knownStatuses = new Set(engine.statuses);

    const missingCaps: string[] = [];
    for (const op of req.board_ops) {
      if (!knownBoardOps.has(op)) missingCaps.push(`board_op:${op}`);
    }
    for (const preset of req.motion_presets) {
      if (!knownMotions.has(preset)) missingCaps.push(`motion_preset:${preset}`);
    }
    for (const rig of req.motion_rigs ?? []) {
      if (!knownMotionRigs.has(rig)) missingCaps.push(`motion_rig:${rig}`);
    }
    for (const status of req.statuses) {
      if (!knownStatuses.has(status)) missingCaps.push(`status:${status}`);
    }
    if (missingCaps.length > 0) {
      codeReasons.push(
        `BLOCKED: Cần deploy code Production chứa [${missingCaps.join(', ')}]`,
      );
    }
  }

  // 2. Asset Dependency Check (live DB released OR in same atomic Release Batch)
  const releasedMap = new Map(
    context.releasedAssets
      .filter((asset) => asset.status === 'released')
      .map((asset) => [assetIdentity(asset.asset_type, asset.asset_key), asset]),
  );
  const batchMap = new Map(
    (context.batchManifests ?? []).map((item) => [
      assetIdentity(item.asset_type, item.asset_key),
      item,
    ]),
  );

  const depReasons: string[] = [];
  for (const dep of manifest.asset_dependencies ?? []) {
    const key = assetIdentity(dep.asset_type, dep.asset_key);
    const inBatch = batchMap.get(key);
    const inProd = releasedMap.get(key);
    const candidateVersion = inBatch?.version ?? inProd?.active_version ?? null;

    if (!candidateVersion) {
      depReasons.push(
        `BLOCKED: Thiếu asset phụ thuộc [${key} >= ${dep.min_version}] chưa được release và không nằm trong Release Batch`,
      );
    } else if (!satisfiesMinVersion(candidateVersion, dep.min_version)) {
      depReasons.push(
        `BLOCKED: Asset phụ thuộc [${key}] có version "${candidateVersion}" thấp hơn min_version "${dep.min_version}"`,
      );
    }
  }

  // 3. Integrity & QA Check
  const qaReasons: string[] = [];
  if (!manifest.qa_report?.validated) {
    qaReasons.push('BLOCKED: qa_report.validated phải là true trước khi Release');
  }
  if (manifest.asset_type === 'pet') {
    const matches = manifest.qa_report?.sim_matches ?? 0;
    const crashes = manifest.qa_report?.sim_crashes ?? 1;
    if (matches < 20) {
      qaReasons.push(`BLOCKED: Pet yêu cầu tối thiểu 20 trận sim_matches (hiện có ${matches})`);
    }
    if (crashes !== 0) {
      qaReasons.push(`BLOCKED: Pet có ${crashes} sim_crashes (bắt buộc === 0)`);
    }
  }
  if (context.existingR2Keys) {
    for (const file of manifest.files ?? []) {
      if (!context.existingR2Keys.has(file.r2_key)) {
        qaReasons.push(`BLOCKED: Thiếu file trên R2 "${file.r2_key}"`);
      }
    }
  }

  // 4. Diff Summary
  const currentRecord = context.releasedAssets.find(
    (asset) =>
      asset.asset_type === manifest.asset_type && asset.asset_key === manifest.asset_key,
  );
  const diff = computeDiffSummary(manifest, currentRecord);

  const blockingReasons = [...codeReasons, ...depReasons, ...qaReasons];

  return {
    asset_type: manifest.asset_type,
    asset_key: manifest.asset_key,
    version: manifest.version,
    status: blockingReasons.length === 0 ? 'READY' : 'BLOCKED',
    checks: {
      code_capability: { passed: codeReasons.length === 0, reasons: codeReasons },
      asset_dependency: { passed: depReasons.length === 0, reasons: depReasons },
      integrity_qa: { passed: qaReasons.length === 0, reasons: qaReasons },
      diff,
    },
    blocking_reasons: blockingReasons,
  };
}

/**
 * Evaluates a multi-asset atomic Release Batch so mutual dependencies included
 * together in the batch satisfy the Asset Dependency Check.
 */
export function evaluateBatchCompatibilityGate(
  manifests: readonly AssetManifestV32[],
  context: Omit<CompatibilityGateContext, 'batchManifests'>,
): BatchCompatibilityReport {
  if (manifests.length === 0) {
    return {
      status: 'BLOCKED',
      items: [],
      blocking_reasons: ['Release batch must contain at least one asset manifest'],
    };
  }

  const seen = new Set<string>();
  const duplicateReasons: string[] = [];
  for (const manifest of manifests) {
    const id = assetIdentity(manifest.asset_type, manifest.asset_key);
    if (seen.has(id)) {
      duplicateReasons.push(`Duplicate asset in release batch: ${id}`);
    }
    seen.add(id);
  }

  const batchContext: CompatibilityGateContext = {
    ...context,
    batchManifests: manifests,
  };
  const items = manifests.map((manifest) => evaluateCompatibilityGate(manifest, batchContext));
  const blockingReasons = [
    ...duplicateReasons,
    ...items.flatMap((item) => item.blocking_reasons),
  ];

  return {
    status: blockingReasons.length === 0 ? 'READY' : 'BLOCKED',
    items,
    blocking_reasons: blockingReasons,
  };
}
