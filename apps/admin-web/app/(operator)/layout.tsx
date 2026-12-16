import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@aetheria/ui/tokens.css';
import '@aetheria/ui/components.css';
import './styles.css';
import './workspace.css';
import AdminShell from '../../features/operations/modules/shell/presentation/admin-shell';
import { getAdminAssetMode } from '../../server/asset-mode';

export const metadata: Metadata = {
  title: 'Aetheria: SoulBound · Operations',
  description: 'Unified operator sanctuary',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default function OperatorLayout({ children }: { children: ReactNode }) {
  const mode = getAdminAssetMode(process.env);
  return (
    <div className="operator-shell" lang="en">
      <AdminShell assetMode={mode}>{children}</AdminShell>
    </div>
  );
}
