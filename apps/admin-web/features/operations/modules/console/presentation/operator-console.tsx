'use client';

import { useEffect, useState } from 'react';
import { useAdminSession } from '../../shell/presentation/admin-session-context';
import type { ReactNode } from 'react';

import SystemOverview from '../../observability/presentation/system-overview';
import AccountControls from '../../accounts/presentation/account-controls';
import EventCalendar from '../../events/presentation/event-calendar';
import RuntimeControls from '../../runtime/presentation/runtime-controls';
import GameplayConfig from '../../gameplay/presentation/gameplay-config';

type Metric = {
  status: 'FRESH' | 'STALE' | 'UNKNOWN';
  sampledAt: number | null;
  values: {
    requests: number | null;
    errors: number | null;
    connections: number | null;
    memberships: number | null;
    eventLoopP95Ms: number | null;
  };
};

type Audit = {
  sequence: string;
  action: string;
  outcome: string;
  occurred_at: string;
  before_version: number;
  after_version: number;
};

export default function OperatorConsole({ children }: { children: ReactNode }) {
  const {
    session,
    operationsTab,
    setNotice,
    authenticate,
    revoke,
    request,
    refreshSession,
    rotateSessionNow,
  } = useAdminSession();

  const [busy, setBusy] = useState(false);
  const [metric, setMetric] = useState<Metric | null>(null);
  const [clock, setClock] = useState(Date.now);
  // Only age a real sample. Clock ticks must not re-render the entire portal.
  useEffect(() => {
    if (operationsTab !== 'overview' || metric?.sampledAt == null) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [operationsTab, metric?.sampledAt]);
  const [events, setEvents] = useState<Audit[] | null>(null);

  useEffect(() => {
    if (!session) {
      setMetric(null);
      setEvents(null);
      return;
    }
    document.querySelector<HTMLElement>('.content h1')?.focus();
  }, [session, operationsTab]);

  async function loadMetrics(): Promise<void> {
    setBusy(true);
    setNotice('');
    try {
      await refreshSession();
      setMetric(await request<Metric>('metrics?view=summary&range=current'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Metrics unavailable.');
      setMetric((previous) => (previous ? { ...previous, status: 'STALE' } : null));
    } finally {
      setBusy(false);
    }
  }

  async function loadAudit(): Promise<void> {
    setBusy(true);
    setNotice('');
    try {
      await refreshSession();
      const res = await request<{ events: Audit[] }>('audit');
      setEvents(res.events);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Audit unavailable.');
    } finally {
      setBusy(false);
    }
  }

  if (!session) return null;

  const age =
    metric?.sampledAt === null || metric?.sampledAt === undefined ? Infinity : clock - metric.sampledAt;
  const status =
    !metric || age > 30000 || age < -5000
      ? 'UNKNOWN'
      : metric.status === 'STALE' || age > 10000
        ? 'STALE'
        : metric.status;
  const value = (number: number | null | undefined, suffix = '') =>
    status === 'UNKNOWN' || number === null || number === undefined
      ? '—'
      : number.toLocaleString(undefined, { maximumFractionDigits: 1 }) + suffix;

  const fields = (
    <>
      <label>
        Password
        <input
          className="aetheria-field"
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={16}
          maxLength={128}
          required
        />
      </label>
      <label>
        Authenticator code
        <input
          className="aetheria-field"
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          autoComplete="one-time-code"
          required
        />
      </label>
    </>
  );

  if (operationsTab === 'system') return <SystemOverview request={request} />;
  if (operationsTab === 'runtime') return <RuntimeControls request={request} />;
  if (operationsTab === 'gameplay') return <GameplayConfig request={request} />;
  if (operationsTab === 'events') return <EventCalendar request={request} />;
  if (operationsTab === 'accounts') return <AccountControls request={request} />;

  if (operationsTab === 'overview') {
    return (
      <>
        {children}
        <section className="aetheria-card dashboard-metrics">
          <div className="card-heading">
            <h2>City at a glance</h2>
            <button
              type="button"
              className="aetheria-button secondary"
              disabled={busy}
              onClick={() => void loadMetrics()}
            >
              {busy ? 'Refreshing…' : 'Refresh snapshot'}
            </button>
            <span className={`sample-status ${status.toLowerCase()}`}>
              {status === 'FRESH'
                ? 'Fresh observation'
                : status === 'STALE'
                  ? 'Stale observation'
                  : 'Metrics unknown'}
            </span>
          </div>
          <p className="muted small">
            {status === 'UNKNOWN'
              ? 'Refresh to check availability. Missing observations are shown as —.'
              : `Observed ${
                  metric?.sampledAt ? new Date(metric.sampledAt).toLocaleTimeString() : '—'
                } · Platform API`}
          </p>
          <dl className="metrics">
            <div>
              <dt>Connections</dt>
              <dd>{value(metric?.values.connections)}</dd>
            </div>
            <div>
              <dt>Active memberships</dt>
              <dd>{value(metric?.values.memberships)}</dd>
            </div>
            <div>
              <dt>Requests since API start</dt>
              <dd>{value(metric?.values.requests)}</dd>
            </div>
            <div>
              <dt>Errors since API start</dt>
              <dd>{value(metric?.values.errors)}</dd>
            </div>
            <div>
              <dt>Event loop p95 (monitor lifetime approximation)</dt>
              <dd>{value(metric?.values.eventLoopP95Ms, ' ms')}</dd>
            </div>
          </dl>
        </section>
      </>
    );
  }

  if (operationsTab === 'audit') {
    return (
      <>
        <div className="page-heading">
          <div>
            <p className="eyebrow">Accountability</p>
            <h1 tabIndex={-1}>Audit trail</h1>
            <p className="muted">Recent authentication and session changes.</p>
          </div>
          <button
            type="button"
            className="aetheria-button secondary"
            disabled={busy}
            onClick={() => void loadAudit()}
          >
            Load audit
          </button>
        </div>
        <section className="aetheria-card audit">
          <h2>Recent activity</h2>
          {events === null ? (
            <p className="muted">Load recent activity. Fresh verification is required.</p>
          ) : events.length === 0 ? (
            <p className="muted">No recorded activity.</p>
          ) : (
            <table>
              <caption className="aetheria-sr-only">Recent authentication events</caption>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Outcome</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.sequence}>
                    <td>{event.action}</td>
                    <td>{event.outcome}</td>
                    <td>{new Date(event.occurred_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">Account protection</p>
      <h1 tabIndex={-1}>Session &amp; security</h1>
      <div className="security-grid">
        <section className="aetheria-card">
          <h2>Refresh verification</h2>
          <p className="muted">Use a fresh authenticator code for sensitive actions.</p>
          <form
            method="post"
            action="/api/admin/step-up"
            onSubmit={(event) => void authenticate(event, true)}
          >
            {fields}
            <button className="aetheria-button" disabled={busy}>
              {busy ? 'Verifying…' : 'Verify again'}
            </button>
          </form>
        </section>
        <section className="aetheria-card">
          <h2>End every session</h2>
          <p className="muted">Revoke operator sessions and sign out on this device.</p>
          <button
            type="button"
            className="aetheria-button danger"
            disabled={busy}
            onClick={() => {
              setEvents(null);
              setMetric(null);
              void revoke(true);
            }}
          >
            Revoke all sessions
          </button>
          <p className="small muted">
            Access token đến {new Date(session.expiresAt).toLocaleString('vi-VN')}.
            {session.refreshExpiresAt
              ? ` Tự động làm mới (Refresh) đến ${new Date(session.refreshExpiresAt).toLocaleDateString('vi-VN')}.`
              : ' Phiên cũ tự hết hạn khi không hoạt động.'}
          </p>
          {session.refreshExpiresAt && (
            <button
              type="button"
              className="aetheria-button secondary"
              disabled={busy}
              onClick={() => void rotateSessionNow()}
            >
              Gia hạn Access Token ngay
            </button>
          )}
        </section>
      </div>
    </>
  );
}
