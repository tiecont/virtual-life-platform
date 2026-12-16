'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import {
  AssetsVaultIcon,
  ControlTowerIcon,
  CrestIcon,
  MenuBurgerIcon,
  PetForgeIcon,
  ShieldIcon,
  SidebarCollapseIcon,
} from './admin-icons';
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

function WorkspaceIcon({ href }: { href: string }) {
  if (href === '/admin/assets') return <AssetsVaultIcon className="nav-icon" />;
  if (href === '/admin/pet-studio' || href === '/admin/pokiwar') return <PetForgeIcon className="nav-icon" />;
  return <ControlTowerIcon className="nav-icon" />;
}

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
    authenticate,
    revoke,
  } = useAdminSession();

  const [preference, setSidebarCollapsed] = useState<boolean>();
  const sidebarCollapsed = preference ?? pathname === '/admin/pokiwar';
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

  const isConsoleHome = pathname === '/admin';
  const currentWorkspace =
    WORKSPACE_LINKS.find((item) =>
      item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href),
    ) ?? WORKSPACE_LINKS[0];

  function handleSelectOperationTab(tabId: OperationsTabId): void {
    setOperationsTab(tabId);
    setNotice('');
    if (!isConsoleHome) {
      router.push('/admin');
    }
  }

  return (
    <div
      className={`admin-frame ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${
        mobileNavCollapsed ? 'mobile-nav-collapsed' : ''
      }`}
    >
      <aside className="admin-sidebar" aria-label="Admin Navigation">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            <CrestIcon className="brand-crest-svg" />
          </span>
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-title">AETHERIA</span>
            <span className="brand-subtitle">Pokiwar Admin · Sanctuary</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            aria-label={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          >
            <SidebarCollapseIcon className="nav-icon" collapsed={sidebarCollapsed} />
          </button>
        </div>

        <div className="sidebar-section">
          <p className="eyebrow sidebar-label">Admin Suites</p>
          <nav className="sidebar-nav" aria-label="Primary Admin Navigation">
            {WORKSPACE_LINKS.map((item) => {
              const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  title={item.label + ' · ' + item.sub}
                  aria-label={item.label}
                  onClick={() => setMobileNavCollapsed(true)}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`sidebar-link ${active ? 'active' : ''}`}
                >
                  <WorkspaceIcon href={item.href} />
                  <span className="sidebar-link-text">
                    <span className="sidebar-link-title">{item.label}</span>
                    <span className="sidebar-link-sub">{item.sub}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {session ? (
          <div className="sidebar-section">
            <p className="eyebrow sidebar-label">Operator console</p>
            <nav className="sidebar-ops-nav" aria-label="Operations">
              {OPERATIONS_TABS.map(([id, label]) => {
                const active = isConsoleHome && operationsTab === id;
                return (
                  <button
                    type="button"
                    key={id}
                    aria-current={active ? 'page' : undefined}
                    className={active ? 'active' : undefined}
                    onClick={() => handleSelectOperationTab(id)}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>
        ) : null}

        <div className="sidebar-footer">
          <div className="sidebar-badges">
            <span className={`sop-mode-badge ${assetMode === 'production' ? 'prod' : 'local'}`}>
              {assetMode === 'production' ? 'PRODUCTION' : 'LOCAL DEV'}
            </span>
            <span className={`auth-pill ${session ? 'verified' : 'locked'}`}>
              <ShieldIcon className="auth-pill-icon" />
              <span>{checking ? 'Checking…' : session ? 'Signed in' : 'Sign in required'}</span>
            </span>
          </div>
          {session ? (
            <button
              type="button"
              className="text-button sidebar-signout"
              onClick={() => void revoke()}
              disabled={busy}
            >
              Sign out
            </button>
          ) : null}
        </div>
      </aside>

      <main className="admin-main console">
        <header className="admin-topbar">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileNavCollapsed ? 'Mở menu điều hướng Admin' : 'Thu gọn menu điều hướng Admin'}
            aria-expanded={!mobileNavCollapsed}
            onClick={() => setMobileNavCollapsed((v) => !v)}
          >
            <MenuBurgerIcon className="nav-icon" />
          </button>
          <div className="topbar-heading">
            <span className="eyebrow">Aetheria · Light Sanctuary</span>
            <strong className="topbar-title">{currentWorkspace.label}</strong>
          </div>
          {session && (
            <button type="button" className="quick-find" onClick={launch}>
              Tìm nhanh <kbd>Ctrl K</kbd>
            </button>
          )}
          <div className="topbar-meta">
            <span className={`sop-mode-badge ${assetMode === 'production' ? 'prod' : 'local'}`}>
              {assetMode === 'production' ? 'PRODUCTION CONTROL TOWER' : 'LOCAL STUDIO MODE'}
            </span>
            <span className="private-label">{session ? 'Operator MFA Verified' : 'Private access'}</span>
          </div>
        </header>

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
            {WORKSPACE_LINKS.filter((item) => matches(item.label + ' ' + item.sub)).map((item) => (
              <button
                key={item.href}
                onClick={() => {
                  palette.current?.close();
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
            <p>↑ ↓ Di chuyển　 Enter Mở　 Esc Đóng</p>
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

        <footer>Aetheria: SoulBound · Unified Operator Sanctuary ({assetMode})</footer>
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
