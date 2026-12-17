'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { OperatorSessionSchema, type OperatorSession } from '@aetheria/contracts';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import { clearAdminCache } from './admin-query-cache';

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
  operationsTab: OperationsTabId;
  setOperationsTab: (tab: OperationsTabId) => void;
  stepUpOpen: boolean;
  setStepUpOpen: (open: boolean) => void;
  authenticate: (event: FormEvent<HTMLFormElement>, step?: boolean) => Promise<void>;
  revoke: (all?: boolean) => Promise<void>;
  request: <T = unknown>(action: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
  adminFetch: (input: string, init?: RequestInit) => Promise<Response>;
  refreshSession: () => Promise<OperatorSession | null>;
  rotateSessionNow: () => Promise<OperatorSession | null>;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(null);
const REFRESH_WINDOW_MS = 30 * 60_000;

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

function renewOperatorSession(forceRotate = false): Promise<OperatorSession | null> {
  pendingRefresh ??= (async () => {
    async function renew() {
      if (forceRotate) return readOperatorSession(true);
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
  const [session, setSessionState] = useState<OperatorSession | null>(null);
  const sessionRef = useRef<OperatorSession | null>(null);
  const setSession = useCallback(
    (
      next:
        | OperatorSession
        | null
        | ((prev: OperatorSession | null) => OperatorSession | null),
    ) => {
      setSessionState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        sessionRef.current = resolved;
        if (resolved === null) clearAdminCache();
        return resolved;
      });
    },
    [],
  );
  const [checking, setChecking] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [clock, setClock] = useState<number>(0);
  const [operationsTab, setOperationsTab] = useState<OperationsTabId>('overview');
  const [stepUpOpen, setStepUpOpen] = useState<boolean>(false);

  // Legacy sessions retain the expiry check on every route.
  const needsClock = Boolean(session && !session.refreshExpiresAt);
  useEffect(() => {
    if (!needsClock) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [needsClock]);

  useEffect(() => {
    if (session && !session.refreshExpiresAt && clock >= Date.parse(session.idleExpiresAt)) {
      setSession(null);
      setNotice('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
    }
  }, [clock, session, setSession]);

  useEffect(() => {
    let active = true;
    renewOperatorSession()
      .then((current) => {
        if (active) setSession(current);
      })
      .catch(() => {
        if (active) setNotice('Không thể kết nối dịch vụ xác thực quản trị. Vui lòng thử lại.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [setSession]);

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
        if (!renewed) setNotice('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
      } catch {
        // Keep any unsaved work visible and retry after a temporary outage.
      }
    }

    const timer = setInterval(refreshIfDue, 60_000);
    document.addEventListener('visibilitychange', refreshIfDue);
    window.addEventListener('focus', refreshIfDue);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDue);
      window.removeEventListener('focus', refreshIfDue);
    };
  }, [session, setSession]);

  const adminFetch = useCallback(
    async (input: string, init?: RequestInit): Promise<Response> => {
      if (pendingRefresh) {
        const refreshed = await pendingRefresh.catch(() => sessionRef.current);
        if (refreshed) setSession(refreshed);
      }
      let current = sessionRef.current;
      if (current && isDue(current, Date.now())) {
        try {
          const renewed = await renewOperatorSession();
          setSession(renewed);
          current = renewed;
        } catch {
          // Proceed with current session and let response status decide.
        }
      }

      const method = (init?.method ?? 'GET').toUpperCase();
      const mutating = method !== 'GET' && method !== 'HEAD';
      const send = (operator: OperatorSession | null) => {
        const headers = new Headers(init?.headers);
        if (mutating && operator?.csrfToken) {
          headers.set('x-csrf-token', operator.csrfToken);
        }
        return fetch(input, {
          ...init,
          credentials: 'same-origin',
          cache: init?.cache ?? 'no-store',
          headers,
        });
      };

      let response = await send(current);
      if (response.status === 401 && !init?.signal?.aborted) {
        await response.body?.cancel().catch(() => undefined);
        try {
          const renewed = await renewOperatorSession();
          setSession(renewed);
          if (renewed) {
            response = await send(renewed);
          } else {
            setNotice('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
            return response;
          }
        } catch {
          return response;
        }
      }
      if (response.status === 401 && !init?.signal?.aborted) {
        setSession(null);
        setNotice('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
      } else if (response.status === 403 && !init?.signal?.aborted) {
        const clone = response.clone();
        const body = (await clone.json().catch(() => null)) as {
          error?: { message?: string };
          message?: string;
        } | null;
        const msg = String(body?.error?.message ?? body?.message ?? '');
        if (msg.includes('Fresh operator authentication')) {
          setStepUpOpen(true);
        }
      }
      return response;
    },
    [setSession],
  );

  const request = useCallback(
    async <T = unknown,>(action: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
      const skipAutoRefresh = ['login', 'refresh', 'recover'].includes(action);
      let current = sessionRef.current;
      if (!skipAutoRefresh && current && isDue(current, Date.now())) {
        current = await renewOperatorSession();
        setSession(current);
        if (!current) throw Error('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
      }

      const send = (operator: OperatorSession | null) =>
        fetch(`/api/admin/${action}`, {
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
      if (response.status === 401 && !skipAutoRefresh && !signal?.aborted) {
        await response.body?.cancel().catch(() => undefined);
        current = await renewOperatorSession();
        setSession(current);
        if (!current) throw Error('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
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
        if (action !== 'login') setSession(null);
        throw Error(
          action === 'login'
            ? 'Mật khẩu hoặc mã xác thực không chính xác.'
            : 'Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.',
        );
      }
      if (response.status === 403) {
        setStepUpOpen(true);
        setNotice('Thao tác bảo mật này yêu cầu xác thực lại bằng mật khẩu & mã 2FA.');
        throw Error('Cần xác thực lại mật khẩu và mã 2FA để tiếp tục.');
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
            ? 'Vui lòng chờ một lát trước khi thử lại.'
            : 'Dịch vụ quản trị đang tạm gián đoạn. Vui lòng thử lại.',
        );
      }
      return value as T;
    },
    [setSession],
  );

  const refreshSession = useCallback(async (): Promise<OperatorSession | null> => {
    const current = OperatorSessionSchema.parse(await request('session'));
    setSession(current);
    return current;
  }, [request, setSession]);

  const rotateSessionNow = useCallback(async (): Promise<OperatorSession | null> => {
    setBusy(true);
    try {
      const renewed = await renewOperatorSession(true);
      setSession(renewed);
      setNotice(
        renewed
          ? 'Đã gia hạn phiên quản trị (Access 24h · Refresh 30 ngày).'
          : 'Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.',
      );
      return renewed;
    } catch {
      setNotice('Không thể gia hạn phiên lúc này. Vui lòng thử lại.');
      return sessionRef.current;
    } finally {
      setBusy(false);
    }
  }, [setSession]);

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
        setStepUpOpen(false);
        setNotice(step ? 'Đã làm mới xác thực bảo mật.' : 'Đăng nhập quản trị thành công.');
        if (!step) setOperationsTab('overview');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Không thể xác thực lúc này.');
      } finally {
        form.reset();
        setBusy(false);
      }
    },
    [request, setSession],
  );

  const revoke = useCallback(
    async (all = false): Promise<void> => {
      setBusy(true);
      setNotice('');
      try {
        await request(all ? 'revoke-all' : 'logout', {});
        setSession(null);
        setStepUpOpen(false);
        setNotice(all ? 'Đã thu hồi toàn bộ phiên đăng nhập.' : 'Đã đăng xuất.');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Vui lòng thử lại.');
      } finally {
        setBusy(false);
      }
    },
    [request, setSession],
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
        operationsTab,
        setOperationsTab,
        stepUpOpen,
        setStepUpOpen,
        authenticate,
        revoke,
        request,
        adminFetch,
        refreshSession,
        rotateSessionNow,
      }}
    >
      {children}
    </AdminSessionContext.Provider>
  );
}
