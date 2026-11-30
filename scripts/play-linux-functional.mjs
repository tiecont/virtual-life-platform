import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {constants,createWriteStream} from 'node:fs';
import {access,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {extname,isAbsolute,resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {Pool} from 'pg';
import {privatePetDuelBundle, installPrivateDuelRoster} from './private-pet-duel-config.mjs';
import {privateDirectory as ensurePrivateDirectory,readAlphaProfile} from './private-alpha-profile.mjs';
import {startAlphaLocalPlayers} from './private-alpha-local-players.mjs';
import {toolEnvironment,validateTestDatabaseURL} from './test-environment.mjs';
import {prepareAdmissionTestTls} from './runtime-admission-test-tls.mjs';
import {prepareGhostNatureMap,verifyGhostNatureReceipt,verifyGhostAdvancedReceipts,verifyGhostUltimateReceipt,verifyGhostFireZoneReceipt,verifyWardenFormTwo} from './packaged-solo-nature-probe.mjs';

const require=createRequire(import.meta.url);
const {createApp}=require('../apps/platform-api/src/app.ts');
const {readConfig}=require('../apps/platform-api/src/shared/config/environment.ts');
const {migrate}=require('../apps/platform-api/src/shared/database/migrations.ts');
const {installGameplayConfig}=require('../apps/platform-api/src/features/gameplay/modules/config/application/seed-gameplay-config.ts');
const {EngineGameplayBundleValidator}=require('../apps/platform-api/src/features/gameplay/modules/config/infrastructure/engine-validator.ts');

function identifier(value){
 if(!/^[a-z][a-z0-9_]*$/.test(value))throw Error('Invalid database identifier');
 return '"'+value+'"';
}

function loopbackPort(){
 return new Promise((resolvePort,reject)=>{
  const listener=createServer();
  listener.once('error',reject);
  listener.listen(0,'127.0.0.1',()=>{
   const {port}=listener.address();
   listener.close(error=>error?reject(error):resolvePort(port));
  });
 });
}

async function startAlphaSettlementWorker(database,logPath){
 const entry=require.resolve('../apps/platform-api/src/worker.ts');
 const args=extname(entry)==='.ts'?['--import','tsx',entry]:[entry];
 const log=createWriteStream(logPath,{flags:'wx',mode:0o600});
 const worker=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe'],env:{
  ...toolEnvironment(process.env),NODE_ENV:'test',DATABASE_URL:database,
  DURABLE_JOB_ROLE:'worker',COOP_SETTLEMENT_ENABLED:'1',
 }});
 let ready,failed;
 const startup=new Promise((done,fail)=>{ready=done;failed=fail;});
 const closed=new Promise(done=>worker.once('close',(code,signal)=>done({code,signal})));
 worker.once('error',failed);
 log.once('error',failed);
 worker.stdout.pipe(log,{end:false});
 worker.stderr.pipe(log,{end:false});
 const stop=async()=>{
  if(worker.exitCode===null&&worker.signalCode===null)worker.kill('SIGTERM');
  const limit=setTimeout(()=>worker.kill('SIGKILL'),14_000);
  limit.unref();
  try{
   const result=await closed;
   if(result.code!==0)throw Error('The private cooperative settlement worker failed or did not drain');
  }finally{clearTimeout(limit);}
 };
 const lines=createInterface({input:worker.stdout});
 let workerReady=false;
 lines.on('line',line=>{
  try{
   const message=JSON.parse(line);
   if(message.event==='durable-worker.ready'&&message.consumer==='coop-settlement-v1')workerReady=true;
   if(workerReady&&message.event==='durable-worker.batch-complete')ready();
  }catch{/* Non-JSON diagnostics are written to the private startup log. */}
 });
 void closed.then(()=>{
  lines.close();
  log.end();
  failed(Error('The private cooperative settlement worker exited before becoming ready'));
 });
 const timer=setTimeout(()=>failed(Error('Private cooperative settlement worker startup timed out')),20_000);
 try{
  await startup;
  return {stop,closed};
 }catch(error){
  await stop().catch(()=>{});
  throw error;
 }finally{clearTimeout(timer);}
}

async function grantRuntimeAccess(pool,role){
 const grantee=identifier(role);
 const admission=JSON.parse(await readFile('config/native-runtime-db-privileges.json','utf8'));
 const game=JSON.parse(await readFile('config/native-game-db-privileges.json','utf8'));
 for(const [table,columns] of [...Object.entries(admission.select),...Object.entries(game.rewardStatusSelect)])
  await pool.query(`GRANT SELECT (${columns.map(identifier).join(',')}) ON ${identifier(table)} TO ${grantee}`);
 await pool.query(`GRANT INSERT ON platform_native_ticket_uses TO ${grantee}`);
 for(const operation of ['select','insert'])
  for(const table of game[operation])await pool.query(`GRANT ${operation.toUpperCase()} ON ${identifier(table)} TO ${grantee}`);
 for(const [table,columns] of Object.entries(game.update))
  await pool.query(`GRANT UPDATE (${columns.map(identifier).join(',')}) ON ${identifier(table)} TO ${grantee}`);
}

