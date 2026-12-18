'use client';

import Link from 'next/link';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSET_TYPES,
  POKIWAR_AUDIO_SLOTS,
  evaluateBatchCompatibilityGate,
  evaluateCompatibilityGate,
  type ActiveAssetRecord,
  type AssetManifestV32,
  type AssetType,
  type EngineCapabilities,
} from '@aetheria/asset-manifest-core';
import type { WingQuotaReport } from '@aetheria/pet-prompt-compiler';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../operations/modules/shell/presentation/admin-query-cache';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import type { LocalAssetSummary, LocalOverviewResult } from '../../../../../server/local-studio';

interface QueueItem {
  asset_type: AssetType;
  asset_key: string;
  version: string;
  manifest: AssetManifestV32;
  gate_status?: string;
}

interface VersionRecord {
  version: string;
  r2_prefix: string;
  content_sha256: string;
  published_by: string;
  published_at: string;
  qa_report: { validated?: boolean; sim_matches?: number; sim_crashes?: number };
}

interface ReleaseQueueResponse {
  catalog_version: number;
  engine_capabilities: EngineCapabilities;
  queue: QueueItem[];
}

interface ReleaseCatalogResponse {
  catalog_version: number;
  assets: ActiveAssetRecord[];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export default function UniversalAssetManager({ mode }: { mode: AdminAssetMode }) {
  const { session, adminFetch, setNotice } = useAdminSession();
  const [filterType, setFilterType] = useState<'all' | AssetType>('all');
  const [busy, setBusy] = useState<boolean>(false);

  // Local Studio state
  const [localOverview, setLocalOverview] = useState<LocalOverviewResult | null>(
    () => getAdminCache<LocalOverviewResult>('local-overview') ?? null,
  );
  const [registries, setRegistries] = useState<EngineCapabilities | null>(
    () => getAdminCache<EngineCapabilities>('registries') ?? null,
  );
  const [buildLogs, setBuildLogs] = useState<string[]>([]);
  const [buildingKey, setBuildingKey] = useState<string | null>(null);
  const [semverInput, setSemverInput] = useState<string>('1.0.0');
  const [dryRunPublish, setDryRunPublish] = useState<boolean>(false);

  // New non-pet intake form state
  const [newType, setNewType] = useState<Exclude<AssetType, 'pet'>>('vfx');
  const [newKey, setNewKey] = useState<string>('');
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newSlot, setNewSlot] = useState<string>('primary');
  const [newFile, setNewFile] = useState<File | null>(null);
  const standardAudio = newType === 'audio' && newKey === newSlot &&
    POKIWAR_AUDIO_SLOTS.some((slot) => slot === newKey);

  // Production Control Tower state
  const [queueData, setQueueData] = useState<ReleaseQueueResponse | null>(
    () => getAdminCache<ReleaseQueueResponse>('prod-queue') ?? null,
  );
  const [catalogData, setCatalogData] = useState<ReleaseCatalogResponse | null>(
    () => getAdminCache<ReleaseCatalogResponse>('prod-catalog') ?? null,
  );
  const [filterText, setFilterText] = useState('');
  const query = useDeferredValue(filterText).trim().toLowerCase();
  const [selectedBatch, setSelectedBatch] = useState<Record<string, boolean>>({});
  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [timelineTarget, setTimelineTarget] = useState<{
    assetType: AssetType;
    assetKey: string;
    activeVersion: string;
    versions: VersionRecord[];
  } | null>(null);

