'use client';

interface IconProps {
  className?: string;
}

export function CrestIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="M12 2.5L15.2 8.2L21.5 9.5L16.9 14L17.9 20.5L12 17.4L6.1 20.5L7.1 14L2.5 9.5L8.8 8.2L12 2.5Z" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
}

export function ControlTowerIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <rect x="3.5" y="4" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="4" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="6.5" rx="1.5" />
    </svg>
  );
}

export function AssetsVaultIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z" />
      <path d="M12 12L20 7.5M12 12V21M12 12L4 7.5" />
    </svg>
  );
}

export function PetForgeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="M12 3C13.5 7 16.8 9.5 20.5 11C16.8 12.5 13.5 15 12 19C10.5 15 7.2 12.5 3.5 11C7.2 9.5 10.5 7 12 3Z" />
      <circle cx="18.5" cy="5.5" r="1.4" />
    </svg>
  );
}

export function ShieldIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="M12 3L19 6V11.5C19 16.2 16 19.7 12 21C8 19.7 5 16.2 5 11.5V6L12 3Z" />
      <path d="M9.5 12L11.2 13.8L14.8 9.8" />
    </svg>
  );
}

export function SidebarCollapseIcon({ className, collapsed }: IconProps & { collapsed: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5V19.5" />
      {collapsed ? <path d="M13 9.5L15.8 12L13 14.5" /> : <path d="M15.8 9.5L13 12L15.8 14.5" />}
    </svg>
  );
}

export function MenuBurgerIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" className={className}>
      <path d="M4 7H20M4 12H20M4 17H20" />
    </svg>
  );
}
