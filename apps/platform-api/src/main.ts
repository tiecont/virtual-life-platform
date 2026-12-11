import { Pool } from 'pg';
import { readConfig } from './shared/config/environment';
import { createApp } from './app';
import { createRedisAdapter, readRedisConfig } from './shared/config/redis';
import { RuntimeLifecycle } from './features/operations/modules/lifecycle/application/runtime-lifecycle';
async function main() {
  const config = readConfig();
  const pool = new Pool({ connectionString: config.DATABASE_URL, max: config.DATABASE_POOL_MAX, connectionTimeoutMillis: 2000 });
  pool.on('error', () => console.error('Database pool unavailable'));
  const cacheConfigured = process.env.REDIS_URL || process.env.UPSTASH_REDIS_REST_URL;
  const redis = cacheConfigured
    ? await Promise.resolve().then(() => createRedisAdapter(readRedisConfig())).catch(() => {
      console.warn('Pokiwar catalog cache unavailable; using PostgreSQL');
      return undefined;
    })
    : undefined;
  const { app, beginDrain,identity,privacyRequests,runtimeControls, deadlineIdentity, social, worlds, rooms, gameJournal, reports, sanctions, travel, invitations, focus, hospitality, hospitalityOutbox, events, stage, audience, datingProfiles, datingMatching, datingDates, datingContinuations, progression } = await createApp(config, pool, true, {
    universalAssets: { redis },
    petArenaWave1:{enabled:config.LOCAL_PET_ARENA_WAVE1==='1'},
    petArtifacts:{enabled:config.LOCAL_PET_ARTIFACTS==='1'},
    ...(config.LOCAL_ARENA8==='1'?{petArena8:{enabled:true,supervisorUrl:config.LOCAL_ARENA8_SUPERVISOR_URL!,supervisorToken:config.LOCAL_ARENA8_SUPERVISOR_TOKEN!}}:{}),
    ...(config.LOCAL_ARENA8_NATIVE==='1'?{petArena8Native:{enabled:true,binary:config.LOCAL_ARENA8_NATIVE_BINARY!,databaseUrl:config.LOCAL_ARENA8_NATIVE_DATABASE_URL!,role:config.LOCAL_ARENA8_NATIVE_DB_ROLE!,caFile:config.LOCAL_ARENA8_NATIVE_CA_FILE!,storageKey:config.LOCAL_ARENA8_NATIVE_STORAGE_KEY!,storageKeyId:config.LOCAL_ARENA8_NATIVE_STORAGE_KEY_ID,httpsOrigin:config.LOCAL_ARENA8_NATIVE_HTTPS_ORIGIN!,certFile:config.LOCAL_ARENA8_NATIVE_TLS_CERT_FILE!,keyFile:config.LOCAL_ARENA8_NATIVE_TLS_KEY_FILE!}}:{}),
  }).catch(async (error) => {
    await Promise.allSettled([pool.end(), redis?.close()]);
    throw error;
  });
  await app.listen(config.PORT, config.HOST).catch(async (error) => {
    await Promise.allSettled([app.close(), pool.end()]);
    throw error;
  });
  const reloadWorlds = () => { void lifecycle.run(() => worlds.reloadFlags(), () => console.error('World flag reload failed; check local configuration and world health.')); };
  const lifecycle = new RuntimeLifecycle({beginDrain: () => {beginDrain(); process.removeListener('SIGHUP', reloadWorlds);}, closeApp: () => app.close(), closePool: () => pool.end()});
  lifecycle.every(60000,()=>privacyRequests.maintain(),()=>console.error('Privacy retention maintenance unavailable'));
  lifecycle.every(3000,()=>runtimeControls.maintain(),()=>console.error('Runtime control reconciliation unavailable'));
  if(config.LOCAL_GAME_JOURNAL==='1')lifecycle.every(3000,()=>gameJournal.recover(),()=>console.error('Local game recovery unavailable'));
  lifecycle.every(300000, () => identity.purgeExpired().then(() => deadlineIdentity.maintain()).then(() => social.purgeExpired()).then(() => rooms.maintain()).then(() => reports.maintain()).then(() => sanctions.maintain()).then(() => travel.maintain()).then(() => invitations.maintain()).then(() => focus.maintain()), () => console.error('Platform maintenance unavailable'));
  lifecycle.every(3000, () => hospitality.maintain().then(() => config.DURABLE_JOB_ROLE === 'api' ? hospitalityOutbox.drain() : undefined).then(() => events.maintain()).then(() => stage.maintain()).then(() => audience.maintain()).then(() => datingProfiles.maintain()).then(() => datingContinuations.maintain()).then(() => datingMatching.maintain()).then(() => datingDates.maintain()).then(() => progression.maintain()), () => console.error('Service maintenance unavailable'));
  process.on('SIGHUP', reloadWorlds);
  const stop = async () => {
    try {await lifecycle.stop();} catch {console.error('Platform shutdown failed or deadline exceeded'); process.exit(1);}
  };
  process.once('SIGTERM', () => { void stop(); });
  process.once('SIGINT', () => { void stop(); });
}
void main().catch(() => { console.error('Platform startup failed; check configuration and port availability.'); process.exitCode = 1; });