async function verifyIcarusCinder(pool,directory,published,candidate,fixture){
 const read=async file=>JSON.parse(await readFile(resolve(directory,file),'utf8'));
 const battle=await read('icarus-cinder-battle.json');
 const facts=await read('native-facts.json');
 assert.equal(facts.status,'ok');
 assert.equal(facts.matchId,battle.matchId);
 assert.equal(facts.ruleset,'arena8-functional-pve');
 assert.equal(facts.participantCount,1);
 assert.equal(facts.boardTiles,64);
 assert.ok(['settled-full','settled-partial'].includes(battle.status));
 assert.ok(['won','lost'].includes(battle.outcome));
 assert.equal(facts.phase,battle.outcome);
 assert.equal(facts.version,battle.terminalVersion);
 assert.equal(battle.pet,'pet-v3-fire-icarus');
 assert.equal(battle.boss,'cinder-terraces-warden');
 assert.equal(battle.level,60);
 assert.equal(battle.configDigest,published.digest);
 assert.equal(battle.fixtureAssisted,fixture!==null);
 const performance=battle.performance;
 assert.ok(performance?.samples>0&&performance.frameTimeP50Ms>0&&
  performance.frameTimeP95Ms>=performance.frameTimeP50Ms&&performance.averageFps>0,
  'The measured Cinder battle must contain positive wall-clock frame samples.');
 assert.equal(performance.width,1280);
 assert.equal(performance.height,720);
 if(fixture)assert.notEqual(fixture.authoredDigest,published.digest);

 const {rows:[match]}=await pool.query(
  `SELECT m.account_id,m.status,m.pet_id,m.content_hash,m.level::int AS level,m.encounter_id,
    m.functional_config_version::int AS version,m.functional_config_digest AS digest,
    m.functional_allocation->>'bossId' AS boss, n.status AS runtime_status,n.ruleset_version,
    s.state_version::int AS terminal_version,s.proposal->>'outcome' AS outcome,
    encode(s.proposal_hash,'hex') AS proposal_hash, o.delivery_outcome,
    (SELECT count(*)::int FROM pet_wave_one_owned p WHERE p.account_id=m.account_id AND p.pet_id=m.pet_id) AS owned,
    r.response AS settlement
   FROM platform_native_arena8_matches m JOIN game_native_matches n ON n.id=m.match_id
   JOIN game_native_settlements s ON s.match_id=m.match_id
   JOIN game_native_outbox o ON o.match_id=s.match_id AND o.settlement_id=s.settlement_id
   JOIN pet_wave_one_requests r ON r.account_id=m.account_id AND r.request_id=m.match_id
   WHERE m.match_id=$1`,[battle.matchId]);
 assert.ok(match,'Both the Rust settlement and the Nest settlement must exist.');
 assert.equal(match.status,'CLOSED');
 assert.equal(match.runtime_status,'FINISHED');
 assert.equal(match.delivery_outcome,'granted');
 assert.equal(match.owned,1);
 assert.equal(match.level,battle.level);
 assert.equal(match.pet_id,battle.pet);
 assert.equal(match.encounter_id,'cinder-terraces-boss');
 assert.equal(match.boss,battle.boss);
 assert.equal(match.content_hash,battle.contentHash);
 assert.equal(match.version,published.version);
 assert.equal(match.digest,published.digest);
 assert.equal(match.ruleset_version,battle.rulesetVersion);
 assert.equal(match.terminal_version,battle.terminalVersion);
 assert.equal(match.outcome,battle.outcome);
 for(const key of ['matchId','requestId','won','firstClear','coins','exp','materials','petLevel','petExp'])
  assert.equal(match.settlement[key],battle.settlement[key]);
 assert.equal(battle.settlement.won,battle.outcome==='won');

 const {rows:journal}=await pool.query(
  `SELECT actor_id,command_id,committed_version::int AS version,
    encode(receipt_hash,'hex') AS hash,created_at
   FROM game_native_receipts WHERE match_id=$1 ORDER BY committed_version`,[battle.matchId]);
 const byVersion=new Map(journal.map(row=>[row.version,row]));
 const observed=battle.receipts.map(receipt=>{
  const raw=Buffer.from(receipt.receiptId,'base64');
  assert.equal(raw.length,16);
  const hex=raw.toString('hex');
  const command=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  const row=byVersion.get(receipt.version);
  assert.equal(row?.command_id,command);
  assert.equal(row.actor_id,match.account_id);
  assert.equal(receipt.version,receipt.beforeVersion+1);
  return {...receipt,receiptHash:row.hash,journalCreatedAt:row.created_at};
 });
 assert.equal(observed[0]?.action,'start');
 assert.ok(observed.some(receipt=>receipt.action==='swap'));
 assert.ok(byVersion.has(battle.terminalVersion));
 const normal=observed.find(receipt=>receipt.normalAttack);
 const skill=observed.find(receipt=>receipt.action==='skill');
 const bossAttack=observed.find(receipt=>receipt.bossAttack);
 const cascade=observed.find(receipt=>receipt.cascades>1);
 const fire=observed.find(receipt=>receipt.action==='fireZone');
 const ultimate=observed.find(receipt=>receipt.action==='ultimate');
 const fireZoneTerminalCommit=!!fire&&['won','lost'].includes(fire.phase);
 const fireZoneActiveAfterCommit=!!fire&&!fireZoneTerminalCommit&&fire.fireZoneTurns>0;
 const fireZonePresented=!!fire?.liveActionCue&&fireZoneActiveAfterCommit;
 if(fireZoneTerminalCommit){
  assert.equal(fire.phase,battle.outcome);
  assert.equal(fire.version,battle.terminalVersion);
  assert.equal(fire.fireZoneTurns,0);
  assert.deepEqual(fire.fireZoneCells,[]);
 }else if(fire?.liveActionCue){
  assert.ok(fireZoneActiveAfterCommit);
  assert.deepEqual(fire.fireZoneCells,Array.from({length:16},(_,index)=>18+Math.floor(index/4)*8+index%4));
 }
 assert.equal(battle.status,fireZonePresented&&ultimate?.liveActionCue?'settled-full':'settled-partial');

 const frames=[];
 for(const frame of battle.frames){
  assert.match(frame.file,/^cinder-[a-z0-9-]+\.png$/);
  const image=await readFile(resolve(directory,frame.file));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  frames.push({...frame,sha256:createHash('sha256').update(image).digest('hex')});
 }
 assert.ok(frames.some(frame=>frame.file==='cinder-99-terminal.png'));
 if(fire?.liveActionCue){
  const capture=fireZoneTerminalCommit?'cinder-fire-zone-terminal-commit.png':'cinder-fire-zone-committed.png';
  assert.ok(frames.some(frame=>frame.file===capture&&frame.version===fire.version),
   'FIRE_ZONE evidence must show its own active or terminal projection.');
 }
 if(ultimate?.liveActionCue){
  const cinematic=frames.filter(frame=>frame.file.startsWith('cinder-ultimate-'));
  assert.equal(cinematic.length,5);
  assert.ok(cinematic.filter(frame=>frame.cinematicVisible).length>=2);
  assert.equal(cinematic.at(-1).cinematicVisible,false);
 }
 assert.ok(new Set(frames.map(frame=>frame.sha256)).size>=3);
 await writeFile(resolve(directory,'icarus-cinder-verification.json'),JSON.stringify({
  status:battle.status,candidate,published,fixture,match,outcome:battle.outcome,
  coverage:{normalAttackVersion:normal?.version,skillVersion:skill?.version,bossAttackVersion:bossAttack?.version,
   multiWaveCascadeVersion:cascade?.version,fireZoneCommitted:!!fire,fireZoneActiveAfterCommit,fireZoneTerminalCommit,fireZonePresented,
   ultimateCommitted:!!ultimate,ultimatePresented:!!ultimate?.liveActionCue},
  observed,frames,performance,
 },null,2)+'\n',{mode:0o600});
 if(fixture){
  assert.ok(normal&&skill&&fireZonePresented&&ultimate?.liveActionCue&&bossAttack&&cascade,
   'The Cinder fixture requires normal attack, skill, active FIRE_ZONE, Ultimate, Boss attack and a multi-wave cascade.');
  assert.ok(normal.version<skill.version&&skill.version<fire.version&&fire.version<ultimate.version,
   'The capture must establish normal attack and Skill before the major actions.');
 }
 console.log('Icarus Cinder '+battle.status+' ('+battle.outcome+'). Evidence: '+resolve(directory,'icarus-cinder-verification.json'));
}

