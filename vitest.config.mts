import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { projects: [
  {test:{name:'mobile-policy',include:['tests/integration/native-account-deletion.test.ts','tests/integration/native-safety.test.ts'],environment:'node',testTimeout:15000,hookTimeout:15000,fileParallelism:false}},
  {test:{name:'native-auth',include:['apps/platform-api/src/features/identity/modules/native-auth/infrastructure/native-crypto.unit.test.ts','packages/contracts/test/native-auth.test.ts','tests/integration/native-auth.test.ts','tests/integration/native-auth-socket.test.ts'],environment:'node',testTimeout:15000,hookTimeout:15000,fileParallelism:false}},
  { test: { name: 'admission', include: ['packages/contracts/test/admission.test.ts','apps/platform-api/src/features/admission/modules/allocation/domain/model.unit.test.ts','tests/integration/admission.test.ts','tests/integration/admission-ux.test.ts','apps/platform-api/src/features/admission/modules/allocation/infrastructure/store.unit.test.ts','packages/game-client/test/queue.test.ts'],environment:'node',testTimeout:15000,hookTimeout:15000,fileParallelism:false } },
  { test: { name: 'admission-contract', include: ['packages/contracts/test/admission.test.ts','apps/platform-api/src/features/admission/modules/allocation/domain/model.unit.test.ts'], environment:'node' } },
  { test: { name: 'unit', setupFiles: ['tests/support/unit-setup.ts'], include: ['apps/**/*.unit.test.ts', 'packages/**/*.test.ts','tests/games/**/*.unit.test.ts'], environment: 'node', maxWorkers: 4 } },
  { test: { name: 'integration', include: ['tests/integration/**/*.test.ts','tests/games/**/*.integration.test.ts'], environment: 'node', testTimeout: 15000, hookTimeout: 15000, fileParallelism: true, maxWorkers: 4 } },
  { test: { name: 'admin', include: ['apps/admin-web/server/system-observations.unit.test.ts','apps/admin-web/server/observations.unit.test.ts','apps/platform-api/src/features/identity/modules/operators/infrastructure/operator-crypto.unit.test.ts','apps/admin-web/server/proxy.unit.test.ts','tests/integration/operator-identity.test.ts','tests/integration/operator-account-controls.test.ts','tests/integration/privacy-requests.test.ts','tests/integration/operator-events.test.ts','tests/integration/operator-runtime.test.ts','tests/integration/private-art-intake.test.ts','tests/integration/admin-proxy.test.ts'], environment:'node', testTimeout:15000,hookTimeout:15000,fileParallelism:false } },
  { test: { name: 'observability', include: ['apps/platform-api/src/features/operations/modules/observability/infrastructure/telemetry.unit.test.ts','apps/platform-api/src/features/operations/modules/observability/application/observation.unit.test.ts','tests/integration/telemetry.test.ts'], environment:'node',testTimeout:15000,hookTimeout:15000,fileParallelism:false } },
  { test: { name: 'worker', include: [
    'apps/platform-api/src/shared/config/worker.unit.test.ts', 'apps/platform-api/src/features/operations/modules/lifecycle/application/runtime-lifecycle.unit.test.ts',
    'tests/integration/durable-worker.test.ts', 'tests/integration/hospitality.test.ts', 'tests/integration/focus.test.ts',
  ], environment: 'node', testTimeout: 15000, hookTimeout: 15000, fileParallelism: false } },
  { test: { name: 'runtime-faults', include: [
    'apps/platform-api/src/features/operations/modules/lifecycle/application/runtime-lifecycle.unit.test.ts',
    'tests/integration/runtime-drain.test.ts', 'tests/integration/runtime-main.test.ts', 'tests/integration/room-owner.test.ts',
    'tests/integration/readiness.test.ts', 'tests/integration/hospitality.test.ts',
    'packages/world-sdk/test/room-sync.test.ts',
  ], environment: 'node', testTimeout: 15000, hookTimeout: 15000, fileParallelism: false } },
  // Focused replay/concurrency suite; every integration file also stays in the complete gate.
  { test: { name: 'protocol', include: [
    'packages/contracts/test/protocol.test.ts',
    'packages/contracts/test/compatibility.test.ts', 'packages/world-sdk/test/client-compatibility.test.ts', 'packages/world-sdk/test/room-sync.test.ts',
    'tests/integration/client-compatibility.test.ts',
    'tests/integration/rooms.test.ts', 'tests/integration/room-owner.test.ts',
    'tests/integration/room-network-races.test.ts', 'tests/integration/travel.test.ts',
    'tests/integration/hospitality.test.ts',
  ], environment: 'node', testTimeout: 15000, hookTimeout: 15000, fileParallelism: false } },
  // These same files remain in the normal integration gate;the focused lane does not replace it.
  { test: { name: 'security', include: [
    'tests/integration/avatar-parts.test.ts',
    'tests/integration/native-safety.test.ts',
    'tests/integration/native-account-deletion.test.ts',
    'tests/integration/native-auth.test.ts','tests/integration/native-auth-socket.test.ts',
    'tests/integration/operator-identity.test.ts','tests/integration/operator-account-controls.test.ts','tests/integration/privacy-requests.test.ts','tests/integration/operator-events.test.ts','tests/integration/operator-runtime.test.ts','tests/integration/private-art-intake.test.ts',
    'tests/integration/security-network.test.ts','tests/integration/identity.test.ts','tests/integration/identity-socket.test.ts',
    'tests/integration/rooms.test.ts','tests/integration/social.test.ts','tests/integration/reports.test.ts',
    'tests/integration/sanctions.test.ts','tests/integration/travel.test.ts','tests/integration/dating-adversarial.test.ts',
    'tests/integration/release-policy.test.ts',
  ], environment: 'node', testTimeout: 15000, hookTimeout: 15000, fileParallelism: false } },
] } });
