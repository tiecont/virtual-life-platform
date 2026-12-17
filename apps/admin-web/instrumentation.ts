const DEV_WARM_ROUTES = [
  '/admin',
  '/admin/assets',
  '/admin/pokiwar',
  '/admin/pet-studio',
  '/admin/assets/flow-library',
  '/api/admin/pokiwar',
  '/api/admin/assets/local-overview',
  '/api/admin/assets/registries',
  '/api/admin/pet-review',
  '/api/admin/pet-studio/original',
  '/api/admin/assets/flow-library',
];

let warmed = false;

export async function register() {
  if (
    warmed ||
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NODE_ENV !== 'development' ||
    process.env.CI === 'true' ||
    process.env.ADMIN_PREWARM === '0'
  ) {
    return;
  }
  warmed = true;
  const port = process.env.PORT || '3400';
  const base = `http://127.0.0.1:${port}`;
  const timer = setTimeout(() => {
    void (async () => {
      // Compile workspace pages and API handlers sequentially once after boot
      // so the first operator click never waits on Webpack on-demand compilation.
      for (const route of DEV_WARM_ROUTES) {
        try {
          const res = await fetch(`${base}${route}`, {
            cache: 'no-store',
            redirect: 'manual',
            signal: AbortSignal.timeout(15_000),
          });
          await res.body?.cancel();
        } catch {
          // Best-effort warm-up only; ignore transient startup errors.
        }
      }
    })();
  }, 1500);
  timer.unref?.();
}
