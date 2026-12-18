'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import { CrestIcon, DockIcon, MenuBurgerIcon } from './admin-icons';
import { AdminSessionProvider, useAdminSession, type OperationsTabId } from './admin-session-context';

import { WORKSPACE_LINKS } from './workspaces';

const OPERATIONS_TABS: ReadonlyArray<readonly [OperationsTabId, string]> = [
  ['overview', 'Overview'],
  ['system', 'System & traffic'],
  ['audit', 'Audit trail'],
  ['accounts', 'Accounts'],
  ['events', 'Event calendar'],
  ['gameplay', 'Gameplay configuration'],
  ['runtime', 'Runtime controls'],
  ['security', 'Session & security'],
];

const colors = ['Iris', 'Ocean', 'Citrus', 'Rose'] as const;
type Color = (typeof colors)[number];

function AdminShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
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
    rotateSessionNow,
  } = useAdminSession();

  const stepUpDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    setNotice('');
  }, [pathname, setNotice]);
  useEffect(() => {
    const el = stepUpDialog.current;
    if (!el) return;
    if (stepUpOpen && !el.open) el.showModal();
    if (!stepUpOpen && el.open) el.close();
  }, [stepUpOpen]);

  const [color, choose] = useState<Color>('Iris');
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try {
      const preferred = localStorage.getItem('admin-palette');
      choose(colors.find((c) => c === preferred) ?? 'Iris');
      setDark(localStorage.getItem('admin-theme') === 'dark');
    } catch {
      /* Private browsing can disable storage. */
    }
  }, []);
  function personalize(next: Color, night: boolean) {
    const update = () => {
      choose(next);
      setDark(night);
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(update);
    } else update();
    try {
      localStorage.setItem('admin-palette', next);
      localStorage.setItem('admin-theme', night ? 'dark' : 'light');
    } catch {
      /* The current session still gets the selection. */
    }
  }
  const palette = useRef<HTMLDialogElement>(null);
  const [term, query] = useState('');
  const launch = () => {
    query('');
    palette.current?.showModal();
    palette.current?.querySelector('input')?.focus();
  };
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        launch();
      }
    };
    document.addEventListener('keydown', open);
    return () => document.removeEventListener('keydown', open);
  }, []);
  const matches = (label: string) => label.toLowerCase().includes(term.trim().toLowerCase());
  const [mobileNavCollapsed, setMobileNavCollapsed] = useState(true);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const isConsoleHome = pathname === '/admin';
  const workspaces =
    assetMode === 'local'
      ? [...WORKSPACE_LINKS, { href: '/admin/assets/flow-library', label: 'Flow', sub: 'Thư viện ảnh' }]
      : WORKSPACE_LINKS;
  const currentWorkspace = workspaces
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + '/'))
    .at(-1);
  const activeHref = pendingHref ?? currentWorkspace?.href;

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  useEffect(() => {
    if (!session) {
      prefetchedRef.current.clear();
      return;
    }
    const routes =
      assetMode === 'local'
        ? [...WORKSPACE_LINKS.map((item) => item.href), '/admin/assets/flow-library']
        : WORKSPACE_LINKS.map((item) => item.href);
    const timer = window.setTimeout(() => {
      for (const href of routes) {
        if (href !== pathname && !prefetchedRef.current.has(href)) {
          prefetchedRef.current.add(href);
          router.prefetch(href);
        }
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [assetMode, pathname, router, session]);

  function warmRoute(href: string) {
    if (session && href !== pathname) {
      prefetchedRef.current.add(href);
      router.prefetch(href);
    }
  }
  function handleSelectOperationTab(tabId: OperationsTabId): void {
    setMobileNavCollapsed(true);
    setOperationsTab(tabId);
    setNotice('');
    if (!isConsoleHome) {
      setPendingHref('/admin');
      router.push('/admin');
    }
  }

  return (
    <div className="admin-frame" data-tone={color} data-dark={dark}>
      <div
        className="portal-nav-progress"
        data-active={Boolean(pendingHref && pendingHref !== pathname)}
        aria-hidden="true"
      />
      <header className="portal-header">
        <Link
          className="portal-brand capsule"
          href="/admin"
          onPointerEnter={() => warmRoute('/admin')}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0 && pathname !== '/admin') {
              setPendingHref('/admin');
            }
            setOperationsTab('overview');
          }}
        >
          <span>
            <CrestIcon className="nav-icon" />
          </span>
          Aetheria
        </Link>
        <button
          type="button"
          className="capsule portal-menu"
          aria-expanded={!mobileNavCollapsed}
          aria-label="Điều hướng"
          aria-controls="portal-nav"
          onClick={() => setMobileNavCollapsed(!mobileNavCollapsed)}
        >
          <MenuBurgerIcon className="nav-icon" />
        </button>
        <nav
          className="portal-links capsule"
          id="portal-nav"
          data-hidden={mobileNavCollapsed}
          aria-label="Primary Admin Navigation"
        >
          {workspaces.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onFocus={() => warmRoute(item.href)}
              onPointerEnter={() => warmRoute(item.href)}
              onClick={(e) => {
                setMobileNavCollapsed(true);
                if (item.href === '/admin') setOperationsTab('overview');
                if (
                  !e.metaKey &&
                  !e.ctrlKey &&
                  !e.shiftKey &&
                  !e.altKey &&
                  e.button === 0 &&
                  item.href !== pathname
                ) {
                  setPendingHref(item.href);
                }
              }}
              title={item.sub}
              aria-current={activeHref === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {session && (
          <div className="portal-actions capsule">
            <button type="button" onClick={launch} aria-label="Tìm nhanh" title="Tìm nhanh (Ctrl K)">
              <DockIcon name="search" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectOperationTab('audit')}
              aria-label="Xem nhật ký"
              title="Nhật ký"
            >
              <DockIcon name="audit" />
            </button>
            <button type="button" popoverTarget="portal-help" aria-label="Hướng dẫn" title="Hướng dẫn">
              <DockIcon name="info" />
            </button>
            <aside id="portal-help" popover="auto" className="portal-popup">
              <strong>Phím tắt</strong>
              <p>Ctrl / ⌘ K&#x3000;Tìm trang quản trị</p>
              <p>↑ ↓&#x3000;Chọn trang · Enter&#x3000;Mở</p>
              <p>Esc&#x3000;Đóng</p>
              <p>Trong Combat Studio, dùng Ctrl / ⌘ Z để hoàn tác. Thêm Shift để làm lại.</p>
            </aside>
          </div>
        )}
        <button
          type="button"
          className="portal-account capsule"
          data-production={assetMode === 'production'}
          disabled={!session}
          popoverTarget={session ? 'portal-session-menu' : undefined}
          title={
            session?.refreshExpiresAt
              ? `Phiên tự động làm mới · Access đến ${new Date(session.expiresAt).toLocaleString('vi-VN')}`
              : 'Cài đặt phiên'
          }
        >
          <DockIcon name="security" />
          <span>
            {session ? 'Operator' : 'Private'}
            <small>
              {assetMode === 'production'
                ? 'PRODUCTION'
                : session?.refreshExpiresAt
                  ? 'Local · Auto 24h/30d'
                  : 'Local Studio'}
            </small>
          </span>
          <DockIcon name="down" />
        </button>
        {session && (
          <aside id="portal-session-menu" popover="auto" className="portal-popup">
            <strong>Phiên quản trị đang hoạt động</strong>
            <p>
              Access đến:{' '}
              {new Date(session.expiresAt).toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            {session.refreshExpiresAt && (
              <p>
                Tự gia hạn đến:{' '}
                {new Date(session.refreshExpiresAt).toLocaleDateString('vi-VN')}
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                document.getElementById('portal-session-menu')?.hidePopover();
                void rotateSessionNow();
              }}
            >
              Gia hạn token ngay
            </button>
            <button
              type="button"
              onClick={() => {
                document.getElementById('portal-session-menu')?.hidePopover();
                handleSelectOperationTab('security');
              }}
            >
              Cài đặt bảo mật phiên
            </button>
          </aside>
        )}
      </header>
      <aside className="portal-rail" aria-label="Admin Navigation">
        <div className="capsule">
          <button
            aria-pressed={!dark}
            title="Giao diện sáng"
            aria-label="Giao diện sáng"
            onClick={() => personalize(color, false)}
          >
            <DockIcon name="sun" />
          </button>
          <button
            aria-pressed={dark}
            title="Giao diện tối"
            aria-label="Giao diện tối"
            onClick={() => personalize(color, true)}
          >
            <DockIcon name="moon" />
          </button>
        </div>
        <button className="capsule" popoverTarget="portal-colors" title="Bảng màu" aria-label="Bảng màu">
          <span className="spectrum" />
        </button>
        <div id="portal-colors" popover="auto" className="portal-popup">
          <strong>Bảng màu</strong>
          {colors.map((c) => (
            <button
              key={c}
              data-tone={c}
              aria-pressed={color === c}
              onClick={() => {
                document.getElementById('portal-colors')?.hidePopover();
                personalize(c, dark);
              }}
            >
              <span className="spectrum" />
              {c}
            </button>
          ))}
        </div>
        {session && (
          <>
            <nav className="capsule" aria-label="Operations">
              {OPERATIONS_TABS.map(([id, label]) => (
                <button
                  key={id}
                  aria-label={label}
                  title={label}
                  aria-current={isConsoleHome && operationsTab === id ? 'page' : undefined}
                  onClick={() => handleSelectOperationTab(id)}
                >
                  <DockIcon name={id} />
                </button>
              ))}
            </nav>
            <button
              className="capsule"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => void revoke()}
              disabled={busy}
            >
              <DockIcon name="logout" />
            </button>
          </>
        )}
      </aside>
      <main className="admin-main console">
        {session && (
          <dialog
            ref={palette}
            aria-label="Tìm nhanh"
            className="command-palette"
            onKeyDown={(e) => {
              const el = palette.current!;
              const items = Array.from(el.querySelectorAll<HTMLElement>('input,button'));
              const i = items.indexOf(document.activeElement as HTMLElement);
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                items[(i + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length]?.focus();
              }
              if (e.key === 'Enter' && i === 0) items[1]?.click();
            }}
          >
            <input
              type="search"
              placeholder="Tìm trang quản trị…"
              aria-label="Tìm trang quản trị"
              value={term}
              onChange={(e) => query(e.target.value)}
            />
            {workspaces
              .filter((item) => matches(item.label + ' ' + item.sub))
              .map((item) => (
                <button
                  key={item.href}
                  onFocus={() => warmRoute(item.href)}
                  onPointerEnter={() => warmRoute(item.href)}
                  onClick={() => {
                    palette.current?.close();
                    if (item.href === '/admin') setOperationsTab('overview');
                    setMobileNavCollapsed(true);
                    if (item.href !== pathname) setPendingHref(item.href);
                    router.push(item.href);
                  }}
                >
                  {item.label}
                  <small>{item.sub}</small>
                </button>
              ))}
            {OPERATIONS_TABS.filter(([, label]) => matches(label)).map(([id, label]) => (
              <button
                key={id}
                onClick={() => {
                  palette.current?.close();
                  handleSelectOperationTab(id);
                }}
              >
                {label}
                <small>Control Tower</small>
              </button>
            ))}
            <p>↑ ↓ Di chuyển&#x3000; Enter Mở&#x3000; Esc Đóng</p>
          </dialog>
        )}
        {session && stepUpOpen && (
          <dialog
            ref={stepUpDialog}
            aria-label="Xác thực bảo mật nâng cao"
            className="command-palette"
            onClose={() => setStepUpOpen(false)}
          >
            <strong>Xác thực bảo mật nâng cao</strong>
            <p className="muted">
              Thao tác bảo mật nhạy cảm yêu cầu nhập lại mật khẩu và mã 2FA. Dữ liệu đang làm việc của bạn vẫn được giữ nguyên.
            </p>
            <form method="post" action="/api/admin/step-up" onSubmit={(e) => void authenticate(e, true)}>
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
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
                <button className="aetheria-button" disabled={busy}>
                  {busy ? 'Đang xác thực…' : 'Xác thực'}
                </button>
                <button
                  type="button"
                  className="aetheria-button secondary"
                  onClick={() => setStepUpOpen(false)}
                >
                  Đóng
                </button>
              </div>
            </form>
          </dialog>
        )}
        <div className="notice" hidden={!checking && !notice} role="status" aria-live="polite">
          {checking ? 'Checking your session…' : notice}
        </div>

        {!checking && !session ? (
          <section className="sign-in aetheria-card">
            <p className="eyebrow">Operator access</p>
            <h1>
              A quiet place to keep
              <br />
              the city running.
            </h1>
            <p className="muted">
              Sign in with your operator password and authenticator to access Control Tower, Universal Asset
              Manager, and Pet Studio.
            </p>
            <form method="post" action="/api/admin/login" onSubmit={(e) => void authenticate(e)}>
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
              <button className="aetheria-button" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <p className="small muted">Need help signing in? Use your saved operator recovery procedure.</p>
          </section>
        ) : session ? (
          <div className="content">{children}</div>
        ) : null}

        <footer>Aetheria · Pokiwar Admin ({assetMode})</footer>
      </main>
    </div>
  );
}

export default function AdminShell({
  assetMode,
  children,
}: {
  assetMode: AdminAssetMode;
  children: ReactNode;
}) {
  return (
    <AdminSessionProvider assetMode={assetMode}>
      <AdminShellFrame>{children}</AdminShellFrame>
    </AdminSessionProvider>
  );
}
