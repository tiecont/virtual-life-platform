'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import type { AdminAssetMode } from '../../../../../server/asset-mode';
import OriginalLibrary from './components/original-library';
import PetReview from './pet-review';
import styles from './pet-review.module.css';
import PetStudio from './pet-studio';

export type PetStudioTab = 'production' | 'original' | 'review';

function normalizeTab(raw: string | null | undefined, mode: AdminAssetMode): PetStudioTab {
  if (raw === 'review') return 'review';
  if (raw === 'original' && mode === 'local') return 'original';
  return 'production';
}

function tabHref(tab: PetStudioTab, initialPetKey?: string): string {
  if (tab === 'original') return '/admin/pet-studio?tab=original';
  if (tab === 'review') return '/admin/pet-studio?tab=review';
  return initialPetKey
    ? `/admin/pet-studio?key=${encodeURIComponent(initialPetKey)}`
    : '/admin/pet-studio';
}

export default function PetStudioTabs({
  mode,
  initialTab,
  initialPetKey,
}: {
  mode: AdminAssetMode;
  initialTab: PetStudioTab;
  initialPetKey?: string;
}) {
  const [activeTab, setActiveTab] = useState<PetStudioTab>(initialTab);
  const [mounted, setMounted] = useState<Record<PetStudioTab, boolean>>(() => ({
    production: initialTab === 'production',
    original: initialTab === 'original',
    review: initialTab === 'review',
  }));

  useEffect(() => {
    setActiveTab(initialTab);
    setMounted((prev) => (prev[initialTab] ? prev : { ...prev, [initialTab]: true }));
  }, [initialTab]);

  useEffect(() => {
    const onPopState = () => {
      const next = normalizeTab(new URLSearchParams(window.location.search).get('tab'), mode);
      setActiveTab(next);
      setMounted((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [mode]);

  function selectTab(next: PetStudioTab, event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    if (next === activeTab) return;
    setActiveTab(next);
    setMounted((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
    const nextUrl = tabHref(next, next === 'production' ? initialPetKey : undefined);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
  }

  return (
    <>
      <nav className={styles.navigation} aria-label="Thư viện Pet Studio">
        <a
          href={tabHref('production', initialPetKey)}
          aria-current={activeTab === 'production' ? 'page' : undefined}
          onClick={(e) => selectTab('production', e)}
        >
          Production
        </a>
        {mode === 'local' && (
          <a
            href={tabHref('original')}
            aria-current={activeTab === 'original' ? 'page' : undefined}
            onClick={(e) => selectTab('original', e)}
          >
            Original
          </a>
        )}
        <a
          href={tabHref('review')}
          aria-current={activeTab === 'review' ? 'page' : undefined}
          onClick={(e) => selectTab('review', e)}
        >
          Duyệt Pet
        </a>
      </nav>
      {mounted.production && (
        <div hidden={activeTab !== 'production'}>
          <PetStudio mode={mode} initialPetKey={initialPetKey} />
        </div>
      )}
      {mode === 'local' && mounted.original && (
        <div hidden={activeTab !== 'original'}>
          <OriginalLibrary />
        </div>
      )}
      {mounted.review && (
        <div hidden={activeTab !== 'review'}>
          <PetReview />
        </div>
      )}
    </>
  );
}
