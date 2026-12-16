'use client';

import { usePathname } from 'next/navigation';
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
const STUDIO_REFRESH_WINDOW_MS = 5 * 60_000;
const STUDIO_REFRESH_INTERVAL_MS = 60_000;

function isLoopback() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}

async function readOperatorSession(signal: AbortSignal): Promise<OperatorSession | null> {
  const response = await fetch('/api/admin/session', {
    cache: 'no-store',
    credentials: 'same-origin',
    signal,
  });
  if (response.status === 401) return null;
  if (!response.ok) throw Error('Operator session unavailable.');
  return OperatorSessionSchema.parse(await response.json());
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
  const pathname = usePathname();
  const isLocalStudio = assetMode === 'local' && pathname === '/admin/pet-studio';
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [checking, setChecking] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [clock, setClock] = useState<number>(0);
  const [operationsTab, setOperationsTab] = useState<OperationsTabId>('overview');

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const keepAlive = isLocalStudio && isLoopback();
    if (
      session &&
      clock &&
      (clock >= Date.parse(session.expiresAt) || (!keepAlive && clock >= Date.parse(session.idleExpiresAt)))
    ) {
      setSession(null);
      setNotice('Your session expired. Sign in again.');
    }
  }, [clock, isLocalStudio, session]);

  useEffect(() => {
    const controller = new AbortController();
    readOperatorSession(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setSession(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('Sign-in is temporarily unavailable. Please try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!session || !isLocalStudio || !isLoopback()) return;
    const idleExpiry = Date.parse(session.idleExpiresAt);
    // The idle window cannot extend beyond the absolute lifetime.
    if (idleExpiry >= Date.parse(session.expiresAt)) return;

    // The operator can be working in Flow while this local tab is in the background.
    // The server still enforces absolute expiry, revocation, and fresh MFA for protected writes.
    const controller = new AbortController();
    let nextAttempt = idleExpiry - STUDIO_REFRESH_WINDOW_MS;
    let pending = false;

    async function renew() {
      const now = Date.now();
      if (pending || now < nextAttempt) return;
      pending = true;
      nextAttempt = now + STUDIO_REFRESH_INTERVAL_MS;
      try {
        const current = await readOperatorSession(controller.signal);
        if (controller.signal.aborted) return;
        setSession((previous) => (previous === session ? current : previous));
        if (!current) setNotice('Your session expired. Sign in again.');
      } catch {
        // Preserve the draft during a transient failure. Retrying never replays a write.
      } finally {
        pending = false;
      }
    }

    const timer = setInterval(renew, STUDIO_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', renew);
    void renew();
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    };
  }, [isLocalStudio, session]);

  const request = useCallback(
    async <T = unknown,>(action: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
      const response = await fetch(`/api/admin/${action}`, {
        signal,
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(session ? { 'x-csrf-token': session.csrfToken } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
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