  const loadLocal = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setBusy(true);
    try {
      const [ovRes, regRes] = await Promise.all([
        adminFetch('/api/admin/assets/local-overview'),
        adminFetch('/api/admin/assets/registries'),
      ]);
      const ovJson = (await ovRes.json()) as LocalOverviewResult & { message?: string };
      if (!ovRes.ok) throw new Error(ovJson.message ?? 'Failed to load local overview');
      setAdminCache('local-overview', ovJson);
      setLocalOverview(ovJson);
      if (regRes.ok) {
        const regJson = (await regRes.json()) as EngineCapabilities;
        setAdminCache('registries', regJson);
        setRegistries(regJson);
      }
      if (!silent) {
        setNotice(
          `Local workspace scanned: ${ovJson.assets.length} asset(s), wing ratio ${ovJson.wing_quota.ratioPercent}%`,
        );
      }
    } catch (err) {
      if (!silent) {
        setNotice(err instanceof Error ? err.message : 'Unable to load local studio overview');
      }
    } finally {
      if (!silent) setBusy(false);
    }
  }, [adminFetch, session, setNotice]);

  const loadProduction = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setBusy(true);
    try {
      const [qRes, cRes] = await Promise.all([
        adminFetch('/api/admin/releases/queue'),
        adminFetch('/api/admin/releases/catalog'),
      ]);
      const qJson = (await qRes.json()) as ReleaseQueueResponse & { message?: string };
      const cJson = (await cRes.json()) as ReleaseCatalogResponse & { message?: string };
      if (!qRes.ok) throw new Error(qJson.message ?? `Queue request failed (${qRes.status})`);
      if (!cRes.ok) throw new Error(cJson.message ?? `Catalog request failed (${cRes.status})`);
      setAdminCache('prod-queue', qJson);
      setAdminCache('prod-catalog', cJson);
      setQueueData(qJson);
      setCatalogData(cJson);
      if (!silent) {
        setNotice(
          `Production Control Tower synced at catalog_version=${cJson.catalog_version} (${qJson.queue.length} queued bundle(s)).`,
        );
      }
    } catch (err) {
      if (!silent) {
        setNotice(
          err instanceof Error ? err.message : 'Unable to load Production Control Tower',
        );
      }
    } finally {
      if (!silent) setBusy(false);
    }
  }, [adminFetch, session, setNotice]);

  const mounted = useRef(false);
  useEffect(() => {
    if (!session || mounted.current) return;
    mounted.current = true;
    if (mode === 'local') {
      void loadLocal(Boolean(getAdminCache<LocalOverviewResult>('local-overview')));
    } else {
      void loadProduction(
        Boolean(
          getAdminCache<ReleaseQueueResponse>('prod-queue') &&
            getAdminCache<ReleaseCatalogResponse>('prod-catalog'),
        ),
      );
    }
  }, [mode, loadLocal, loadProduction,session]);

  const filteredLocalAssets = useMemo(() => {
    const items = localOverview?.assets ?? [];
    return items.filter(item => (filterType === 'all' || item.asset_type === filterType) && item.asset_key.toLowerCase().includes(query));
  }, [localOverview, filterType, query]);

  const filteredProdCatalog = useMemo(() => {
    const items = catalogData?.assets ?? [];
    return items.filter(item => (filterType === 'all' || item.asset_type === filterType) && item.asset_key.toLowerCase().includes(query));
  }, [catalogData, filterType, query]);

  const filteredProdQueue = useMemo(() => {
    const items = queueData?.queue ?? [];
    return items.filter(item => (filterType === 'all' || item.asset_type === filterType) && item.asset_key.toLowerCase().includes(query));
  }, [queueData, filterType, query]);

  const selectedQueueItems = useMemo(() => {
    return (queueData?.queue ?? []).filter(
      (q) => selectedBatch[`${q.asset_type}:${q.asset_key}:${q.version}`],
    );
  }, [queueData, selectedBatch]);

  const batchGate = useMemo(() => {
    if (!queueData || !catalogData || selectedQueueItems.length === 0) return null;
    return evaluateBatchCompatibilityGate(
      selectedQueueItems.map((item) => item.manifest),
      {
        engineCapabilities: queueData.engine_capabilities,
        releasedAssets: catalogData.assets,
      },
    );
  }, [queueData, catalogData, selectedQueueItems]);

  async function handleLocalBuild(asset: LocalAssetSummary): Promise<void> {
    const coord = `${asset.asset_type}:${asset.asset_key}`;
    setBuildingKey(coord);
    setBuildLogs([`Starting local build for ${coord}...`]);
    try {
      const res = await adminFetch(
        `/api/admin/assets/${encodeURIComponent(asset.asset_type)}/${encodeURIComponent(asset.asset_key)}/build`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ allowMissingRaw: true }),
        },
      );
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message ?? `Build failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const chunk of events) {
          const dataLine = chunk
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(5).trim()) as { line?: string; message?: string };
          if (payload.line) {
            setBuildLogs((prev) => [...prev, payload.line as string]);
          } else if (payload.message) {
            setBuildLogs((prev) => [...prev, `ERROR: ${payload.message}`]);
          }
        }
      }
      await loadLocal();
    } catch (err) {
      setBuildLogs((prev) => [...prev, `FAILED: ${err instanceof Error ? err.message : String(err)}`]);
    } finally {
      setBuildingKey(null);
    }
  }

  async function handleLocalPublish(asset: LocalAssetSummary): Promise<void> {
    setBusy(true);
    setNotice(`Publishing ${asset.asset_type}:${asset.asset_key} v${semverInput}...`);
    try {
      const res = await adminFetch(
        `/api/admin/assets/${encodeURIComponent(asset.asset_type)}/${encodeURIComponent(asset.asset_key)}/publish`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ semver: semverInput, dryRun: dryRunPublish }),
        },
      );
      const data = (await res.json()) as { version?: string; r2Prefix?: string; message?: string };
      if (!res.ok) throw new Error(data.message ?? `Publish failed (${res.status})`);
      setNotice(
        `Published ${data.version ?? semverInput} -> ${data.r2Prefix ?? 'local manifest'}${dryRunPublish ? ' (dry-run)' : ''}`,
      );
      await loadLocal();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNonPetIntake(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!newKey.trim()) {
      setNotice('Provide a valid lowercase asset_key (e.g. fire_slash_vfx).');
      return;
    }
    if (standardAudio && (!newFile || !/\.(ogg|mp3)$/i.test(newFile.name))) {
      setNotice('Hãy nạp một file OGG hoặc MP3 cho slot âm thanh Pokiwar.');
      return;
    }
    setBusy(true);
    try {
      const rawFiles = newFile
        ? [
            {
              slot: newSlot.trim() || 'primary',
              fileName: newFile.name,
              contentBase64: await fileToBase64(newFile),
              contentType: newFile.type || 'application/octet-stream',
            },
          ]
        : [];
      const res = await adminFetch(
        `/api/admin/assets/${encodeURIComponent(newType)}/${encodeURIComponent(newKey.trim())}/intake`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            assetConfig: {
              schema_version: '3.2.0',
              asset_type: newType,
              asset_key: newKey.trim(),
              display_name: newDisplayName.trim() || newKey.trim(),
              required_capabilities: {
                min_engine_schema: registries?.engine_schema_version ?? '3.2.0',
                board_ops: [],
                motion_presets: [],
                statuses: [],
              },
              asset_dependencies: [],
              files: [],
              payload: {},
            },
            rawFiles,
          }),
        },
      );
      const data = (await res.json()) as { saved_files?: string[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Intake save failed');
      setNotice(`Saved intake (${data.saved_files?.join(', ') ?? 'ok'})`);
      setNewKey('');
      setNewDisplayName('');
      setNewFile(null);
      await loadLocal();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Intake save failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleExecuteRelease(items: Array<{ asset_type: AssetType; asset_key: string; version: string }>): Promise<void> {
    setBusy(true);
    try {
      const res = await adminFetch('/api/admin/releases/execute', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ items, release_notes: releaseNotes.trim() || undefined }),
      });
      const data = (await res.json()) as { catalog_version?: number; message?: string };
      if (!res.ok) throw new Error(data.message ?? `Release blocked (${res.status})`);
      setSelectedBatch({});
      setReleaseNotes('');
      setNotice(`Atomic release committed -> catalog_version=${data.catalog_version ?? '?'}`);
      await loadProduction();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Release failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenTimeline(asset: ActiveAssetRecord): Promise<void> {
    setBusy(true);
    try {
      const res = await adminFetch(
        `/api/admin/releases/${encodeURIComponent(asset.asset_type)}/${encodeURIComponent(asset.asset_key)}/versions`,
      );
      const data = (await res.json()) as { versions?: VersionRecord[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Failed to fetch version timeline');
      setTimelineTarget({
        assetType: asset.asset_type,
        assetKey: asset.asset_key,
        activeVersion: asset.active_version,
        versions: data.versions ?? [],
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Timeline lookup failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRollback(assetType: AssetType, assetKey: string, targetVersion: string): Promise<void> {
    setBusy(true);
    try {
      const res = await adminFetch(
        `/api/admin/releases/${encodeURIComponent(assetType)}/${encodeURIComponent(assetKey)}/rollback`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ target_version: targetVersion, reason: 'Operator Control Tower rollback' }),
        },
      );
      const data = (await res.json()) as { catalog_version?: number; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Rollback blocked');
      setTimelineTarget(null);
      setNotice(`Rolled back ${assetType}:${assetKey} -> ${targetVersion} (catalog v${data.catalog_version ?? '?'})`);
      await loadProduction();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Rollback failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStatus(asset: ActiveAssetRecord): Promise<void> {
    const nextStatus = asset.status === 'released' ? 'disabled' : 'released';
    setBusy(true);
    try {
      const res = await adminFetch(
        `/api/admin/releases/${encodeURIComponent(asset.asset_type)}/${encodeURIComponent(asset.asset_key)}/status`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ status: nextStatus, reason: `Operator toggled to ${nextStatus}` }),
        },
      );
      const data = (await res.json()) as { catalog_version?: number; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Status update failed');
      setNotice(`Updated ${asset.asset_type}:${asset.asset_key} -> ${nextStatus} (catalog v${data.catalog_version ?? '?'})`);
      await loadProduction();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Status toggle failed');
    } finally {
      setBusy(false);
    }
  }

  const wingQuota: WingQuotaReport | undefined = localOverview?.wing_quota;

  return (
    <section className="studio-light-surface sop-grid">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Universal Game Assets</p>
          <h1 tabIndex={-1}>
            {mode === 'production' ? 'Production Release Control Tower' : 'Kho Tài Nguyên Hợp Nhất (SOP v3.3)'}
          </h1>
          <p className="muted">
            Quản lý tập trung đủ 7 loại tài nguyên (<code>pet</code>, <code>vfx</code>, <code>audio</code>,{' '}
            <code>arena</code>, <code>board</code>, <code>ui</code>, <code>item</code>) theo quy trình 2-Stage Promotion.
          </p>
        </div>
      </div>

      <div className="sop-filter-bar" role="group" aria-label="Filter by asset type">
        <input className="aetheria-field" type="search" aria-label="Tìm tài nguyên" placeholder="Tìm theo mã tài nguyên…" value={filterText} onChange={e=>setFilterText(e.target.value)} />
        <button
          type="button"
          className={`sop-pill ${filterType === 'all' ? 'selected' : ''}`}
          onClick={() => setFilterType('all')}
        >
          all ({mode === 'local' ? localOverview?.assets.length ?? 0 : catalogData?.assets.length ?? 0})
        </button>
        {ASSET_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`sop-pill ${filterType === t ? 'selected' : ''}`}
            onClick={() => setFilterType(t)}
          >
            {t} {mode === 'local' ? `(${localOverview?.counts_by_type[t] ?? 0})` : ''}
          </button>
        ))}
      </div>

      {mode === 'local' ? (
        <section className="sop-grid">
          <div className="aetheria-card">
            <div className="card-heading">
              <h2>Local Studio Overview (R2 Intake & Immutable Bundles)</h2>
              <Link className="aetheria-button secondary" href="/admin/assets/flow-library">
                Thư viện ảnh Flow
              </Link>
              <button type="button" className="aetheria-button secondary" onClick={() => void loadLocal()} disabled={busy}>
                Refresh Workspace
              </button>
            </div>
            <p className="small muted">
              SOP Law 13: Local Studio never connects to Production PostgreSQL. Binaries stay in gitignored{' '}
              <code>.asset-cache/</code> and <code>assets/runtime/</code>, or publish immutably to R2{' '}
              <code>bundles/&lt;type&gt;/&lt;key&gt;/&lt;version&gt;/</code>.
            </p>
            <div className="sop-metrics-row">
              <span className={`sample-status ${localOverview?.r2_status.configured ? 'fresh' : 'stale'}`}>
                R2: {localOverview?.r2_status.configured ? `Configured (${localOverview.r2_status.bucket})` : 'Offline cache only (S3_* unset)'}
              </span>
              {wingQuota ? (
                <span className={`sample-status ${wingQuota.exceedsLimit ? 'stale' : 'fresh'}`}>
                  Wing Quota: {wingQuota.wingedCount}/{wingQuota.totalCount} ({wingQuota.ratioPercent}% · max {wingQuota.limitPercent}%)
                </span>
              ) : null}
              <label className="small sop-inline-label">
                Publish Semver
                <input
                  className="aetheria-field sop-compact-input"
                  value={semverInput}
                  onChange={(e) => setSemverInput(e.target.value)}
                  placeholder="1.0.0"
                />
              </label>
              <label className="small sop-inline-label">
                <input
                  type="checkbox"
                  checked={dryRunPublish}
                  onChange={(e) => setDryRunPublish(e.target.checked)}
                />
                Dry-run (local manifest only)
              </label>
            </div>

            <div className="audit">
              <table>
                <thead>
                  <tr>
                    <th>Coordinate</th>
                    <th>Validation</th>
                    <th>Prompts / Intake</th>
                    <th>Runtime Build & QA</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLocalAssets.map((asset) => {
                    const coord = `${asset.asset_type}:${asset.asset_key}`;
                    const simMatches = Number(asset.qa_report?.sim_matches ?? 0);
                    const simCrashes = Number(asset.qa_report?.sim_crashes ?? 0);
                    return (
                      <tr key={coord}>
                        <td>
                          <strong>{asset.display_name}</strong>
                          <div className="small muted">{coord}</div>
                        </td>
                        <td>
                          <span className={`sample-status ${asset.blueprint_valid ? 'fresh' : 'stale'}`}>
                            {asset.blueprint_valid ? 'Schema v3.2 OK' : 'Invalid'}
                          </span>
                          {asset.validation_errors.length > 0 ? (
                            <div className="small muted">{asset.validation_errors[0]}</div>
                          ) : null}
                        </td>
                        <td className="small">
                          {asset.prompt_files.length} prompt(s) · {Object.keys(asset.intake_files).length} binary ref(s)
                        </td>
                        <td className="small">
                          {asset.runtime_built ? (
                            <>
                              Built · {asset.asset_type === 'pet' ? `Sim ${simMatches} (${simCrashes} crash)` : 'QA passed'}
                              {asset.manifest ? <div>Manifest: {asset.manifest.version}</div> : null}
                            </>
                          ) : (
                            <span className="muted">Not built yet</span>
                          )}
                        </td>
                        <td>
                          <div className="sop-action-row">
                            <button
                              type="button"
                              className="aetheria-button secondary"
                              disabled={busy || buildingKey !== null}
                              onClick={() => void handleLocalBuild(asset)}
                            >
                              {buildingKey === coord ? 'Building…' : 'Build Local'}
                            </button>
                            <button
                              type="button"
                              className="aetheria-button"
                              disabled={busy || !asset.runtime_built}
                              onClick={() => void handleLocalPublish(asset)}
                            >
                              Publish to R2
                            </button>
                            {asset.asset_type === 'pet' ? (
                              <Link
                                href={`/admin/pet-studio?key=${encodeURIComponent(asset.asset_key)}`}
                                className="sop-nav-link"
                              >
                                Pet Studio
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredLocalAssets.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="muted">
                        No local intake assets match this filter yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {buildLogs.length > 0 ? (
            <div className="aetheria-card">
              <h2>Local Pipeline SSE Log</h2>
              <pre className="sop-terminal">{buildLogs.join('\n')}</pre>
            </div>
          ) : null}

          <div className="aetheria-card">
            <h2>Non-Pet Asset Intake (VFX / Audio / Arena / Board / UI / Item)</h2>
            <form onSubmit={(e) => void handleSaveNonPetIntake(e)} className="sop-form-grid">
              <label>
                Audio Pack Pokiwar
                <select className="aetheria-field" value={standardAudio ? newKey : ''}
                  onChange={(event) => {
                    const slot = event.target.value;
                    setNewType(slot ? 'audio' : 'vfx');
                    setNewKey(slot);
                    setNewDisplayName(slot);
                    setNewSlot(slot || 'primary');
                    setNewFile(null);
                  }}>
                  <option value="">Chọn slot BGM / SFX</option>
                  <optgroup label="BGM · Music">
                    {POKIWAR_AUDIO_SLOTS.filter((slot) => slot.startsWith('bgm_')).map((slot) =>
                      <option key={slot}>{slot}</option>)}
                  </optgroup>
                  <optgroup label="SFX · Effects">
                    {POKIWAR_AUDIO_SLOTS.filter((slot) => slot.startsWith('sfx_')).map((slot) =>
                      <option key={slot}>{slot}</option>)}
                  </optgroup>
                </select>
              </label>
              <label>
                Asset Type
                <select
                  className="aetheria-field"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as Exclude<AssetType, 'pet'>)}
                >
                  {ASSET_TYPES.filter((t): t is Exclude<AssetType, 'pet'> => t !== 'pet').map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Asset Key
                <input
                  className="aetheria-field"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="fire_burst_vfx"
                />
              </label>
              <label>
                Display Name
                <input
                  className="aetheria-field"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Fire Burst VFX"
                />
              </label>
              <label>
                File Slot
                <input
                  className="aetheria-field"
                  value={newSlot}
                  onChange={(e) => setNewSlot(e.target.value)}
                  placeholder="primary"
                />
              </label>
              <label onDragOver={(event) => { if (standardAudio) event.preventDefault(); }}
                onDrop={(event) => {
                  if (!standardAudio) return;
                  event.preventDefault();
                  setNewFile(event.dataTransfer.files[0] ?? null);
                }}>
                {standardAudio ? 'Thả hoặc chọn file OGG / MP3' : 'Raw Asset Binary (stored in R2 intake/ + .asset-cache/)'}
                <input
                  key={newType + ':' + newKey}
                  type="file"
                  className="aetheria-field"
                  accept={standardAudio ? '.ogg,.mp3' : undefined}
                  onChange={(e) => setNewFile(e.target.files?.[0] ?? null)}
                />
                {standardAudio && newFile && <span className="small">{newFile.name}</span>}
              </label>
              <div>
                <button type="submit" className="aetheria-button" disabled={busy}>
                  Save Non-Pet Intake
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : (
        <section className="sop-grid">
          <div className="aetheria-card">
            <div className="card-heading">
              <h2>Production Release Control Tower (Compatibility Gate)</h2>
              <button type="button" className="aetheria-button secondary" onClick={() => void loadProduction()} disabled={busy}>
                Sync R2 Queue & Live Catalog
              </button>
            </div>
            <p className="small muted">
              SOP Law 14: Releases require all 4 Compatibility Gate lamps GREEN and run inside 1 atomic PostgreSQL
              transaction incrementing <code>catalog_version={catalogData?.catalog_version ?? '?'}</code>.
            </p>

            {queueData ? (
              <p className="small">
                Live Server Capabilities: schema <code>{queueData.engine_capabilities.engine_schema_version}</code> ·{' '}
                {queueData.engine_capabilities.board_ops.length} board ops ·{' '}
                {queueData.engine_capabilities.motion_presets.length} motion presets ·{' '}
                {queueData.engine_capabilities.statuses.length} statuses
              </p>
            ) : null}

            <div className="sop-action-row">
              <input
                className="aetheria-field"
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder="Release batch notes (optional)"
              />
              <button type="button" className="aetheria-button secondary" disabled={busy||!filteredProdQueue.length} onClick={()=>setSelectedBatch(Object.fromEntries(filteredProdQueue.map(q=>[q.asset_type+':'+q.asset_key+':'+q.version,true])))}>Chọn kết quả ({filteredProdQueue.length})</button>
              <button type="button" className="aetheria-button secondary" disabled={busy||!selectedQueueItems.length} onClick={()=>setSelectedBatch({})}>Bỏ chọn</button>
              <button
                type="button"
                className="aetheria-button"
                disabled={busy || selectedQueueItems.length === 0 || batchGate?.status !== 'READY'}
                onClick={() =>
                  void handleExecuteRelease(
                    selectedQueueItems.map((i) => ({
                      asset_type: i.asset_type,
                      asset_key: i.asset_key,
                      version: i.version,
                    })),
                  )
                }
              >
                Batch Release Selected ({selectedQueueItems.length})
              </button>
            </div>
            {batchGate && batchGate.status === 'BLOCKED' ? (
              <p className="small sop-blocked-text">
                Batch Release BLOCKED: {batchGate.blocking_reasons.join(' | ')}
              </p>
            ) : null}

            <div className="audit">
              <table>
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Staged R2 Bundle</th>
                    <th>4-Lamp Compatibility Gate</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProdQueue.map((item) => {
                    const keyId = `${item.asset_type}:${item.asset_key}:${item.version}`;
                    const gate = queueData && catalogData
                      ? evaluateCompatibilityGate(item.manifest, {
                          engineCapabilities: queueData.engine_capabilities,
                          releasedAssets: catalogData.assets,
                        })
                      : null;
                    const blocked = gate ? gate.status === 'BLOCKED' : true;
                    return (
                      <tr key={keyId}>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(selectedBatch[keyId])}
                            onChange={(e) =>
                              setSelectedBatch((prev) => ({ ...prev, [keyId]: e.target.checked }))
                            }
                            aria-label={`Select ${keyId} for batch release`}
                          />
                        </td>
                        <td>
                          <strong>{item.manifest.display_name}</strong>
                          <div className="small muted">
                            {item.asset_type}:{item.asset_key} · <code>{item.version}</code>
                          </div>
                        </td>
                        <td>
                          {gate ? (
                            <div className="sop-lamps">
                              <span className={`sample-status ${gate.checks.code_capability.passed ? 'fresh' : 'stale'}`}>
                                Code Caps
                              </span>
                              <span className={`sample-status ${gate.checks.asset_dependency.passed ? 'fresh' : 'stale'}`}>
                                Deps
                              </span>
                              <span className={`sample-status ${gate.checks.integrity_qa.passed ? 'fresh' : 'stale'}`}>
                                Integrity & QA
                              </span>
                              <span className={`sample-status ${gate.status === 'READY' ? 'fresh' : 'stale'}`}>
                                {gate.status}
                              </span>
                              {blocked ? (
                                <div className="small sop-blocked-text">{gate.blocking_reasons.join('; ')}</div>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="aetheria-button"
                            disabled={busy || blocked}
                            onClick={() =>
                              void handleExecuteRelease([
                                {
                                  asset_type: item.asset_type,
                                  asset_key: item.asset_key,
                                  version: item.version,
                                },
                              ])
                            }
                          >
                            {blocked ? 'LOCKED (BLOCKED)' : 'Release'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredProdQueue.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="muted">
                        No staged unreleased bundles in queue.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="aetheria-card">
            <h2>Live Catalog (PostgreSQL Active Versions)</h2>
            <div className="audit">
              <table>
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Active Version</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProdCatalog.map((asset) => (
                    <tr key={`${asset.asset_type}:${asset.asset_key}`}>
                      <td>
                        <strong>{asset.asset_type}:{asset.asset_key}</strong>
                        <div className="small muted">{asset.active_r2_prefix}</div>
                      </td>
                      <td>
                        <code>{asset.active_version}</code>
                      </td>
                      <td>
                        <span className={`sample-status ${asset.status === 'released' ? 'fresh' : 'stale'}`}>
                          {asset.status}
                        </span>
                      </td>
                      <td>
                        <div className="sop-action-row">
                          <button
                            type="button"
                            className="aetheria-button secondary"
                            disabled={busy}
                            onClick={() => void handleOpenTimeline(asset)}
                          >
                            Version Timeline
                          </button>
                          <button
                            type="button"
                            className="aetheria-button secondary"
                            disabled={busy}
                            onClick={() => void handleToggleStatus(asset)}
                          >
                            {asset.status === 'released' ? 'Disable' : 'Re-enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredProdCatalog.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="muted">
                        No live catalog entries yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {timelineTarget ? (
            <div className="aetheria-card">
              <div className="card-heading">
                <h2>
                  Version Timeline: {timelineTarget.assetType}:{timelineTarget.assetKey}
                </h2>
                <button
                  type="button"
                  className="aetheria-button secondary"
                  onClick={() => setTimelineTarget(null)}
                >
                  Close Timeline
                </button>
              </div>
              <div className="audit">
                <table>
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>SHA-256</th>
                      <th>Published</th>
                      <th>Rollback</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timelineTarget.versions.map((ver) => (
                      <tr key={ver.version}>
                        <td>
                          <code>{ver.version}</code>{' '}
                          {ver.version === timelineTarget.activeVersion ? (
                            <span className="sample-status fresh">ACTIVE</span>
                          ) : null}
                        </td>
                        <td className="small">
                          <code>{ver.content_sha256.slice(0, 12)}…</code>
                        </td>
                        <td className="small">
                          {ver.published_by} · {ver.published_at}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="aetheria-button secondary"
                            disabled={busy || ver.version === timelineTarget.activeVersion}
                            onClick={() =>
                              void handleRollback(timelineTarget.assetType, timelineTarget.assetKey, ver.version)
                            }
                          >
                            1-Click Rollback
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      )}
    </section>
  );
}
