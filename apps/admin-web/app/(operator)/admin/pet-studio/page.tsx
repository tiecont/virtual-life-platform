import Link from 'next/link';
import PetReview from '../../../../features/assets/modules/pet-studio/presentation/pet-review';
import PetStudio from '../../../../features/assets/modules/pet-studio/presentation/pet-studio';
import OriginalLibrary from '../../../../features/assets/modules/pet-studio/presentation/components/original-library';
import styles from '../../../../features/assets/modules/pet-studio/presentation/pet-review.module.css';
import { getAdminAssetMode } from '../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default async function AdminPetStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string; tab?: string }>;
}) {
  const { key, tab } = await searchParams;
  const mode = getAdminAssetMode(process.env);
  const original = mode === 'local' && tab === 'original';
  const review = tab === 'review';
  return (
    <>
      <nav className={styles.navigation} aria-label="Thư viện Pet Studio">
        <Link href="/admin/pet-studio" aria-current={original || review ? undefined : 'page'}>
          Production
        </Link>
        {mode === 'local' && (
          <Link href="/admin/pet-studio?tab=original" aria-current={original ? 'page' : undefined}>
            Original
          </Link>
        )}
        <Link href="/admin/pet-studio?tab=review" aria-current={review ? 'page' : undefined}>
          Duyệt Pet
        </Link>
      </nav>
      {review ? (
        <PetReview />
      ) : original ? (
        <OriginalLibrary />
      ) : (
        <PetStudio mode={mode} initialPetKey={key} />
      )}
    </>
  );
}
