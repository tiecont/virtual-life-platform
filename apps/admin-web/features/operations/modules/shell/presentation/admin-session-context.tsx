'use client';

import {usePathname} from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { OperatorSessionSchema, type OperatorSession } from '@aetheria/contracts';
import type { AdminAssetMode } from '../../../../../server/asset-mode';

export type OperationsTabId =
  | 'overview'
  | 'system'
  | 'audit'
  | 'accounts'
  | 'events'
  | 'gameplay'
  | 'runtime'
  | 'security';

export interface AdminSessionContextValue {
  assetMode: AdminAssetMode;
  session: OperatorSession | null;
  checking: boolean;
  busy: boolean;
  notice: string;
  setNotice: (message: string) => void;
  clock: number;
  operationsTab: OperationsTabId;
  setOperationsTab: (tab: OperationsTabId) => void;
  authenticate: (event: FormEvent<HTMLFormElement>, step?: boolean) => Promise<void>;
  revoke: (all?: boolean) => Promise<void>;
  request: <T = unknown>(action: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
  refreshSession: () => Promise<OperatorSession | null>;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(null);
const REFRESH_WINDOW_MS = 5 * 60_000;

async function readOperatorSession(rotate = false): Promise<OperatorSession | null> {
  const response = await fetch(rotate ? '/api/admin/refresh' : '/api/admin/session', {
    cache: 'no-store',
    credentials: 'same-origin',
    ...(rotate ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : {}),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw Error('Operator session unavailable.');
  return OperatorSessionSchema.parse(await response.json());
}

function isDue(current: OperatorSession, now: number) {
  return current.refreshExpiresAt !== undefined && Date.parse(current.expiresAt) - now <= REFRESH_WINDOW_MS;
}

let pendingRefresh: Promise<OperatorSession | null> | undefined;

function renewOperatorSession(): Promise<OperatorSession | null> {
  pendingRefresh ??= (async () => {
    async function renew() {
      // Recheck after acquiring the same-origin lock. Another tab may have
      // already installed new cookies while this tab was waiting.
      const current = await readOperatorSession();
      return current && !isDue(current, Date.now()) ? current : readOperatorSession(true);
    }
    if (navigator.locks) return navigator.locks.request('aetheria-operator-refresh', renew);
    return renew();
  })().finally(() => { pendingRefresh = undefined; });
  return pendingRefresh;
}

export function useAdminSession(): AdminSessionContextValue {
  const ctx = useContext(AdminSessionContext);
  if (!ctx) {
    throw new Error('useAdminSession must be used within AdminSessionProvider');
  }
  return ctx;
}

export function AdminSessionProvider({
  assetMode,
  children,
}: {
  assetMode: AdminAssetMode;
  children: ReactNode;
}) {
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [checking, setChecking] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [clock, setClock] = useState<number>(0);
  const [operationsTab, setOperationsTab] = useState<OperationsTabId>('overview');

  // Only the operations console renders live counters. Legacy sessions
  // retain the expiry clock on every route.
  const needsClock=(usePathname()==='/admin' && operationsTab==='overview') || Boolean(session && !session.refreshExpiresAt);
  useEffect(() => {
    if(!needsClock)return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [needsClock]);

  useEffect(() => {
    if (session && !session.refreshExpiresAt && clock >= Date.parse(session.idleExpiresAt)) {
      setSession(null);
      setNotice('Your session expired. Sign in again.');
    }
  }, [clock, session]);

  useEffect(() => {
    let active = true;
    renewOperatorSession()
      .then((current) => { if (active) setSession(current); })
      .catch(() => { if (active) setNotice('Sign-in is temporarily unavailable. Please try again.'); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session?.refreshExpiresAt) return;
    const current = session;
    let active = true;

    async function refreshIfDue() {
      if (!isDue(current, Date.now())) return;
      try {
        const renewed = await renewOperatorSession();
        if (!active) return;
        setSession((previous) => (previous === current ? renewed : previous));
        if (!renewed) setNotice('Your session expired. Sign in again.');
      } catch {
        // Keep any unsaved work visible and retry after a temporary outage.
      }
    }

    const timer = setInterval(refreshIfDue, 60_000);
    document.addEventListener('visibilitychange', refreshIfDue);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDue);
    };
  }, [session]);

  const request = useCallback(
    async <T = unknown,>(action: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
      let current = session;
      if (current && isDue(current, Date.now())) {
        current = await renewOperatorSession();
        setSession(current);
        if (!current) throw Error('Your session expired. Sign in again.');
      }

      const send = (operator: OperatorSession | null) => fetch(`/api/admin/${action}`, {
        signal,
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(operator ? { 'x-csrf-token': operator.csrfToken } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      let response = await send(current);
      if (response.status === 401 && current?.refreshExpiresAt && body === undefined && !signal?.aborted) {
        await response.body?.cancel();
        current = await renewOperatorSession();
        setSession(current);
        if (!current) throw Error('Your session expired. Sign in again.');
        response = await send(current);
      }
      const value = (await response.json()) as { error?: { message?: unknown } };
      if (!response.ok && action.startsWith('gameplay-config')) {
        throw Error(
          typeof value?.error?.message === 'string'
            ? value.error.message
            : 'Gameplay configuration request failed.',
        );
      }
      if (response.status === 401) {
        setSession(null);
        throw Error(
          action === 'login'
            ? 'Password or authenticator code was not accepted.'
            : 'Your session expired. Sign in again.',
        );
      }
      if (response.status === 403) {
        setOperationsTab('security');
        setNotice('Verify your password and authenticator to continue.');
        throw Error('Verify your password and authenticator to continue.');
      }
      if (response.status === 409) {
        throw Error(
          action.startsWith('runtime-')
            ? 'Runtime or release changed. Refresh before another command.'
            : action.startsWith('event-')
              ? 'Event changed. Refresh the calendar before another command.'
              : 'Account changed. Refresh before another command.',
        );
      }
      if (response.status === 404) {
        throw Error(
          action.startsWith('runtime-')
            ? 'Versioned runtime controls unavailable.'
            : action.startsWith('event-')
              ? 'Event or organizer unavailable.'
              : 'Account unavailable.',
        );
      }
      if (!response.ok) {
        throw Error(
          response.status === 429
            ? 'Please wait a minute before trying again.'
            : 'The operator service is unavailable. Please try again.',
        );
      }
      return value as T;
    },
    [session],
  );

  const refreshSession = useCallback(async (): Promise<OperatorSession | null> => {
    const current = OperatorSessionSchema.parse(await request('session'));
    setSession(current);
    return current;
  }, [request]);

  const authenticate = useCallback(
    async (event: FormEvent<HTMLFormElement>, step = false): Promise<void> => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      setBusy(true);
      setNotice('');
      try {
        const value = await request(step ? 'step-up' : 'login', {
          password: String(data.get('password')),
          code: String(data.get('code')),
        });
        setSession(OperatorSessionSchema.parse(value));
        setNotice(step ? 'Verification refreshed.' : 'Signed in.');
        if (!step) setOperationsTab('overview');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Sign-in unavailable.');
      } finally {
        form.reset();
        setBusy(false);
      }
    },
    [request],
  );

  const revoke = useCallback(
    async (all = false): Promise<void> => {
      setBusy(true);
      setNotice('');
      try {
        await request(all ? 'revoke-all' : 'logout', {});
        setSession(null);
        setNotice(all ? 'All sessions revoked.' : 'Signed out.');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setBusy(false);
      }
    },
    [request],
  );

  return (
    <AdminSessionContext.Provider
      value={{
        assetMode,
        session,
        checking,
        busy,
        notice,
        setNotice,
        clock,
        operationsTab,
        setOperationsTab,
        authenticate,
        revoke,
        request,
        refreshSession,
      }}
    >
      {children}
    </AdminSessionContext.Provider>
  );
}
