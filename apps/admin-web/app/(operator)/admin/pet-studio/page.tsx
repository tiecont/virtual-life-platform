import Link from 'next/link';
import PetReview from '../../../../features/assets/modules/pet-studio/presentation/pet-review';
import PetStudio from '../../../../features/assets/modules/pet-studio/presentation/pet-studio';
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
  const review = tab === 'review';
  return (
    <>
      <nav className={styles.navigation} aria-label="Thư viện Pet Studio">
        <Link href="/admin/pet-studio" aria-current={review ? undefined : 'page'}>
          Production
        </Link>
        <Link href="/admin/pet-studio?tab=review" aria-current={review ? 'page' : undefined}>
          Duyệt Pet
        </Link>
      </nav>
      {review ? (
        <PetReview />
      ) : (
        <PetStudio mode={mode} initialPetKey={key} />
      )}
    </>
  );
}
