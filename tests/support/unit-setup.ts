import { expect } from 'vitest';

// The root unit project also collects Pokiwar specs outside the app's Vite
// config. Install the same test catalog before any game modules are imported.
const spec = expect.getState().testPath?.replaceAll('\\', '/');
if (spec?.includes('/apps/pokiwar-web/')) {
  await import('../../apps/pokiwar-web/src/test-setup');
}
