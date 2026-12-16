'use client';

interface IconProps {
  className?: string;
}

export function CrestIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.5L15.2 8.2L21.5 9.5L16.9 14L17.9 20.5L12 17.4L6.1 20.5L7.1 14L2.5 9.5L8.8 8.2L12 2.5Z" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
}

export function ControlTowerIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <rect x="3.5" y="4" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="4" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="6.5" rx="1.5" />
    </svg>
  );
}

export function AssetsVaultIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z" />
      <path d="M12 12L20 7.5M12 12V21M12 12L4 7.5" />
    </svg>
  );
}

export function PetForgeIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3C13.5 7 16.8 9.5 20.5 11C16.8 12.5 13.5 15 12 19C10.5 15 7.2 12.5 3.5 11C7.2 9.5 10.5 7 12 3Z" />
      <circle cx="18.5" cy="5.5" r="1.4" />
    </svg>
  );
}

export function ShieldIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3L19 6V11.5C19 16.2 16 19.7 12 21C8 19.7 5 16.2 5 11.5V6L12 3Z" />
      <path d="M9.5 12L11.2 13.8L14.8 9.8" />
    </svg>
  );
}

export function SidebarCollapseIcon({ className, collapsed }: IconProps & { collapsed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className={className}
    >
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5V19.5" />
      {collapsed ? <path d="M13 9.5L15.8 12L13 14.5" /> : <path d="M15.8 9.5L13 12L15.8 14.5" />}
    </svg>
  );
}

export function MenuBurgerIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 7H20M4 12H20M4 17H20" />
    </svg>
  );
}

const glyphs = {
  system: 'M2 12h5l3-8 4 16 3-8h5',
  audit: 'M4 10a8 8 0 1 1 1 7M4 5v5h5M12 7v5l3 2',
  accounts:
    'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4a3 3 0 0 1 0 6M18 14q3 1 3 5',
  events: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2',
  gameplay: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z',
  runtime: 'M3 4h18v13H3zM8 21h8M12 17v4M7 9l2 2-2 2M12 13h4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  logout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20 15a9 9 0 0 1-11-11A9.2 9.2 0 1 0 20 15Z',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3',
  down: 'm6 9 6 6 6-6',
};

export function DockIcon({ name }: { name: keyof typeof glyphs | 'overview' | 'security' }) {
  if (name === 'overview') return <ControlTowerIcon className="nav-icon" />;
  if (name === 'security') return <ShieldIcon className="nav-icon" />;
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyphs[name]} />
    </svg>
  );
}