let phase='preflight',pool,app,privateDirectory,player,killTimer,settlementWorker,localPlayers,stopping=false,closingWorker=false;
const stop=()=>{
 stopping=true;
 if(!player||killTimer)return;
 player.kill('SIGTERM');
 killTimer=setTimeout(()=>player.kill('SIGKILL'),2000);
 killTimer.unref();
};
process.once('SIGINT',stop);
process.once('SIGTERM',stop);

try{
 const mode=process.argv[2]??'functional';
 const alphaMode=mode==='--private-alpha-campaign'||mode==='--private-alpha-duel';
 const privateDuel=mode==='--pet-b-duel'||mode==='--private-alpha-duel';
 const alphaCampaign=alphaMode&&!privateDuel;
 const interactiveIcarus=mode==='--icarus-cinder-campaign';
 const captureCinderFixture=mode==='--icarus-cinder-capture-fixture';
 const captureCinder=mode==='--icarus-cinder-capture'||captureCinderFixture;
 const capture=mode==='--shared-capture';
 const captureNature=mode==='--shared-nature-capture';
 const captureFireZone=mode==='--icarus-fire-zone-capture';
 const captureUltimate=mode==='--icarus-ultimate-capture'||mode==='--shared-ultimate-capture';
 const captureWarden=mode==='--shared-warden-form-capture';
 const captureSignature=mode==='--shared-signature-capture';
 const captureIcarus=captureFireZone||mode==='--icarus-ultimate-capture';
 const captureExtended=mode==='--shared-frost-astral-extended-capture';
 const captureAdvanced=mode==='--shared-frost-astral-capture'||captureExtended;
 const candidates={
  functional:'arena8-coop-functional-v1.candidate.json',
  '--pet-b-duel':'private/pet-b-duel.candidate.json',
  '--private-alpha-campaign':'arena8-coop-shared-rng-v1.candidate.json',
  '--private-alpha-duel':'private/pet-b-duel.candidate.json',
  '--timed':'arena8-coop-functional-v2.candidate.json',
  '--shared':'arena8-coop-shared-rng-v1.candidate.json',
  '--icarus-cinder-campaign':'arena8-coop-shared-rng-v1.candidate.json',
  '--icarus-cinder-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--icarus-cinder-capture-fixture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-nature-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--icarus-fire-zone-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--icarus-ultimate-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-ultimate-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-warden-form-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-signature-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-frost-astral-capture':'arena8-coop-shared-rng-v1.candidate.json',
  '--shared-frost-astral-extended-capture':'arena8-coop-shared-rng-v1.candidate.json',
 };
 if(process.platform!=='linux'||process.argv.length>4||!Object.hasOwn(candidates,mode))
  throw Error('Use a supported functional, timed or shared Linux play mode');
 // Optional engineering fixture for an Ultimate capture: a Pet level (20/40/60)
 // or, for the signature capture, the granted S-rank Pet identity.
 const captureLevel=process.argv[3]===undefined?60:Number(process.argv[3]);
 const signaturePet=captureSignature?process.argv[3]:null;
 if(captureSignature&&!(typeof signaturePet==='string'&&/^[a-z][a-z0-9-]{2,63}$/.test(signaturePet)))
  throw Error('The signature capture needs one published Pet identity');
 if(!captureSignature&&process.argv.length===4&&![20,40,60].includes(captureLevel))
  throw Error('The capture level fixture accepts 20, 40 or 60');
 if(!/^aetheria-soulbound-test-[a-f0-9]{8}$/.test(process.env.AETHERIA_TEST_DB_PROJECT??''))
  throw Error('The launcher needs a fresh wrapper-owned Docker database');
 const alpha=alphaMode?await readAlphaProfile(process.env.AETHERIA_PRIVATE_ALPHA_PROFILE??''):null;
 if(alpha&&alpha.project!==process.env.AETHERIA_TEST_DB_PROJECT)
  throw Error('Private alpha must use its own wrapper-managed database profile');
 if(alpha&&!isAbsolute(process.env.AETHERIA_ALPHA_ROUTE_REQUEST??''))
  throw Error('Private alpha requires a launcher-owned mode request file');

 const privatePlayer=interactiveIcarus||captureCinder||captureIcarus;
 if(privatePlayer&&!process.env.AETHERIA_ICARUS_PLAYER_OUTPUT)
  throw Error('Set AETHERIA_ICARUS_PLAYER_OUTPUT to the directory of the private Icarus Linux build');
 const playerBinary=alpha ? resolve(process.env.AETHERIA_ALPHA_PLAYER_OUTPUT,'Aetheria') : privateDuel || captureWarden ? resolve(process.env.AETHERIA_DUEL_PLAYER_OUTPUT || 'apps/unity-client/Builds/PrivateDuel','Aetheria') : privatePlayer ? resolve(process.env.AETHERIA_ICARUS_PLAYER_OUTPUT,'Aetheria') : resolve('apps/unity-client/Builds/Linux/Aetheria');
 const binary=alpha ? resolve(process.env.AETHERIA_ALPHA_RUNTIME) : privateDuel && process.env.AETHERIA_DUEL_RUNTIME ? resolve(process.env.AETHERIA_DUEL_RUNTIME) : privatePlayer && process.env.AETHERIA_ICARUS_RUNTIME
  ? resolve(process.env.AETHERIA_ICARUS_RUNTIME) : resolve('artifacts/rust/target/debug/aetheria-game-runtime');
 await Promise.all([access(playerBinary,constants.X_OK),access(playerBinary+'.config'),access(binary,constants.X_OK)]);
 const directoryRoot=alpha?resolve(alpha.directory,'runs'):resolve('artifacts/functional-linux-play');
 await mkdir(directoryRoot,{recursive:true,mode:0o700});
 const directory=await mkdtemp(directoryRoot+'/run-');
 privateDirectory=await mkdtemp(directory+'/private-');
 const profile=alpha?resolve(alpha.directory,'unity'):resolve(privateDirectory,'profile');
 if(alpha)await ensurePrivateDirectory(profile);
 else await mkdir(profile,{mode:0o700});

 phase='local database';
 const database=validateTestDatabaseURL(process.env.TEST_DATABASE_URL);
 // The wrapper owns the database and applies the selected profile's retention.
 pool=new Pool({connectionString:database});
 await migrate(pool);
 if(interactiveIcarus||captureCinder){
  // This trigger exists only for the lifetime of this disposable play database.
  // Install before guest creation so the first authenticated roster already includes Icarus.
  await pool.query(`CREATE FUNCTION local_play_grant_icarus() RETURNS trigger LANGUAGE plpgsql AS $grant$
   BEGIN
    INSERT INTO pet_wave_one_owned(account_id,pet_id,owned_pet_instance_id,level,exp,source)
     VALUES(NEW.account_id,'pet-v3-fire-icarus',
      aetheria_pet_instance_id(NEW.account_id::text || ':pet-v3-fire-icarus:v1'),60,0,'gacha');
    RETURN NEW;
   END; $grant$;
   CREATE TRIGGER local_play_icarus AFTER INSERT ON pet_wave_one_players
    FOR EACH ROW EXECUTE FUNCTION local_play_grant_icarus()`);
  if(interactiveIcarus)console.log('Private guest roster includes level 60 Icarus. Select Cinder Terraces Boss for the Warden.');
 }
 const role=alpha?.role??'functional_play_'+randomUUID().replaceAll('-','');
 const password=alpha?.runtimePassword??randomBytes(32).toString('hex');
 const {rows:[existingRole]}=alpha?await pool.query(
  'SELECT rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolreplication,rolbypassrls,rolconnlimit FROM pg_roles WHERE rolname=$1',[role]
 ):{rows:[]};
 if(existingRole){
  assert.deepEqual(existingRole,{rolcanlogin:true,rolsuper:false,rolcreatedb:false,rolcreaterole:false,
   rolinherit:false,rolreplication:false,rolbypassrls:false,rolconnlimit:8});
 }else{
  await pool.query(`CREATE ROLE ${identifier(role)} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 8`);
 }
 await grantRuntimeAccess(pool,role);
 const tls=await prepareAdmissionTestTls(alpha?.directory??privateDirectory,pool,{persistent:!!alpha});
 await tls.enable();
 const runtimeDatabase=new URL(database);
 runtimeDatabase.username=role;
 runtimeDatabase.password=password;

 phase='functional gameplay publication';
 const ruleset='arena8-coop-pve';
 const candidate=candidates[mode];
 const bundle=privateDuel ? await privatePetDuelBundle(process.cwd()) : JSON.parse(await readFile('config/gameplay/'+candidate,'utf8'));
 let encounterDurationFixture=null;
 if(captureExtended){
  const ghost=bundle.bosses.find(boss=>boss.mapId==='lantern-necropolis')?.regular;
  assert.equal(bundle.schemaVersion,6);
  assert.equal(ghost?.id,'lantern-necropolis-regular');
  assert.ok(Number.isSafeInteger(ghost.maxHp)&&ghost.maxHp>0&&Number.isSafeInteger(ghost.maxHp*8));
  // A level 60 starter can defeat the authored regular before three Frost
  // jewels spawn. Keep the same combat and RNG inputs with a larger HP pool.
  encounterDurationFixture={authoredMaxHp:ghost.maxHp,fixtureMaxHp:ghost.maxHp*8};
  ghost.maxHp=encounterDurationFixture.fixtureMaxHp;
 }
 const validator=new EngineGameplayBundleValidator(binary);
 let wardenFixture=null;
 if(captureWarden){
  const authored=await validator.validate(ruleset,bundle);
  const warden=bundle.bosses.find(entry=>entry.id==='lantern-necropolis-warden');
  assert.equal(bundle.schemaVersion,6);
  assert.ok(warden&&warden.mapId==='lantern-necropolis');
  const authoredInputs={configId:bundle.configId,bossMaxHp:warden.maxHp,bossAttack:warden.attack,
   attackModel:{...warden.attackModel}};
  // A bounded Warden keeps the authored threshold basis points and phase-two
  // values while making the committed Form II reachable in the capture window.
  bundle.configId='arena8-private-warden-form-capture-v1';
  warden.maxHp=360;
  warden.attack=12;
  warden.attackModel.baseDamage=8;
  warden.attackModel.perRoundDamage=1;
  for(const skill of warden.formSkills){
   skill.attackModel.baseDamage=warden.attackModel.baseDamage;
   skill.attackModel.perRoundDamage=warden.attackModel.perRoundDamage;
  }
  wardenFixture={
   purpose:'Private capture: bound the Ghost Warden so the committed Form II is reachable',
   authoredDigest:authored.digest, authoredInputs,
   fixtureInputs:{configId:bundle.configId,bossMaxHp:warden.maxHp,bossAttack:warden.attack,
    attackModel:{...warden.attackModel}},
  };
 }
 let cinderFixture=null;
 if(captureCinderFixture){
  const authored=await validator.validate(ruleset,bundle);
  const boss=bundle.bosses.find(entry=>entry.id==='cinder-terraces-warden');
  assert.equal(bundle.schemaVersion,6);
  assert.ok(boss&&boss.mapId==='cinder-terraces');
  const tiles=bundle.board.functionalTiles;
  const authoredInputs={
   configId:bundle.configId, manaPerTile:tiles.manaPerTile, ragePerTile:tiles.ragePerTile,
   special:{...tiles.special}, bossMaxHp:boss.maxHp, bossAttack:boss.attack, attackModel:{...boss.attackModel},
  };
  bundle.configId='arena8-private-icarus-cinder-capture-v1';
  tiles.manaPerTile=34;
  tiles.ragePerTile=34;
  tiles.special.mana=34;
  tiles.special.rage=34;
  boss.maxHp=2300;
  boss.attack=18;
  boss.attackModel.baseDamage=18;
  boss.attackModel.perRoundDamage=2;
  cinderFixture={
   purpose:'Private capture: accelerate skill resources and bound the time of the Pyrecrown encounter',
   authoredDigest:authored.digest, authoredInputs,
   fixtureInputs:{
    configId:bundle.configId, manaPerTile:tiles.manaPerTile, ragePerTile:tiles.ragePerTile,
    special:{...tiles.special}, bossMaxHp:boss.maxHp, bossAttack:boss.attack, attackModel:{...boss.attackModel},
   },
  };
 }
 const published=await installGameplayConfig(pool,ruleset,bundle,validator,
  captureCinderFixture?'system:private-icarus-cinder-capture':'system:local-functional-play');
 if(alpha){
  const expected=await validator.validate(ruleset,bundle);
  if(published.digest!==expected.digest||published.engineCapability!==expected.engineCapability)
   throw Error('This alpha profile has a different published gameplay digest');
 }else if(!published.created)throw Error('Expected an empty local gameplay configuration store');
 if(privateDuel)await installPrivateDuelRoster(pool,bundle.privateDuel);
 console.log((published.created?'Published':'Resumed')+' local functional gameplay version '+published.version+' ('+published.digest+')');

 phase='loopback Arena8 API';
 const httpsOrigin='https://127.0.0.1:'+(alpha?.nativePort??await loopbackPort());
 const runtime={
  enabled:true,binary,databaseUrl:runtimeDatabase.toString(),role,caFile:tls.caFile,
  storageKey:alpha?.storageKey??randomBytes(32).toString('hex'),storageKeyId:'local-v1',httpsOrigin,
  certFile:tls.certFile,keyFile:tls.keyFile,
 };
 const config=readConfig({
  NODE_ENV:'test',HOST:'127.0.0.1',DATABASE_URL:database,SESSION_SECRET:alpha?.sessionSecret??randomBytes(48).toString('base64url'),
  ...(alphaCampaign||captureWarden?{LOCAL_COOP_ROOMS:'1'}:{}),
  ...(alphaCampaign?{LOCAL_COOP_NATIVE:'1'}:{}),
  LOCAL_ARENA8_NATIVE:'1',GAMEPLAY_CONFIG_VALIDATOR_BINARY:binary,
  LOCAL_ARENA8_NATIVE_BINARY:binary,LOCAL_ARENA8_NATIVE_DATABASE_URL:runtime.databaseUrl,
  LOCAL_ARENA8_NATIVE_DB_ROLE:role,LOCAL_ARENA8_NATIVE_CA_FILE:runtime.caFile,
  LOCAL_ARENA8_NATIVE_STORAGE_KEY:runtime.storageKey,LOCAL_ARENA8_NATIVE_STORAGE_KEY_ID:runtime.storageKeyId,
  LOCAL_ARENA8_NATIVE_HTTPS_ORIGIN:httpsOrigin,
  LOCAL_ARENA8_NATIVE_TLS_CERT_FILE:runtime.certFile,LOCAL_ARENA8_NATIVE_TLS_KEY_FILE:runtime.keyFile,
 });
 app=await createApp(config,pool,false,{
  petArenaWave1:{enabled:true},petArtifacts:{enabled:true},petArena8Native:privateDuel ? {...runtime,privateDuel:true} : runtime,
 });
 if(alphaCampaign&&!stopping){
  phase='private cooperative settlement worker';
  const logPath=resolve(directory,'settlement-worker.log');
  settlementWorker=await startAlphaSettlementWorker(database,logPath).catch(()=>{
   console.error('Private settlement worker could not start. See '+logPath);
   throw Error('Private settlement worker was unavailable');
  });
  void settlementWorker.closed.then(()=>{
   if(closingWorker)return;
   console.error('Private settlement worker stopped unexpectedly. Reopen Aetheria Alpha to resume.');
   process.exitCode=1;
   stop();
  });
 }
 const endpoint=await app.http.listen({host:'127.0.0.1',port:alpha?.apiPort??0});
 if(!stopping){
  phase='Unity development player';
  const hdDuel=(privateDuel||alphaMode)&&process.env.AETHERIA_DUEL_RESOLUTION==='1080p';
  console.log((captureCinderFixture?'Recording fixture-assisted Icarus versus Pyrecrown with accelerated resources and adjusted Boss stats.':captureCinder?'Recording the packaged native Icarus Cinder Warden battle.':captureFireZone?'Recording a packaged committed FIRE_ZONE.':captureUltimate?'Recording a packaged committed Ultimate.':captureExtended?'Recording natural packaged Frost and Astral feedback with extended local encounter HP.':captureAdvanced?'Recording natural packaged Frost and Astral feedback on the authored encounter.':captureNature?'Recording a packaged natural Ghost Nature cleanse.':capture?'Recording a packaged guest turn.':'Create a guest with Enter local arena.')+' Player log: '+resolve(directory,'player.log'));
  const displayArgs=[
   '-force-glcore','-screen-width',hdDuel?'1920':'1280','-screen-height',hdDuel?'1080':'720','-screen-fullscreen','0',
  ];
  const playerEnvironment={
   ...toolEnvironment(process.env),
   AETHERIA_ARENA8_NATIVE:endpoint,AETHERIA_ARENA8_NATIVE_CA:tls.caFile,AETHERIA_ARENA8_FUNCTIONAL:'1',
  };
  player=spawn(playerBinary,[
   ...displayArgs,
   '-logFile',resolve(directory,'player.log'),
   ...(alphaMode?['-aetheria-private-alpha']:[]),
   ...(privateDuel?['-aetheria-pet-b-duel','-aetheria-duel-profile',resolve(directory,'duel-profile.json')]:[]),
   ...(interactiveIcarus?['-aetheria-icarus-cinder-campaign']:[]),
   ...(captureCinder?['-aetheria-arena8-native-capture',directory,'-aetheria-icarus-cinder-capture']:[]),
   ...(captureCinderFixture?['-aetheria-icarus-cinder-capture-fixture']:[]),
   ...(captureIcarus&&!captureFireZone?['-aetheria-icarus-ultimate']:[]),
   ...(captureFireZone?['-aetheria-arena8-native-capture',directory,'-aetheria-icarus-fire-zone']:
    captureSignature?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-shared-ultimate',
      '-aetheria-signature-pet',signaturePet]:
     captureUltimate?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-shared-ultimate']:
     captureWarden?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-shared-warden']:
    captureAdvanced?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-shared-frost-astral']:
    captureNature?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-shared-nature']:
    capture?['-aetheria-arena8-native-capture',directory,'-aetheria-arena8-functional-turn','-aetheria-arena8-functional-regular']:[]),
  ],{env:{
   ...playerEnvironment,XDG_CONFIG_HOME:profile,
   ...(alphaCampaign?{AETHERIA_ALPHA_LOCAL_SEAT:'1'}:{}),
   ...(alphaMode?{AETHERIA_ALPHA_ROUTE_REQUEST:process.env.AETHERIA_ALPHA_ROUTE_REQUEST,
    AETHERIA_ALPHA_PRESENTATION_FILE:resolve(alpha.directory,'..','presentation.json')}:{}),
   ...(privateDuel?{AETHERIA_DUEL_CHOICES:bundle.privateDuel.petIds.join(',')}:{}),
  },stdio:'ignore'});
  const exited=new Promise((done,fail)=>{player.once('error',fail);player.once('close',done);});
  if(alphaCampaign){
   // Seat clients get their own storage and the same API, without the primary mode switch.
   try{
    await new Promise((done,fail)=>{player.once('spawn',done);player.once('error',fail);});
   }catch(error){stop();await exited.catch(()=>{});throw error;}
   localPlayers=await startAlphaLocalPlayers({
    campaign:alpha.directory,run:directory,binary:playerBinary,
    args:[...displayArgs,'-aetheria-private-alpha'],environment:playerEnvironment,
   }).catch(()=>{
    console.error('Could not open local player requests. Central Plaza is still available.');
   });
  }
  let mapAccess;
  if(captureNature||captureAdvanced||captureUltimate||captureSignature||captureFireZone||captureWarden){
   phase='disposable Ghost map access fixture';
   try{
    mapAccess=await Promise.race([
     prepareGhostNatureMap(pool,directory,()=>stopping||player.exitCode!==null,
      captureSignature||captureWarden?60:captureNature?1:captureLevel,
      captureIcarus||captureSignature||captureWarden,signaturePet,captureWarden),
     exited.then(()=>{throw Error('The player exited before starting the Ghost fixture');}),
    ]);
   }catch(error){
    stop();await exited.catch(()=>{});
    // Fixture assertions never carry credentials; surface them for diagnosis.
    console.error('Ghost map access fixture:', error.message);
    throw error;
   }
  }
  phase='Unity development player';
  const code=await exited;
  if(privateDuel&&!stopping){
   const {rows:matches}=await pool.query(`SELECT p.match_id AS "matchId", p.pet_id AS "petId",
      p.functional_config_digest AS "configDigest", p.status AS "allocationStatus",
      n.status AS "runtimeStatus", n.state_version::int AS "version",
      encode(n.seed_commitment,'hex') AS "seedCommitment",
      encode(n.audit_hash,'hex') AS "auditHash", s.proposal->>'outcome' AS outcome
     FROM platform_native_arena8_matches p LEFT JOIN game_native_matches n ON n.id=p.match_id
     LEFT JOIN game_native_settlements s ON s.match_id=p.match_id
     WHERE p.encounter_id='private-pet-duel' ORDER BY p.created_at,p.match_id`);
   await writeFile(resolve(directory,'duel-matches.json'),JSON.stringify({exitCode:code,matches},null,2)+'\n',{mode:0o600});
  }
  if(captureAdvanced&&!stopping&&(code===0||await access(resolve(directory,'advanced-samples.json')).then(()=>true,error=>{
   if(error.code==='ENOENT')return false;
   throw error;
  }))){
   phase='verify packaged natural Frost and Astral';
   await verifyGhostAdvancedReceipts(pool,directory,published,mapAccess,bundle,candidate,encounterDurationFixture,code===0);
  }
  phase='Unity development player';
  if(!stopping&&code!==0)throw Error('Check the local player log');
  if(captureCinder&&!stopping){
   phase='verify packaged Icarus Cinder match and settlement';
   await verifyIcarusCinder(pool,directory,published,candidate,cinderFixture);
  }
  if(captureFireZone&&!stopping){
   phase='verify packaged committed FIRE_ZONE';
   await verifyGhostFireZoneReceipt(pool,directory,published,mapAccess,bundle,candidate);
  }
  if(captureWarden&&!stopping){
   phase='verify committed Ghost Warden Form II';
   await verifyWardenFormTwo(pool,directory,published,wardenFixture);
  }
  if((captureUltimate||captureSignature)&&!stopping){
   phase='verify packaged committed Ultimate';
   await verifyGhostUltimateReceipt(pool,directory,published,mapAccess,bundle,candidate);
  }
  if(captureNature&&!stopping){
   phase='verify packaged natural Ghost cleanse';
   await verifyGhostNatureReceipt(pool,directory,published,mapAccess,bundle,candidate);
  }
  if(capture&&!stopping){
   phase='verify packaged solo turn';
   const facts=JSON.parse(await readFile(resolve(directory,'native-facts.json'),'utf8'));
   assert.equal(facts.status,'ok');
   assert.equal(facts.ruleset,'arena8-functional-pve');
   assert.equal(facts.version,2);
   assert.equal(facts.participantCount,1);
   assert.equal(facts.boardTiles,64);
   const {rows:[match]}=await pool.query(
    `SELECT functional_config_version::int AS version,functional_config_digest AS digest,
      functional_allocation->>'bossId' AS encounter FROM platform_native_arena8_matches WHERE match_id=$1`,[facts.matchId]);
   assert.equal(match.version,published.version);
   assert.equal(match.digest,published.digest);
   assert.equal(match.encounter,'cinder-terraces-regular');
   const {rows:receipts}=await pool.query(
    `SELECT committed_version::int AS version,encode(receipt_hash,'hex') AS hash FROM game_native_receipts
     WHERE match_id=$1 ORDER BY committed_version`,[facts.matchId]);
   assert.deepEqual(receipts.map(receipt=>receipt.version),[1,2]);
   const frames=[];
   for(const name of ['functional-solo-01-admitted.png','functional-solo-02-playing.png','functional-solo-03-committed-swap.png']){
    const image=await readFile(resolve(directory,name));
    assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(image.readUInt32BE(16),1280);
    assert.equal(image.readUInt32BE(20),720);
    frames.push({name,sha256:createHash('sha256').update(image).digest('hex')});
   }
   assert.equal(new Set(frames.map(frame=>frame.sha256)).size,3);
   await writeFile(resolve(directory,'solo-shared-capture.json'),JSON.stringify({candidate,match,receipts,frames},null,2)+'\n');
  }
 }
}catch(error){
 // Configuration and PostgreSQL errors may contain credentials. Phase names and
 // operating-system error codes are sufficient to locate failures here.
 const detail=phase==='preflight'?(error.code==='ENOENT'?'Build the Linux player and Rust runtime first':error.message):'Check the local prerequisites and player log';
 console.error('Functional Linux play failed during '+phase+'. '+detail+'.');
 process.exitCode=1;
}finally{
 clearTimeout(killTimer);
 process.removeListener('SIGINT',stop);
 process.removeListener('SIGTERM',stop);
 const cleanup=[
  ()=>localPlayers?.stop(),
  ()=>app?.app.close(),
  ()=>{
   closingWorker=true;
   return settlementWorker?.stop();
  },
  ()=>pool?.end(),
  ()=>privateDirectory&&rm(privateDirectory,{recursive:true,force:true}),
 ];
 for(const close of cleanup){
  try{await close();}catch{
   console.error('Functional Linux play could not complete local cleanup.');
   process.exitCode=1;
  }
 }
}
