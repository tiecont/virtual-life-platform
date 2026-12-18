import {PrivacyRequestService} from './features/identity/modules/privacy/application/privacy-requests';
import {AdmissionStore} from './features/admission/modules/allocation/infrastructure/store';
import {registerAdmissionQueue} from './features/admission/modules/allocation/presentation/http';
import {RuntimePolicyStore} from './features/operations/modules/controls/infrastructure/runtime-policy-store';
import {OperatorRuntimeControls} from './features/operations/modules/controls/application/operator-runtime';
import {registerRuntimeControls} from './features/operations/modules/controls/presentation/operator-http';
import {GameplayConfigStore} from './features/gameplay/modules/config/infrastructure/version-store';
import {EngineGameplayBundleValidator,type GameplayBundleValidator} from './features/gameplay/modules/config/infrastructure/engine-validator';
import {EngineGameplaySimulator,type GameplaySimulator} from './features/gameplay/modules/config/infrastructure/engine-simulator';
import {OperatorGameplayConfig} from './features/gameplay/modules/config/application/operator-gameplay-config';
import {registerGameplayConfig} from './features/gameplay/modules/config/presentation/operator-http';
import {CoopSettlement} from './features/coop/modules/settlement/application/service';
import {CoopSkillService} from './features/coop/modules/skills/application/service';
import {CoopRoomService} from './features/coop/modules/rooms/application/service';
import {registerCoopRooms} from './features/coop/modules/rooms/presentation/http';
import {CoopMatchProvisioner} from './features/coop/modules/match/application/provisioner';
import {CoopMatchStore} from './features/coop/modules/match/infrastructure/match-store';
import {CoopRoomStore} from './features/coop/modules/rooms/infrastructure/store';
import {LocalNativeCoopRuntime} from './features/coop/modules/match/infrastructure/local-runtime';
import {OperatorEventCalendar} from './features/events/modules/calendar/application/operator-calendar';
import {registerOperatorEvents} from './features/events/modules/calendar/presentation/operator-http';
import {registerPrivacyRequests} from './features/identity/modules/privacy/presentation/privacy-http';
import {AccountControlService} from './features/identity/modules/accounts/application/account-control';
import 'reflect-metadata';
import { DeadlineIdentityLinks } from './features/identity/modules/legacy/application/service';
import { DeadlineHttpIdentityPort,type DeadlineIdentityPort } from './features/identity/modules/legacy/application/deadline-port';
import { registerDeadlineIdentity } from './features/identity/modules/legacy/presentation/http';
import { generateKeyPairSync,randomUUID } from 'node:crypto';
import { Module, Catch, HttpException, type ExceptionFilter, type ArgumentsHost } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { SCHEMA_VERSION, SanctionChangedSchema } from '@aetheria/contracts';
import type { Config } from './shared/config/environment';
import { IdentityService } from './features/identity/modules/accounts/application/service';
import { registerIdentity } from './features/identity/modules/accounts/presentation/http';
import {NativeIdentityService,registerNativePrivacy} from './features/identity/modules/native-auth/application/native-service';
import {registerNativeIdentity,prepareNativeApiRequest,assertNativeTransport} from './features/identity/modules/native-auth/presentation/native-http';
import {apiErrorHandler} from './shared/common/http-errors';
import {OperatorService} from './features/identity/modules/operators/application/operator-service';
import {PrivateArtIntake} from './features/operations/modules/art-media/application/private-art';
import {registerPrivateArt} from './features/operations/modules/art-media/presentation/private-art-http';
import {registerOperator} from './features/identity/modules/operators/presentation/operator-http';
import { migrationManifest } from './shared/database/migrations';
import {loadSchemaCompatibility} from './shared/config/schema-compatibility';
import { createIdentityGateway } from './features/identity/modules/accounts/presentation/socket';
import { SocialService, type SocialPresencePort } from './features/social/modules/relationships/application/service';
import { registerSocial } from './features/social/modules/relationships/presentation/http';
import { createWorldRuntime, type WorldRuntimeOptions } from './features/worlds/modules/registry/application/service';
import { registerWorlds } from './features/worlds/modules/registry/presentation/http';
import { RoomService } from './features/rooms/modules/presence/application/service';
import { registerRoomGateway } from './features/rooms/modules/presence/presentation/socket';
import { RoomMetrics } from './features/rooms/modules/presence/application/metrics';
import { RoomAuthority } from './features/rooms/modules/presence/application/authority';
import { createSafetyRuntime, loadSafetyPolicy, type SafetyRuntimeOptions } from './features/safety/modules/moderation/application/runtime';
import { registerChatGateway } from './features/safety/modules/moderation/presentation/socket';
import { ReportService } from './features/safety/modules/reporting/application/reports';
import { registerReports } from './features/safety/modules/moderation/presentation/http';
import { SanctionPolicy, SanctionService } from './features/safety/modules/sanctions/application/sanctions';
import { IncidentPolicy, IncidentService } from './features/safety/modules/incidents/application/incidents';
import { DomainError } from './shared/common/errors';
import { TravelService } from './features/travel/modules/transfers/application/service';
import { registerTravel } from './features/travel/modules/transfers/presentation/http';
import { registerTravelGateway } from './features/travel/modules/transfers/presentation/socket';
import { InvitationService } from './features/invitations/modules/consent/application/service';
import { registerInvitations } from './features/invitations/modules/consent/presentation/http';
import { FocusService } from './features/focus/modules/timers/application/service';
import { registerFocus } from './features/focus/modules/timers/presentation/http';
import { HospitalityService, type HospitalityStaffPort } from './features/hospitality/modules/service/application/service';
import { registerHospitality } from './features/hospitality/modules/service/presentation/http';
import { HospitalityOutbox, type HospitalityCompletionSink } from './features/hospitality/modules/service/infrastructure/outbox';
import { EventService, type EventOrganizerPort } from './features/events/modules/calendar/application/service';
import { registerEvents } from './features/events/modules/calendar/presentation/http';
import { ReservationService } from './features/events/modules/reservations/application/reservations';
import { registerReservations } from './features/events/modules/reservations/presentation/reservations-http';
import { ReservationParties } from './features/events/modules/parties/application/parties';
import { EventPermissions } from './features/events/modules/calendar/application/permissions';
import { StageService } from './features/events/modules/stage/application/stage';
import { registerStage } from './features/events/modules/stage/presentation/stage-http';
import { AudienceService } from './features/events/modules/audience/application/audience';
import { registerAudience } from './features/events/modules/audience/presentation/audience-http';
import { MediaClearanceGate,loadMediaClearance } from './features/events/modules/media/infrastructure/media-clearance';
import { registerMedia } from './features/events/modules/media/presentation/media-http';
import { DatingProfiles,testDatingEligibility,type SyntheticDatingEligibility } from './features/dating/modules/profiles/application/profiles';
import { registerDatingProfiles } from './features/dating/modules/profiles/presentation/http';
import { DatingMatching } from './features/dating/modules/matching/application/matching';
import { registerDatingMatching } from './features/dating/modules/matching/presentation/matching-http';
import { DatingDates } from './features/dating/modules/dates/application/dates';
import { registerDatingDates } from './features/dating/modules/dates/presentation/date-http';
import { DatingContinuations } from './features/dating/modules/continuations/application/continuations';
import { registerDatingContinuations } from './features/dating/modules/continuations/presentation/continuation-http';
import { isTrustedProxy } from './shared/common/proxy';
import {SystemObservations} from './features/operations/modules/observability/application/system-observation';
import { OperationalTelemetry } from './features/operations/modules/observability/infrastructure/telemetry';
import { registerOperations } from './features/operations/modules/observability/presentation/http';
import { operationalRequestLog,operationalErrorLog } from './features/operations/modules/observability/infrastructure/log';
import { ReadinessProbe } from './features/operations/modules/health/application/readiness';
import {observePool} from './shared/database/observe-pool';
import { EventInvitationService } from './features/events/modules/parties/application/invitations';
import { ProgressionService } from './features/progression/modules/rewards/application/service';
import {loadProgressionPolicy} from './shared/config/progression';
import { registerProgression } from './features/progression/modules/rewards/presentation/http';
import { AppearanceService } from './features/progression/modules/rewards/application/appearance';
import {AvatarPartsService} from './features/progression/modules/rewards/application/avatar-parts';
import { DiscoveryService } from './features/discovery/modules/catalog/application/service';
import { LibraryStudyService } from './features/library/modules/study/application/study';
import {GameLobbyService} from './features/games/modules/sessions/application/lobby';
import {registerGameLobby} from './features/games/modules/sessions/presentation/http';
import {GameJournal} from './features/games/modules/persistence/infrastructure/journal';
import {GameJournalCrypto} from './features/games/modules/persistence/infrastructure/journal-crypto';
import {createGameJournalHost} from './features/games/modules/sessions/application/room-host';
import type {GameInitialFactory} from './features/games/modules/persistence/infrastructure/journal-host';
import {GameRulesEngine} from '@aetheria/boardgame-core';
import { registerStudy } from './features/library/modules/study/presentation/http';
import {registerWave1Mvp} from './features/pets/modules/wave1/presentation/http';
import {Wave1Service, type Wave1Entropy} from './features/pets/modules/wave1/application/service';
import {Wave1Store} from './features/pets/modules/wave1/infrastructure/store';
import {registerArtifacts} from './features/pets/modules/wave-a-artifacts/presentation/http';
import {ArtifactService} from './features/pets/modules/wave-a-artifacts/application/service';
import {ArtifactStore} from './features/pets/modules/wave-a-artifacts/infrastructure/store';
import {registerArena8} from './features/pets/modules/wave-a-arena8/presentation/http';
import {Arena8Service} from './features/pets/modules/wave-a-arena8/application/service';
import {readOwnedArena8Allocation} from './features/pets/modules/wave-a-arena8/application/allocation';
import {ARENA8_NATIVE_TICKET_KEY_ID,NativeArena8Provisioner} from './features/pets/modules/wave-a-arena8/application/native-provisioner';
import {FunctionalSoloAllocation} from './features/pets/modules/wave-a-arena8/infrastructure/functional-allocation';
import {NativeArena8MatchStore} from './features/pets/modules/wave-a-arena8/infrastructure/native-match-store';
import {LocalNativeArena8Runtime} from './features/pets/modules/wave-a-arena8/infrastructure/native-runtime';
import {registerNativeArena8} from './features/pets/modules/wave-a-arena8/presentation/native-http';
import {RuntimeAdmissionStore} from './features/identity/modules/runtime-access/application/runtime-admission';
import {RuntimeTicketIssuer} from './features/identity/modules/runtime-access/application/runtime-tickets';
import type {EngineCapabilities} from '@aetheria/asset-manifest-core';
import {PostgresAssetReleaseStore} from './features/gameplay/modules/asset-releases/infrastructure/store';
import {UniversalAssetReleaseService, type CatalogCachePort, type R2BundleInventoryPort} from './features/gameplay/modules/asset-releases/application/service';
import { registerPetReview } from './features/gameplay/modules/pet-review/presentation/http';
import {registerStudio,r2Inventory,registerUniversalAssetReleases} from './features/gameplay/modules/asset-releases/presentation/http';
class SafeHttpErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const request = context.getRequest<FastifyRequest>();
    const reply = context.getResponse<FastifyReply>();
    const raw = error instanceof HttpException ? error.getStatus() : (typeof error === 'object' && error && 'statusCode' in error ? error.statusCode : 500);
    const status = typeof raw === 'number' && raw >= 400 && raw < 600 ? raw : 500;
    const code = status === 404 ? 'NOT_FOUND' : status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST';
    return reply.code(status).send({ error: { code, message: status === 404 ? 'Route not found' : status >= 500 ? 'Service unavailable' : 'Invalid request', requestId: request.id } });
  }
}
Catch()(SafeHttpErrors);
class AppModule {}
Module({})(AppModule);
export async function createApp(config: Config, db: Pick<Pool, 'query' | 'connect'>, logging = false, options: { now?: () => number; logStream?: {write(message:string):void}; socialPresence?: SocialPresencePort; worlds?: WorldRuntimeOptions; safety?: SafetyRuntimeOptions; hospitality?: { staff?: HospitalityStaffPort; completionSinks?: readonly HospitalityCompletionSink[] }; events?: { organizers?: EventOrganizerPort }; progression?: { policy: unknown;correctionOperators?:readonly string[] };dating?:{eligibility?:SyntheticDatingEligibility};deadlineIdentity?:DeadlineIdentityPort;games?:{engine:GameRulesEngine;factories:readonly GameInitialFactory[]};petArenaWave1?:{enabled:boolean;entropy?:Wave1Entropy};petArtifacts?:{enabled:boolean};petArena8?:{enabled:boolean;supervisorUrl:string;supervisorToken:string};petArena8Native?:{enabled:boolean;privateDuel?:boolean;binary:string;databaseUrl:string;role:string;caFile:string;storageKey:string;storageKeyId:string;httpsOrigin:string;certFile:string;keyFile:string};gameplayConfig?:{validator?:GameplayBundleValidator;simulator?:GameplaySimulator};universalAssets?:{capabilities?:EngineCapabilities;bundles?:R2BundleInventoryPort;redis?:CatalogCachePort};coopProvisioner?:CoopMatchProvisioner } = {}) {
  if(options.petArenaWave1?.enabled&&config.NODE_ENV==='production')throw Error('Wave 1 Pet Arena preview is local/test only');
  if(options.petArtifacts?.enabled&&config.NODE_ENV==='production')throw Error('Wave A Artifacts preview is local/test only');
  if(options.petArena8?.enabled&&config.NODE_ENV==='production')throw Error('Arena8 local integration is local/test only');
  if(options.petArena8Native?.enabled&&config.NODE_ENV==='production')throw Error('Native Arena8 allocation is local/test only');
  if(options.petArena8Native?.privateDuel){
    const target=new URL(config.DATABASE_URL);
    if(!options.petArena8Native.enabled||config.NODE_ENV!=='test'||!['127.0.0.1','::1'].includes(config.HOST)
      ||config.TRUSTED_PROXY_IP||!['127.0.0.1','localhost','[::1]'].includes(target.hostname)
      ||!/^aetheria_soulbound_test(?:_|$)/.test(target.pathname.slice(1)))
      throw Error('Private Pet duels require a disposable local test runtime');
  }
  if(options.games){const target=new URL(config.DATABASE_URL);if(config.NODE_ENV!=='test'||!['127.0.0.1','localhost','[::1]'].includes(target.hostname)||!/^aetheria_soulbound_test(?:_|$)/.test(target.pathname.slice(1)))throw Error('Synthetic game rules require disposable local test runtime');}
  const safetyPolicy = await loadSafetyPolicy(options.safety?.policy,config.SAFETY_POLICY_FILE);
  const mediaClearance=await MediaClearanceGate.create(await loadMediaClearance(),[],options.now);
  const requiredMigrations = await migrationManifest();
  const schemaCompatibility=await loadSchemaCompatibility(config.SCHEMA_COMPATIBILITY_FILE,requiredMigrations);
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({
    trustProxy:config.TRUSTED_PROXY_IP?(address=>isTrustedProxy(address,config.TRUSTED_PROXY_IP)):false,
    bodyLimit: 8192, requestTimeout: 10000, genReqId: () => randomUUID(),
    logger: logging ? { level: 'info', ...(options.logStream?{stream:options.logStream}:{}), serializers: { req: operationalRequestLog,err:operationalErrorLog }, redact: ['req.headers.cookie', 'req.headers.authorization', 'req.body', 'res.headers.set-cookie'] } : false,
  }), { logger: false });
  const http = app.getHttpAdapter().getInstance() as FastifyInstance;
  let draining=false;
  const beginDrain=()=>{draining=true;};
  http.addHook('preClose',async()=>{beginDrain();});
  const telemetry=new OperationalTelemetry(!!config.OPERATOR_TELEMETRY_TOKEN,options.now,trace=>{http.log.info({event:'operational.span',...trace},'Operational span completed');});
  const requests=new WeakMap<FastifyRequest,(status:number)=>void>();
  http.addHook('onRequest',async req=>{requests.set(req,telemetry.beginHttp(req.id,req.routeOptions.url??'',req.url,req.method));});
  http.addHook('onResponse',async(req,reply)=>{requests.get(req)?.(reply.statusCode);requests.delete(req);});
  http.addHook('onRequestAbort',async req=>{requests.get(req)?.(499);requests.delete(req);});
  http.addHook('onClose',async()=>{await telemetry.close();});
  http.addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id).header('x-content-type-options', 'nosniff').header('cache-control', 'no-store').header('referrer-policy', 'same-origin');
    if(draining&&!['/health/live','/health/ready'].includes(req.routeOptions.url??''))return reply.code(503).send({error:{code:'WORLD_UNAVAILABLE',message:'Server is stopping',requestId:req.id}});
    const routeUrl = req.routeOptions.url ?? '';
    const allowedOrigin=(routeUrl.startsWith('/v1/operator/') || routeUrl.startsWith('/api/admin/releases/') || routeUrl==='/api/admin/pokiwar'||routeUrl==='/api/admin/pet-review')?config.ADMIN_ORIGIN:config.WEB_ORIGIN;
    let nativeRequest=false;
    try{if(nativeIdentity&&(req.routeOptions.url??'').startsWith('/v1/native/')){assertNativeTransport(req);nativeRequest=true;}else nativeRequest=await prepareNativeApiRequest(req,nativeIdentity);}catch(error){return apiErrorHandler(error,req,reply);}
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin !== allowedOrigin && !nativeRequest) {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Origin is not allowed', requestId: req.id } });
    }
  });
  const identity = new IdentityService(db, config, options.now);
  const nativeIdentity=config.NATIVE_AUTH_ENABLED==='1'?new NativeIdentityService(identity,config.NATIVE_AUTH_KEY!,options.now):undefined;
  http.addHook('onClose',async()=>{nativeIdentity?.close();});
  registerNativePrivacy(identity,options.now);
  const operator=config.OPERATOR_AUTH_KEY?new OperatorService(db,config.OPERATOR_AUTH_KEY,options.now):undefined;
  const privacyRequests=new PrivacyRequestService(identity,config.SESSION_SECRET,operator,options.now);
  const accountControls=operator?new AccountControlService(identity,operator,options.now):undefined;
  registerOperator(http,config,operator,options.now,accountControls,privacyRequests);
  registerPrivateArt(http,config,operator?new PrivateArtIntake(operator,options.now):undefined,options.now);
  const deadlineIdentity=new DeadlineIdentityLinks(db,identity,config.NODE_ENV!=='production'&&config.LOCAL_DEADLINE_IDENTITY==='1'?(options.deadlineIdentity??new DeadlineHttpIdentityPort(config.DEADLINE_LEGACY_API_URL!)):undefined,options.now);
  identity.registerExportOwner('legacyIdentity',(account,transaction)=>deadlineIdentity.exportAccount(account,transaction));
  http.addHook('preClose',async()=>{deadlineIdentity.close();});
  const datingProfiles=new DatingProfiles(db,identity,config,options.dating?.eligibility??(config.DATING_TEST_PROOFS==='1'?testDatingEligibility:undefined),options.now);
  identity.registerExportOwner('privateProfile',(account,transaction)=>datingProfiles.exportAccount(account,transaction));
  http.addHook('preClose',async()=>{await datingProfiles.close();});
  const social = new SocialService(db, identity, options.socialPresence, options.now);
  const datingMatching=new DatingMatching(db,identity,social,datingProfiles,options.now);
  const continuationOwner:{current?:DatingContinuations}={};
  const withdrawPrivate=async(transaction:Parameters<DatingMatching['invalidate']>[0],account:string)=>{await continuationOwner.current?.invalidate(transaction,account);await datingMatching.invalidate(transaction,account);};
  datingProfiles.attachWithdrawal(withdrawPrivate);
  identity.registerDeletionOwner('privateMatching',(account,transaction)=>withdrawPrivate(transaction,account));
  identity.registerExportOwner('privateMatching',(account,transaction)=>datingMatching.exportAccount(account,transaction));
  const unsubscribeDatingContact=social.onContactWithdrawn(async(transaction,a,b)=>{await continuationOwner.current?.block(transaction,a,b);await datingMatching.block(transaction,a,b);});
  http.addHook('preClose',async()=>{unsubscribeDatingContact();await datingMatching.close();});
  const sanctionsPolicy = new SanctionPolicy(db, options.now), incidentPolicy = new IncidentPolicy(db);
  const safetyGuard = { permits: async (id: string, world: string) => await incidentPolicy.permits(id, world) && await sanctionsPolicy.permits(id, world), assert: async (id: string, world: string, room?: string, chat?: boolean) => { await incidentPolicy.assert(id, world, room, chat); await sanctionsPolicy.assert(id, world, room, chat); } };
  let roomService: RoomService | undefined = undefined;
  const runtimeStore=new RuntimePolicyStore(db);
  const worlds = await createWorldRuntime(config, identity, { ...options.worlds, runtimeControls:runtimeStore,safety: safetyGuard,safetyPolicy, membership: options.worlds?.membership ?? { permits: async (actor, slug, membershipId) => roomService?.permits(actor, slug, membershipId) ?? false } });
  const runtimeControls=new OperatorRuntimeControls(runtimeStore,operator,worlds.releasePolicy?.controls);
  registerRuntimeControls(http,config,runtimeControls,options.now);
  const gameplayValidator=options.gameplayConfig?.validator??(config.GAMEPLAY_CONFIG_VALIDATOR_BINARY?new EngineGameplayBundleValidator(config.GAMEPLAY_CONFIG_VALIDATOR_BINARY):undefined);
  const gameplaySimulator=options.gameplayConfig?.simulator??(config.GAMEPLAY_CONFIG_VALIDATOR_BINARY?new EngineGameplaySimulator(config.GAMEPLAY_CONFIG_VALIDATOR_BINARY):undefined);
  const gameplayConfig=new OperatorGameplayConfig(new GameplayConfigStore(),operator,gameplayValidator,gameplaySimulator);
  registerGameplayConfig(http,config,gameplayConfig,options.now);
  const universalCapabilities:EngineCapabilities=options.universalAssets?.capabilities??{schema_version:'3.4.0',engine_schema_version:'3.4.0',board_ops:['CONVERT_GEMS','CLEAR_ROW','CLEAR_COL','SPAWN_BOMB','LOCK_GEMS','PURIFY_BOARD'],motion_rigs:['grounded_small','grounded_agile','grounded_heavy','floating_hover','serpentine_coil','radiant_emblem'],motion_presets:['grounded_small','grounded_agile','grounded_heavy','floating_hover','serpentine_coil','radiant_emblem','motion_critter_hop','motion_quadruped_prowl','motion_insect_dart','motion_hover_warrior','motion_avatar_stance','motion_mystic_float','motion_titan_heavy','motion_serpent_coil','motion_entity_orbit','motion_duo_sync'],statuses:['burn','poison','shield_regen','atk_up','def_up','damage_reduction','freeze','stun']};
  const universalAssetService=new UniversalAssetReleaseService(new PostgresAssetReleaseStore(db),universalCapabilities,options.universalAssets?.bundles ?? r2Inventory(),options.universalAssets?.redis);
  http.addHook('onClose', async () => { await options.universalAssets?.redis?.close?.(); });
  registerUniversalAssetReleases(http,config,universalAssetService,operator);
  registerStudio(http,db,operator,universalAssetService,config.NODE_ENV==='production'?'__Host-city_operator':'city_operator');
  registerPetReview(http,operator,config.NODE_ENV==='production'?'__Host-city_operator':'city_operator');
  const roomAuthority = new RoomAuthority(db);
  // No allocator timer, room hook or production activation in this UI slice.
  const admission=config.NODE_ENV!=='production'&&config.LOCAL_ADMISSION_UX==='1'?new AdmissionStore(db,identity,{epoch:randomUUID(),assert:()=>roomAuthority.assert()}):undefined;
  if(admission){
    try {if(!await admission.recover())throw new Error('Queue preview requires bounded recovery before startup');}
    catch(error){admission.close();roomAuthority.close();await app.close();throw error;}
    registerAdmissionQueue(http,config,identity,admission,options.now);
    http.addHook('preClose',async()=>{admission.close();});
  }
  const roomMetrics = new RoomMetrics();
  roomService = new RoomService(worlds.registry, identity, roomAuthority, options.now, {
    relationships: (viewer, targets) => social.roomRelationships(viewer, targets),
    profiles: (viewer, targets, world, relationships) => identity.visibleRoomProfiles(viewer, targets, world, relationships),
  }, safetyGuard, roomMetrics);
  if (!roomService) throw new Error('Room service failed to initialize');
  const rooms = roomService;
  const reports = new ReportService(db, identity, rooms, safetyPolicy, config.NODE_ENV, config.SAFETY_EVIDENCE_KEY, config.SAFETY_EVIDENCE_KEY_ID, options.now,worlds.releasePolicy?.confidentialEvidence);
  const datingDates=new DatingDates(db,identity,social,datingMatching,reports,safetyPolicy,options.now);
  const datingContinuations=new DatingContinuations(db,identity,social,datingProfiles,datingDates,datingMatching,options.now);
  continuationOwner.current=datingContinuations;
  datingMatching.attachContinuations(datingContinuations);
  identity.registerExportOwner('privateContinuations',(account,transaction)=>datingContinuations.exportAccount(account,transaction));
  registerDatingContinuations(http,config,identity,datingContinuations,datingMatching,options.now);
  http.addHook('preClose',async()=>{await datingContinuations.close();});
  datingMatching.attachDates(datingDates);
  reports.setPrivateDateContext({resolve:(token,id)=>datingDates.contact(token,id)});
  identity.registerExportOwner('privateDates',(account,transaction)=>datingDates.exportAccount(account,transaction));
  registerDatingDates(http,config,identity,datingDates,datingMatching,options.now);
  http.addHook('preClose',async()=>{await datingDates.close();});
  const sanctions = new SanctionService(db, identity, reports, rooms, safetyPolicy, config.NODE_ENV, config.SAFETY_EVIDENCE_KEY, config.SAFETY_EVIDENCE_KEY_ID, options.now,worlds.releasePolicy?.confidentialEvidence);
  const incidents = new IncidentService(db, identity, reports, rooms, () => [...new Set([...worlds.registry.slugs(),'dating'])], options.now);
  const travel = new TravelService(db, identity, rooms, options.now);
  const gameLobby=new GameLobbyService(identity,rooms,social,()=>config.NODE_ENV!=='production'&&config.LOCAL_GAME_LOBBY==='1',options.now);
  const unsubscribeGameContact=social.onContactWithdrawn(async(transaction,a,b)=>{gameLobby.revoke(a);gameLobby.revoke(b);await gameJournal.withdrawContact(transaction,a,b);});
  // Default-off installations retain their existing export shape and routes.
  if(config.LOCAL_GAME_LOBBY==='1'){
    registerGameLobby(http,config,identity,gameLobby,options.now);
    identity.registerExportOwner('gameLobby',async id=>gameLobby.exportAccount(id));
    identity.registerDeletionOwner('gameLobby',async id=>gameLobby.revoke(id));
  }
  http.addHook('preClose',async()=>{unsubscribeGameContact();await gameLobby.close();});
  // Concrete modes remain unregistered. Only a disposable test composition may
  // inject synthetic reducers; enabling storage never exposes gameplay routes.
  const gameHost=createGameJournalHost(rooms,gameLobby,mode=>config.NODE_ENV!=='production'&&config.LOCAL_GAME_JOURNAL==='1'&&!!options.games?.factories.some(factory=>factory.mode===mode));
  const gameJournal=new GameJournal(db,identity,social,gameHost,config.LOCAL_GAME_JOURNAL==='1'?new GameJournalCrypto(config.GAME_STATE_KEY!,config.GAME_STATE_KEY_ID):undefined,options.games?.engine,options.games?.factories);
  identity.registerExportOwner('gameJournal',(account,transaction)=>gameJournal.exportAccount(transaction,account));
  identity.registerDeletionOwner('gameJournal',(account,transaction)=>gameJournal.redactAccount(transaction,account));
  http.addHook('preClose',async()=>{await gameJournal.close();});
  const invitations = new InvitationService(db, identity, social, worlds.registry, options.now,rooms);
  const focus = new FocusService(db, identity, rooms, options.now);
  const hospitality = new HospitalityService(db, identity, rooms, social, options.hospitality?.staff, options.now);
  const progression = new ProgressionService(db, identity, focus, async (transaction, account, world) => await new IncidentPolicy(transaction).permits(account,world) && await new SanctionPolicy(transaction, options.now).permits(account,world), options.progression?.policy ?? await loadProgressionPolicy(config.PROGRESSION_POLICY_FILE), options.now,options.progression?.correctionOperators);
  const appearance=new AppearanceService(db,identity,rooms,hospitality,options.now);rooms.setAppearanceProjection((account,world,source,connected)=>appearance.project(account,world,source,connected));
  const hospitalityOutbox = new HospitalityOutbox(db, identity, [...options.hospitality?.completionSinks ?? [], ...progression.policy.enabled ? [progression.hospitalitySink()] : []], options.now);
  const eventPermissions = new EventPermissions(reports, options.now);
  const events = new EventService(db, identity, social, worlds.registry, { permits: async (transaction, account, world) => await new IncidentPolicy(transaction).permits(account, world) && await new SanctionPolicy(transaction, options.now).permits(account, world) }, options.events?.organizers ?? eventPermissions, options.now, eventPermissions);
  const operatorEvents=operator?new OperatorEventCalendar(identity,operator,events,options.now):undefined;
  registerOperatorEvents(http,config,operatorEvents,options.now);
  const reservations = new ReservationService(db, identity, social, rooms, events, options.now); events.attachReservations(reservations);
  const stage=new StageService(db,identity,social,rooms,events,eventPermissions,worlds.registry,options.now);events.attachStage(stage);
  const audience=new AudienceService(db,identity,social,rooms,events,eventPermissions,worlds.registry,{permits:async(transaction,account,world,room)=>{if(!await new SanctionPolicy(transaction,options.now).permits(account,world,room,true))return false;try{await new IncidentPolicy(transaction).assert(account,world,room,true);return true;}catch(error){if(error instanceof DomainError&&error.status===403)return false;throw error;}}},options.now);events.attachAudience(audience);
  const unsubscribeAudienceContact=social.onContactWithdrawn((transaction,a,b)=>audience.withdrawContact(transaction,a,b));
  identity.registerExportOwner('audience',(account,transaction)=>audience.exportAccount(account,transaction));identity.registerDeletionOwner('audience',(account,transaction)=>audience.redactAccount(account,transaction));
  http.addHook('preClose',async()=>{unsubscribeAudienceContact();await audience.close();});
  const unsubscribeStageContact=social.onContactWithdrawn((transaction,a,b)=>stage.withdrawContact(transaction,a,b));
  identity.registerExportOwner('stage',(account,transaction)=>stage.exportAccount(account,transaction));
  identity.registerDeletionOwner('stage',(account,transaction)=>stage.redactAccount(account,transaction));
  http.addHook('preClose',async()=>{unsubscribeStageContact();await stage.close();});
  const reservationParties=new ReservationParties(db,identity,social,rooms,events,options.now,invitations);
  reports.setReservationInvitationContext({resolve:(token,id)=>reservationParties.reportOfferContext(token,id)});
  const unsubscribeDinnerConsent=invitations.onConsentWithdrawn((transaction,account)=>reservationParties.withdrawAllOffers(transaction,account));
  identity.registerExportOwner('dinnerOffers',(account,transaction)=>reservationParties.exportOffers(account,transaction));
  http.addHook('preClose',async()=>{unsubscribeDinnerContact();unsubscribeDinnerConsent();});
  const eventInvitations = new EventInvitationService(db, identity, invitations, events, options.now); events.attachInvitations(eventInvitations);
  const study=new LibraryStudyService(identity,rooms,events,focus,options.now);
  const unsubscribeStudyContact=social.onContactWithdrawn(async(_transaction,a,b)=>{study.revoke(a);study.revoke(b);});
  const unsubscribeStudyConsent=invitations.onConsentWithdrawn(async(_transaction,account)=>{study.revoke(account);});
  identity.registerExportOwner('study',async id=>study.exportAccount(id));identity.registerDeletionOwner('study',async id=>study.revoke(id));
  http.addHook('preClose',async()=>{study.close();unsubscribeStudyContact();unsubscribeStudyConsent();});
  const discovery=new DiscoveryService(identity,rooms,events,options.now);http.addHook('preClose',async()=>discovery.close());
  const unsubscribeInvitationWithdrawal = social.onContactWithdrawn((transaction, a, b) => invitations.withdrawContact(transaction, a, b));
  const unsubscribeHospitalityWithdrawal = social.onContactWithdrawn((transaction, a, b) => hospitality.withdrawContact(transaction, a, b));
  const unsubscribeEventWithdrawal = social.onContactWithdrawn((transaction, a, b) => events.withdrawContact(transaction, a, b));
  const unsubscribeReservationWithdrawal = social.onContactWithdrawn((transaction, a, b) => reservations.withdrawContact(transaction, a, b));
  const unsubscribeDinnerContact=social.onContactWithdrawn((transaction,a,b)=>reservationParties.withdrawOfferContact(transaction,a,b));
  const unsubscribeEventInvitationWithdrawal = social.onContactWithdrawn((transaction, a, b) => eventInvitations.withdrawContact(transaction, a, b));
  const unsubscribeEventConsent = invitations.onConsentWithdrawn((transaction, account) => eventInvitations.withdrawAll(transaction, account));
  const quickOnlyWorlds=worlds.releasePolicy?.quickOnlyWorlds??[...new Set([...(options.safety?.quickOnlyWorlds??[]),...(config.LOCAL_PARK_WORLD==='1'?['park']:[]),...(config.LOCAL_MAID_WORLD==='1'?['maid']:[])])];
  const chat = await createSafetyRuntime(config, rooms, identity, { ...options.safety, enabled:worlds.releasePolicy?false:options.safety?.enabled,quickAccess:worlds.releasePolicy?.permitsQuick,quickOnlyWorlds, policy: safetyPolicy, evidence: reports.cache }, options.now);
  http.addHook('onClose', async () => { await worlds.registry.close(); });
  http.addHook('onClose', async () => { await rooms.close(); });
  registerWorlds(http, config, worlds.registry, options.now, rooms,discovery);
  registerIdentity(http, config, identity, options.now);
  registerNativeIdentity(http,nativeIdentity,options.now);
  registerPrivacyRequests(http,config,privacyRequests,options.now);
  registerDeadlineIdentity(http,config,identity,deadlineIdentity,options.now);
  registerDatingProfiles(http,config,identity,datingProfiles,options.now);
  registerDatingMatching(http,config,identity,datingMatching,options.now);
  registerSocial(http, config, identity, social, options.now);
  registerReports(http, config, identity, reports, sanctions, incidents, options.now);
  registerTravel(http, config, identity, travel, options.now);
  registerInvitations(http, config, identity, invitations, options.now);
  registerFocus(http, config, identity, focus, options.now);
  registerStudy(http,config,identity,study,options.now);
  const wave1=new Wave1Service(new Wave1Store(db),options.petArenaWave1?.entropy);
  registerWave1Mvp(http,config,identity,wave1,options.petArenaWave1?.enabled??false,options.now);
  identity.registerExportOwner('petArenaWave1',(account,transaction)=>wave1.exportAccount(transaction,account));
  // Wave A Artifacts stay default-off: no route and no export domain is added
  // unless the local composition opts in.
  const artifactsEnabled=options.petArtifacts?.enabled??false;
  const artifacts=new ArtifactService(new ArtifactStore(db));
  if(artifactsEnabled){
    registerArtifacts(http,config,identity,artifacts,true,options.now);
    identity.registerExportOwner('petArtifacts',(account,transaction)=>artifacts.exportAccount(transaction,account));
  }
  const coopSettlement=new CoopSettlement(db);
  identity.registerDeletionOwner('coopSettlement',(account,transaction)=>coopSettlement.settleBeforeErasure(account,transaction));
  const coopSkills=new CoopSkillService(db);
  identity.registerExportOwner('coopSkillLevels',(account,transaction)=>coopSkills.exportAccount(transaction,account));
  const coopRoomsEnabled=config.LOCAL_COOP_ROOMS==='1';
  const soloNativeAvailable=options.petArena8Native?.enabled===true&&!!gameplayValidator;
  if(coopRoomsEnabled||soloNativeAvailable){
    let provisioner:CoopMatchProvisioner|undefined=coopRoomsEnabled?options.coopProvisioner:undefined,ownedProvisioner=false;
    if(!provisioner&&config.LOCAL_COOP_NATIVE==='1'){
      const binary=config.LOCAL_ARENA8_NATIVE_BINARY,databaseUrl=config.LOCAL_ARENA8_NATIVE_DATABASE_URL;
      const role=config.LOCAL_ARENA8_NATIVE_DB_ROLE,caFile=config.LOCAL_ARENA8_NATIVE_CA_FILE;
      const storageKey=config.LOCAL_ARENA8_NATIVE_STORAGE_KEY,storageKeyId=config.LOCAL_ARENA8_NATIVE_STORAGE_KEY_ID;
      const httpsOrigin=config.LOCAL_ARENA8_NATIVE_HTTPS_ORIGIN;
      const certFile=config.LOCAL_ARENA8_NATIVE_TLS_CERT_FILE,keyFile=config.LOCAL_ARENA8_NATIVE_TLS_KEY_FILE;
      if(!binary||!databaseUrl||!role||!caFile||!storageKey||!httpsOrigin||!certFile||!keyFile)
        throw Error('Cooperative native runtime configuration is required');
      if(!gameplayValidator)
        throw Error('Cooperative native matches require the gameplay configuration validator');
      const admission=new RuntimeAdmissionStore(db,identity),keys=generateKeyPairSync('ed25519');
      const keyId='coop-native-v1';
      provisioner=new CoopMatchProvisioner({
        store:new CoopMatchStore(db),admission,
        issuer:new RuntimeTicketIssuer(identity,keyId,keys.privateKey,admission.admission),
        runtime:new LocalNativeCoopRuntime({
          binary,historicalBinary:config.LOCAL_COOP_HISTORICAL_RUNTIME_BINARY,databaseUrl,role,caFile,storageKey,storageKeyId,
          publicKey:keys.publicKey.export({format:'jwk'}).x!,keyId,origin:httpsOrigin,
          certFile,keyFile,
        }),
        validator:gameplayValidator,httpsOrigin,
        loadBundle:async record=>new CoopRoomStore().pinnedBundle(db,record.configVersion,record.configDigest),
      });
      ownedProvisioner=true;
    }
    if(provisioner)await provisioner.recover();
    const coopRooms=new CoopRoomService(db,new CoopRoomStore(),coopSkills,provisioner,soloNativeAvailable);
    registerCoopRooms(http,config,identity,coopRooms,coopSkills,options.now,!coopRoomsEnabled);
    if(ownedProvisioner&&provisioner){
      const owned=provisioner;
      http.addHook('preClose',async()=>{await owned.close();});
    }
  }
  if(options.petArena8?.enabled){
    registerArena8(http,config,identity,new Arena8Service(
      db,options.petArena8.supervisorUrl,options.petArena8.supervisorToken,
    ),true,options.now);
  }
  // Native allocation is a separate default-off composition. It reuses the
  // existing admission/ticket authority and restricted runtime database path.
  if(options.petArena8Native?.enabled){
    const native=options.petArena8Native;
    const admission=new RuntimeAdmissionStore(db,identity);
    const keys=generateKeyPairSync('ed25519');
    const provisioner=new NativeArena8Provisioner({
      ownership:(account,input)=>readOwnedArena8Allocation(db,account,input),
      matches:new NativeArena8MatchStore(db),
      ...(gameplayValidator?{functional:new FunctionalSoloAllocation(db,coopSkills,gameplayValidator,undefined,native.privateDuel)}:{}),
      admission,
      issuer:new RuntimeTicketIssuer(
        identity,ARENA8_NATIVE_TICKET_KEY_ID,keys.privateKey,admission.admission,
      ),
      runtime:new LocalNativeArena8Runtime({
        binary:native.binary,historicalBinary:config.LOCAL_COOP_HISTORICAL_RUNTIME_BINARY,
        databaseUrl:native.databaseUrl,role:native.role,
        caFile:native.caFile,publicKey:keys.publicKey.export({format:'jwk'}).x!,
        keyId:ARENA8_NATIVE_TICKET_KEY_ID,origin:native.httpsOrigin,
        storageKey:native.storageKey,storageKeyId:native.storageKeyId,
        certFile:native.certFile,keyFile:native.keyFile,
      }),
      httpsOrigin:native.httpsOrigin,
    });
    await provisioner.recover();
    registerNativeArena8(http,config,identity,provisioner,
      new Arena8Service(db,'http://127.0.0.1:1','native-settlement-only'.padEnd(32,'x')),
      true,options.now);
    http.addHook('preClose',async()=>{await provisioner.close();});
  }
  const avatarParts=new AvatarPartsService(db,identity,accounts=>rooms.refreshAccounts(accounts),options.now);
  rooms.setPartsProjection((account,palette,uniform)=>avatarParts.project(account,palette,uniform));
  registerProgression(http, config, identity, progression, appearance, options.now,avatarParts);
  identity.registerExportOwner('avatarParts',(id,transaction)=>avatarParts.exportAccount(id,transaction));
  identity.registerExportOwner('appearance',(id,transaction)=>appearance.exportAccount(id,transaction));
  identity.registerExportOwner('progression', (id, transaction) => progression.exportAccount(id,transaction));
  registerHospitality(http, config, identity, hospitality, options.now);
  registerEvents(http, config, identity, events, eventInvitations, options.now);
  registerStage(http,config,identity,stage,options.now);
  registerAudience(http,config,identity,audience,options.now);
  registerMedia(http,config,identity,audience,mediaClearance,options.now);
  identity.registerExportOwner('eventInvitations', (id, transaction) => eventInvitations.exportAccount(id, transaction));
  registerReservations(http, config, identity, reservations, options.now,reservationParties);
  identity.registerExportOwner('reservations', (id, transaction) => reservations.exportAccount(id, transaction));
  identity.registerExportOwner('events', (id, transaction) => events.exportAccount(id, transaction));
  identity.registerExportOwner('hospitality', (id, transaction) => hospitality.exportAccount(id, transaction));
  identity.registerDeletionOwner('hospitality', (id, transaction) => hospitality.redactAccount(id, transaction));
  identity.registerExportOwner('focus', (id, transaction) => focus.exportAccount(id, transaction));
  identity.registerExportOwner('invitations', (id, transaction) => invitations.exportAccount(id, transaction));
  identity.registerExportOwner('travel', (id, transaction) => travel.exportAccount(id, transaction));
  identity.registerExportOwner('sanctions', (id, transaction) => sanctions.exportAccount(id, transaction));
  identity.registerDeletionOwner('sanctions', (id, transaction) => sanctions.redactAccount(id, transaction));
  identity.registerExportOwner('safety', (id, transaction) => reports.exportAccount(id, transaction));
  identity.registerDeletionOwner('safety', (id, transaction) => reports.redactAccount(id, transaction));
  identity.registerExportOwner('social', (id, transaction) => social.exportAccount(id, transaction));
  // Emit truthful room interruption events while sockets are still connected; the gateway closes immediately after this hook.
  http.addHook('preClose', async () => { chat.close(); await events.close(); await hospitalityOutbox.close(); await hospitality.close(); await focus.close(); await invitations.close(); await travel.close(); await reports.close(); await rooms.close(); roomAuthority.close(); });
  const readiness=new ReadinessProbe(db,requiredMigrations,roomAuthority,()=>draining,schemaCompatibility);
  http.get('/health/live', async () => ({ status: 'ok' }));
  http.get('/health/ready', async (_req, reply) => {
    return await readiness.check()?{status:'ready',schemaVersion:SCHEMA_VERSION}:reply.code(503).send({status:'unavailable'});
  });
  app.useGlobalFilters(new SafeHttpErrors());
  await app.init();
  const gateway = createIdentityGateway(http, config, identity, options.now,()=>!draining,nativeIdentity);
  const unsubscribePrivateDates=config.NODE_ENV==='test'&&config.LOCAL_DATING_PROTOTYPE==='1'?datingDates.attachGateway(gateway):()=>{};
  http.addHook('preClose',async()=>{unsubscribePrivateDates();});
  const unsubscribeRooms = registerRoomGateway(gateway, rooms, roomMetrics,telemetry);
  const systemObservations=new SystemObservations(db,transaction=>hospitalityOutbox.operationalBacklog(transaction),()=>{const context=worlds.releasePolicy?.controls.context() as {releaseVersion?:number}|undefined;return {authority:{configuredOwners:1,state:roomAuthority.state},versions:{expectedSchemaVersion:SCHEMA_VERSION,expectedMigrationCount:Object.keys(requiredMigrations).length,releaseVersion:context?.releaseVersion??null,artifactRevision:null}};},options.now);
  http.addHook('preClose',async()=>{systemObservations.close();});
  registerOperations(http,config.OPERATOR_TELEMETRY_TOKEN,telemetry,{online:()=>rooms.diagnostics(),rooms:()=>roomMetrics.snapshot(),orders:()=>hospitality.operationalSummary(),system:systemObservations},options.now);
  registerChatGateway(gateway, chat);
  registerTravelGateway(gateway, travel);
  const unsubscribeSanctions = sanctions.onChanged(id => gateway.emitToAccount(id, 'sanction.changed', SanctionChangedSchema.parse({ schemaVersion: 1 })));
  const unsubscribeSocial = social.onChanged(ids => { for (const id of ids) gateway.emitToAccount(id, 'friendship.changed', { schemaVersion: 1 }); });
  const unsubscribeInvitations = invitations.onChanged((ids, event) => { for (const id of ids) gateway.emitToAccount(id, event, { schemaVersion: 1 }); });
  const unsubscribeEventNotices = events.onNotice(ids => { for (const id of ids) gateway.emitToAccount(id, 'event.notice', { schemaVersion: 1 }); });
  const unsubscribeEventInvitations = eventInvitations.onChanged(ids => { for (const id of ids) gateway.emitToAccount(id, 'event.invitation', { schemaVersion: 1 }); });
  const unsubscribeRoomSocial = social.onChanged(ids => { void rooms.refreshAccounts(ids); });
  const unsubscribeRoomIdentity = identity.onChanged(id => { void rooms.refreshAccounts([id]); });
  http.addHook('onClose', async () => { unsubscribeInvitations(); unsubscribeEventNotices(); unsubscribeEventInvitations(); unsubscribeEventInvitationWithdrawal(); unsubscribeEventConsent(); unsubscribeInvitationWithdrawal(); unsubscribeHospitalityWithdrawal(); unsubscribeEventWithdrawal(); unsubscribeReservationWithdrawal(); unsubscribeSanctions(); unsubscribeSocial(); unsubscribeRoomSocial(); unsubscribeRoomIdentity(); unsubscribeRooms(); });
  const stopDatabaseObservation = observePool(db), stopEventLoopObservation = roomMetrics.observeEventLoop();
  roomMetrics.databaseAttached(true);
  http.addHook('onClose', async () => {stopDatabaseObservation(); roomMetrics.databaseAttached(false); stopEventLoopObservation(); roomMetrics.close();});
  await http.ready();
  const diagnostics = () => ({ sockets: gateway.io.of('/').sockets.size, transportConnections: gateway.io.engine.clientsCount, authority: roomAuthority.state, rooms: rooms.diagnostics(), realtime: roomMetrics.snapshot() });
  return { app, http, identity,nativeIdentity,privacyRequests,runtimeControls, deadlineIdentity, gateway, social, worlds, rooms, gameLobby, gameJournal, chat, reports, sanctions, incidents, travel, invitations, focus, study, hospitality, hospitalityOutbox, events, stage, audience, datingProfiles, datingMatching, datingDates, datingContinuations, eventInvitations, reservations, progression, diagnostics,beginDrain,admission };
}
