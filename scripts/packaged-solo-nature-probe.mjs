import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';

const encounter='lantern-necropolis-regular';

export async function prepareGhostNatureMap(pool,directory,stopped,level,icarus=false,signaturePet=null,evolutionFixture=false){
 const ready=join(directory,'nature-guest-ready');
 const deadline=Date.now()+60_000;
 for(;;){
  try{await access(ready);break;}
  catch(error){if(error.code!=='ENOENT')throw error;}
  assert.ok(!stopped()&&Date.now()<deadline,'The packaged starter did not initialize');
  await pause(125);
 }
 const {rows:accounts}=await pool.query('SELECT account_id FROM pet_wave_one_players');
 assert.equal(accounts.length,1);
 const [account]=accounts;
 const {rows:owned}=await pool.query(
  'SELECT pet_id,level,exp,source FROM pet_wave_one_owned WHERE account_id=$1 ORDER BY pet_id',[account.account_id]);
 assert.deepEqual(owned.map(pet=>[pet.pet_id,pet.level,pet.exp,pet.source]),[
  ['fire-coalwhisk',1,0,'starter'],['ground-clodkin',1,0,'starter'],['water-dewskip',1,0,'starter'],
 ]);
 const {rows:matches}=await pool.query('SELECT match_id FROM platform_native_arena8_matches');
 assert.deepEqual(matches,[]);
 const {rows:clears}=await pool.query('SELECT map_id FROM pet_wave_one_map_clears');
 assert.deepEqual(clears,[]);
 // The prior chapter marker is a disposable access fixture. Rust still
 // receives the unmodified published opponent, allocation and starter stats.
 await pool.query('INSERT INTO pet_wave_one_map_clears(account_id,map_id) VALUES($1,$2)',
  [account.account_id,'stormcoil-fields']);
 if(icarus){
  assert.equal(level,60);
  await pool.query("INSERT INTO pet_wave_one_owned(account_id,pet_id,level,exp,source) VALUES($1,'pet-v3-fire-icarus',$2,0,'gacha')",[account.account_id,level]);
 }else if(level!==1){
  // Engineering fixture: the published roster level for a form capture.
  assert.ok(Number.isInteger(level)&&level>=1&&level<=60,'the fixture level must be a supported Pet level');
  const boosted=await pool.query("UPDATE pet_wave_one_owned SET level=$2 WHERE account_id=$1 AND pet_id='fire-coalwhisk'",
   [account.account_id,level]);
  assert.equal(boosted.rowCount,1);
 }
 if(signaturePet){
  assert.match(signaturePet,/^[a-z][a-z0-9-]{2,63}$/);
  await pool.query("INSERT INTO pet_wave_one_owned(account_id,pet_id,level,exp,source) VALUES($1,$2,60,0,'gacha') ON CONFLICT (account_id,pet_id) DO UPDATE SET level=EXCLUDED.level",
   [account.account_id,signaturePet]);
 }
 if(evolutionFixture){
  // The authored Fire first clear grants 500 EXP. Start at Lv38 so that
  // this victory reaches exactly Lv40 on the unchanged progression curve.
  await pool.query("UPDATE pet_wave_one_owned SET level=38,exp=0 WHERE account_id=$1 AND pet_id='fire-coalwhisk'",[account.account_id]);
 }
 const fixture={accountId:account.account_id,mapClear:'stormcoil-fields',purpose:signaturePet?'Private granted S-rank Pet and Ghost chapter access':icarus?'Private owned Icarus and Ghost chapter access':level===60?'Ghost chapter access only':'Ghost chapter access and Pet form level fixture',owned,signaturePet,
  playerLevel:level,levelFixture:icarus?'Private test-owned Icarus level 60, published growth':level===1?null:'Coalwhisk at supported level 60 with published growth'};

 await writeFile(join(directory,'nature-map-access.json'),JSON.stringify(fixture,null,2)+'\n',{mode:0o600});
 await writeFile(join(directory,'nature-map-access-ready'),'fixture recorded\n',{mode:0o600});
 return fixture;
}

function commandUuid(receipt){
 const bytes=Buffer.from(receipt,'base64');
 assert.equal(bytes.length,16);
 const hex=bytes.toString('hex');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

// Hash the three canonical native event fields used by this probe. The
// stored receipt and event contents remain encrypted and unmodified.
function nativeEventHash(kind,seat,value){
 const name=Buffer.from(kind);
 const prefix=Buffer.alloc(10);
 prefix.writeUInt8(6);
 prefix.writeUInt32BE(3,1);
 prefix.writeUInt8(5,5);
 prefix.writeUInt32BE(name.length,6);
 const count=amount=>{
  if(amount===null)return Buffer.from([0]);
  const bytes=Buffer.alloc(9);
  bytes.writeUInt8(3);
  bytes.writeBigUInt64BE(BigInt(amount),1);
  return bytes;
 };
 return createHash('sha256').update(Buffer.from('VL-CANON\x01')).update(prefix).update(name)
  .update(count(seat)).update(count(value)).digest('hex');
}

async function receiptEvents(pool,matchId,version){
 const {rows}=await pool.query(
  `SELECT event_index,encode(event_hash,'hex') AS hash
     FROM game_native_events WHERE match_id=$1 AND state_version=$2 ORDER BY event_index`,[matchId,version]);
 assert.ok(rows.length>0);
 return rows;
}

export async function verifyGhostNatureReceipt(pool,directory,published,fixture,bundle,candidate){
 const read=async name=>JSON.parse(await readFile(join(directory,name),'utf8'));
 const player=await read('native-facts.json');
 assert.equal(player.status,'ok');
 assert.equal(player.ruleset,'arena8-functional-pve');
 assert.equal(player.participantCount,1);
 const sample=await read('nature-capture.json');
 assert.equal(sample.matchId,player.matchId);
 assert.equal(sample.rulesetVersion,4);
 assert.equal(sample.configDigest,published.digest);
 assert.ok(sample.firstWaveNature>=3);
 assert.deepEqual([sample.eventKind,sample.eventSeat,sample.eventValue],['nature-cleanse',0,1]);
 assert.equal(sample.before.vulnerability,bundle.bosses.find(row=>row.regular?.id===encounter).regular.attackModel.vulnerability.valuePm);
 assert.ok(sample.before.turns>0);
 assert.equal(sample.hudLabel,'−1');
 const events=await receiptEvents(pool,sample.matchId,sample.after.version);
 const cleansed=events.find(row=>row.hash===nativeEventHash('nature-cleanse',0,1));
 assert.ok(cleansed);
 let reapplied=null;
 if(sample.after.vulnerability!==0){
  assert.equal(sample.after.vulnerability,sample.before.vulnerability);
  assert.equal(sample.before.pending,1);
  reapplied=events.find(row=>row.event_index>cleansed.event_index
   &&row.hash===nativeEventHash('vulnerability',0,sample.after.vulnerability));
  assert.ok(reapplied,'A new boss impact must authoritatively reapply any remaining Vulnerability');
 }

 assert.equal(sample.after.version,sample.before.version+1);
 assert.equal(sample.after.version,player.version);
 const kinds=new Set(bundle.board.functionalTiles.spawnWeights.map(row=>row.kind));
 for(const frame of [sample.before,sample.after]){
  assert.equal(frame.board.length,64);
  assert.ok(frame.board.every(kind=>kinds.has(kind)||kind===null&&['won','lost'].includes(frame.phase)));
 }
 const {rows:[match]}=await pool.query(
  `SELECT account_id,content_hash,level::int AS level,functional_config_version::int AS version,functional_config_digest AS digest,
     functional_allocation->>'bossId' AS encounter FROM platform_native_arena8_matches WHERE match_id=$1`,[sample.matchId]);
 assert.deepEqual(match,{
  account_id:fixture.accountId,content_hash:sample.contentHash,level:fixture.playerLevel,
  version:published.version,digest:published.digest,encounter,
 });
 const {rows:receipts}=await pool.query(
  `SELECT committed_version::int AS version,actor_id,command_id,encode(receipt_hash,'hex') AS hash
     FROM game_native_receipts WHERE match_id=$1 ORDER BY committed_version`,[sample.matchId]);
 assert.deepEqual(receipts.map(row=>row.version),Array.from({length:sample.after.version},(_,index)=>index+1));
 assert.ok(receipts.every(row=>row.actor_id===fixture.accountId));
 assert.equal(receipts.at(-1).command_id,commandUuid(sample.receiptId));

 const frames=[];
 for(const name of ['nature-solo-01-started.png','nature-solo-02-before.png','nature-solo-03-cleanse.png']){
  const image=await readFile(join(directory,name));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  frames.push({name,sha256:createHash('sha256').update(image).digest('hex')});
 }
 assert.equal(new Set(frames.map(frame=>frame.sha256)).size,frames.length);
 const verified={candidate,match,mapAccess:fixture.purpose,clearedMapFixture:fixture.mapClear,
  playerLevel:fixture.playerLevel,levelFixture:fixture.levelFixture,sample,journalOrder:{cleansed,reapplied},receipts,frames};
 await writeFile(join(directory,'solo-shared-nature-verification.json'),JSON.stringify(verified,null,2)+'\n',{mode:0o600});
}

export async function verifyGhostAdvancedReceipts(pool,directory,published,fixture,bundle,candidate,encounterDurationFixture,complete){
 const read=async name=>JSON.parse(await readFile(join(directory,name),'utf8'));
 const player=await read('native-facts.json');
 assert.equal(player.status,complete?'ok':'partial');
 assert.equal(player.ruleset,'arena8-functional-pve');
 assert.equal(player.participantCount,1);
 const {samples,encounterMaxHp}=await read('advanced-samples.json');
 if(encounterDurationFixture)assert.equal(encounterMaxHp,encounterDurationFixture.fixtureMaxHp);
 assert.equal(bundle.bosses.find(boss=>boss.regular?.id===encounter).regular.maxHp,encounterMaxHp);
 assert.ok(complete?samples.length===3:samples.length>=1&&samples.length<=2);
 assert.deepEqual(samples.map(sample=>sample.kind),['chill-armed','chill-consumed','astral-upgrade'].slice(0,samples.length));
 const [armed,consumed,astral]=samples;
 assert.ok(bundle.advancedJewels.frostReductionPm.includes(armed.value));
 const matched=await receiptEvents(pool,player.matchId,armed.version);
 const frostSizes=Array.from({length:62},(_,index)=>index+3).filter(size=>
  bundle.advancedJewels.frostReductionPm[Math.min(size,5)-3]===armed.value);
 const possibleArms=new Set(frostSizes.map(size=>nativeEventHash('matched-frost',0,size)));
 const frostMatch=matched.find(row=>possibleArms.has(row.hash));
 assert.ok(frostMatch,'Expected a committed Frost match');
 assert.equal(armed.hudLabel,'−'+armed.value/10+'%');
 const journalOrder={frostMatch};
 if(consumed){
  assert.equal(consumed.value,armed.value);
  assert.equal(consumed.afterChill,0);
  assert.equal(consumed.hudLabel,armed.hudLabel);
  const sameReceipt=armed.version===consumed.version;
  if(sameReceipt){
   assert.equal(armed.afterChill,0);
   assert.equal(armed.receiptId,consumed.receiptId);
  }else{
   assert.equal(armed.afterChill,armed.value);
   assert.equal(consumed.beforeChill,armed.value);
   assert.equal(consumed.first,-1);
  }
  const applied=sameReceipt?matched:await receiptEvents(pool,player.matchId,consumed.version);
  const frostConsumed=applied.find(row=>row.hash===nativeEventHash('chill-consumed',null,consumed.value));
  assert.ok(frostConsumed,'Expected a committed Chill consumption');
  assert.ok(!sameReceipt||frostMatch.event_index<frostConsumed.event_index);
  Object.assign(journalOrder,{frostConsumed,sameReceipt});
 }else assert.equal(armed.afterChill,armed.value);
 if(astral){
  assert.ok(astral.value>=2&&astral.cell>=0&&astral.cell<64);
  assert.equal(astral.afterMultipliers[astral.cell],astral.value);
  assert.equal(astral.hudLabel,'×'+astral.value);
  const amplified=await receiptEvents(pool,player.matchId,astral.version);
  const astralGroups=new Set(Array.from({length:62},(_,index)=>nativeEventHash('matched-astral',0,index+3)));
  const astralMatch=amplified.find(row=>astralGroups.has(row.hash));
  const astralUpgrade=amplified.find(row=>row.event_index>astralMatch?.event_index
   &&row.hash===nativeEventHash('astral-upgrade',0,astral.value));
  assert.ok(astralMatch&&astralUpgrade,'Expected journal commitments to matching and upgrading Astral');
  const earlyMax=Math.max(...bundle.multiplier.schedule.filter(stage=>stage.from<=astral.beforeTurn)
   .flatMap(stage=>stage.tiers.map(row=>row.multiplier)));
  assert.ok(astral.value<=earlyMax);
  Object.assign(journalOrder,{astralMatch,astralUpgrade});
 }

 const {rows:[match]}=await pool.query(
  `SELECT account_id,content_hash,level::int AS level,functional_config_version::int AS version,functional_config_digest AS digest,
     functional_allocation->>'bossId' AS encounter FROM platform_native_arena8_matches WHERE match_id=$1`,[player.matchId]);
 assert.deepEqual(match,{
  account_id:fixture.accountId,content_hash:armed.contentHash,level:fixture.playerLevel,
  version:published.version,digest:published.digest,encounter,
 });
 const {rows:receipts}=await pool.query(
  `SELECT committed_version::int AS version,actor_id,command_id,encode(receipt_hash,'hex') AS hash
     FROM game_native_receipts WHERE match_id=$1 AND committed_version<=$2 ORDER BY committed_version`,[player.matchId,player.version]);
 assert.deepEqual(receipts.map(row=>row.version),Array.from({length:player.version},(_,index)=>index+1));
 assert.ok(receipts.every(row=>row.actor_id===fixture.accountId));
 const known=new Set(bundle.board.functionalTiles.spawnWeights.map(row=>row.kind));
 const frames=[];
 for(const sample of samples){
  assert.equal(sample.matchId,player.matchId);
  assert.equal(sample.configDigest,published.digest);
  assert.equal(sample.contentHash,match.content_hash);
  assert.equal(sample.version,sample.beforeVersion+1);
  assert.equal(receipts[sample.version-1].command_id,commandUuid(sample.receiptId));
  assert.equal(sample.beforeKinds.length,64);
  assert.equal(sample.afterKinds.length,64);
  assert.ok(sample.beforeKinds.every(kind=>known.has(kind)));
  const terminal=['won','lost'].includes(sample.phase);
  assert.ok(sample.afterKinds.every(kind=>known.has(kind)||terminal&&(kind===null||kind==='')));
  for(const multipliers of [sample.beforeMultipliers,sample.afterMultipliers])
   assert.equal(multipliers.length,64);
  const name='advanced-solo-'+sample.kind+'.png';
  const image=await readFile(join(directory,name));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  frames.push({name,sha256:createHash('sha256').update(image).digest('hex')});
 }
 assert.ok(samples.at(-1).version<=player.version);
 if(complete)assert.equal(astral.version,player.version);
 const qualification=encounterDurationFixture?'extended-duration-technical':'authored-encounter';
 const verified={result:complete?'PASS':'PARTIAL',candidate,qualification,match,mapAccess:fixture.purpose,clearedMapFixture:fixture.mapClear,
  playerLevel:fixture.playerLevel,levelFixture:fixture.levelFixture,
  encounterDurationFixture,samples,journalOrder,receipts,frames};
 await writeFile(join(directory,complete?'solo-shared-frost-astral-verification.json':'solo-shared-frost-astral-partial.json'),
  JSON.stringify(verified,null,2)+'\n',{mode:0o600});
}

export async function verifyGhostUltimateReceipt(pool,directory,published,fixture,bundle,candidate){
 const read=async name=>JSON.parse(await readFile(join(directory,name),'utf8'));
 const player=await read('native-facts.json');
 const sample=await read('ultimate-receipt.json');
 assert.equal(player.status,'ok');
 assert.equal(player.ruleset,'arena8-functional-pve');
 assert.equal(player.participantCount,1);
 assert.equal(sample.matchId,player.matchId);
 assert.equal(sample.version,player.version);
 assert.equal(sample.configDigest,published.digest);
 assert.equal(sample.version,sample.beforeVersion+1);
 assert.equal(sample.guardTurns,sample.beforeVersion-1);
 assert.equal(sample.turnTimeoutMilliseconds,15000);
 assert.equal(sample.refreshSuppressed,true);
 assert.equal(sample.refreshedVersion,sample.version);
 assert.ok(sample.committedDeadlineUnixMs>0);
 assert.equal(sample.refreshedDeadlineUnixMs,sample.committedDeadlineUnixMs);
 assert.equal(sample.eyebrow,'Ultimate Skill');
 const abilityTitle=id=>{const prefix=sample.pet+'-';const name=id.startsWith(prefix)?id.slice(prefix.length):id;
  const title=name.replaceAll('-',' ');return title.charAt(0).toUpperCase()+title.slice(1);};
 assert.equal(sample.hudLabel,abilityTitle(sample.ability));
 if(fixture.purpose==='Private owned Icarus and Ghost chapter access') assert.equal(sample.pet,'pet-v3-fire-icarus');
 const pet=bundle.pets.find(row=>row.id===sample.pet);
 assert.equal(sample.cardEyebrow,(pet.powerClass==='s'?'Signature Ultimate':'Ultimate Skill').toUpperCase());
 const form=(pet.forms??[]).filter(row=>row.unlockLevel<=fixture.playerLevel).at(-1);
 const ultimate=bundle.skills.find(row=>row.id===(form?.ultimate??pet.ultimate));
 assert.equal(sample.ability,ultimate.id);
 assert.equal(sample.rageBefore,ultimate.rageCost);
 assert.ok(sample.rageAfter<sample.rageBefore);
 assert.equal(sample.cooldownBefore,0);
 assert.ok(sample.cooldownAfter>0&&sample.cooldownAfter<=ultimate.cooldownTurns);
 assert.ok(sample.bossHealthAfter<sample.bossHealthBefore);

 const receipt=await verifyGhostAbilityJournal(pool,sample,published,fixture);
 const frames=await committedFrames(directory,'ultimate-solo');
 await writeFile(join(directory,'solo-shared-ultimate-verification.json'),
  JSON.stringify({candidate,receipt,mapAccess:fixture.purpose,playerLevel:fixture.playerLevel,levelFixture:fixture.levelFixture,sample,frames},null,2)+'\n',{mode:0o600});
}


// A real Ghost Warden must commit exactly one Form II transformation and keep
// the committed state across a fresh readmission.
export async function verifyWardenFormTwo(pool,directory,published,fixture){
 const read=async name=>JSON.parse(await readFile(join(directory,name),'utf8'));
 const player=await read('native-facts.json');
 const sample=await read('warden-form-receipt.json');
 assert.equal(player.status,'ok');
 assert.equal(player.ruleset,'arena8-functional-pve');
 assert.equal(player.participantCount,1);
 assert.equal(sample.matchId,player.matchId);
 assert.equal(sample.configDigest,published.digest);
 assert.equal(sample.boss,'lantern-necropolis-warden');
 assert.equal(sample.pet,'pet-v3-fire-icarus');
 assert.equal(sample.level,60);
 assert.equal(sample.beforePhase,1);
 assert.equal(sample.afterPhase,2);
 assert.equal(sample.refreshedPhase,2);
 assert.equal(sample.transformations,1,'the Warden must transform exactly once');
 assert.equal(sample.version,sample.triggerVersion+1,'the transformation must commit on exactly one action');
 assert.ok(sample.beforeHealth>sample.thresholdHealth);
 assert.ok(sample.afterHealth>0);
 assert.ok(sample.cardMounted,'the committed form change must mount the card');
 assert.ok(typeof sample.cardTitle==='string'&&sample.cardTitle.length>0);
 assert.ok(typeof sample.ultimateTitle==='string'&&sample.ultimateTitle.length>0);
 assert.equal(sample.formLabel,'Form II');
 assert.equal(sample.formLabelAfterReconnect,'Form II');
 assert.equal(sample.cardGoneAfterReconnect,true,'the card must not replay on reconnect');
 assert.notEqual(fixture.authoredDigest,published.digest);
 assert.ok(['won','lost'].includes(sample.terminal));
 assert.equal(player.phase,sample.terminal);
 assert.ok(sample.terminalVersion>sample.version);
 const {rows:attackEvents}=await pool.query(
  'SELECT state_version::int AS version,encode(event_hash,\'hex\') AS hash FROM game_native_events WHERE match_id=$1',
  [sample.matchId]);
 assert.ok(attackEvents.some(row=>row.version<sample.version&&row.hash===nativeEventHash('lantern-strike',null,1)));
 assert.ok(attackEvents.some(row=>row.version>sample.version&&row.hash===nativeEventHash('vulnerability-strike',null,2)));
 assert.deepEqual([sample.settledLevel,sample.trainedSkill,sample.trainedLevel,sample.evolvedCastPowerPm],
  [40,'fire-coalwhisk-ember-nova',2,1100]);
 assert.ok(sample.earnedExp>0&&sample.evolvedCastVersion>1);
 const {rows:[owned]}=await pool.query(
  "SELECT owned_pet_instance_id AS id,level,exp FROM pet_wave_one_owned WHERE pet_id='fire-coalwhisk'");
 assert.equal(owned.level,40);
 const {rows:levels}=await pool.query(
  'SELECT skill_id AS id,level FROM coop_skill_levels WHERE owned_pet_instance_id=$1 ORDER BY skill_id',[owned.id]);
 assert.deepEqual(levels,[{id:'fire-coalwhisk-ember-lance',level:2},{id:'fire-coalwhisk-ember-nova',level:2}]);
 const {rows:allocations}=await pool.query(
  "SELECT match_id, functional_allocation->'seat' AS seat FROM platform_native_arena8_matches WHERE match_id=ANY($1::uuid[])",
  [[sample.evolutionMatchId,sample.evolvedMatchId]]);
 for(const [id,level,skillId] of [[sample.evolutionMatchId,38,'fire-coalwhisk-ember-lance'],
  [sample.evolvedMatchId,40,'fire-coalwhisk-ember-nova']]){
  const seat=allocations.find(row=>row.match_id===id)?.seat;
  assert.equal(seat?.petLevel,level);
  assert.deepEqual(seat.skillLevels,[{skillId,level:2}]);
 }
 const {rows:[evolutionReward]}=await pool.query('SELECT response FROM pet_wave_one_requests WHERE request_id=$1',[sample.evolutionMatchId]);
 assert.equal(evolutionReward.response.won,true);
 assert.equal(evolutionReward.response.exp,sample.earnedExp);
 const frames=[];
 for(const name of ['evolution-01-form-two.png','evolution-02-ember-nova.png','warden-01-admitted.png','warden-02-phase-one.png',
  'warden-03-ultimate.png','warden-03-form-two.png','warden-04-readmitted.png','warden-05-result.png']){
  const image=await readFile(join(directory,name));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  frames.push({name,sha256:createHash('sha256').update(image).digest('hex')});
 }
 const {rows:[match]}=await pool.query(
  'SELECT encounter_id, functional_config_digest AS digest FROM platform_native_arena8_matches WHERE match_id=$1',
  [sample.matchId]);
 assert.ok(['lantern-necropolis-boss','lantern-necropolis-warden'].includes(match.encounter_id));
 assert.equal(match.digest,published.digest);
 await writeFile(join(directory,'warden-form-verification.json'),
  JSON.stringify({candidate:published.digest,fixture,sample,frames},null,2)+'\n',{mode:0o600});
}

export async function verifyGhostFireZoneReceipt(pool,directory,published,fixture,bundle,candidate){
 const read=async name=>JSON.parse(await readFile(join(directory,name),'utf8'));
 const player=await read('native-facts.json');
 const sample=await read('fire-zone-receipt.json');
 assert.equal(player.status,'ok');
 assert.equal(player.ruleset,'arena8-functional-pve');
 assert.equal(player.participantCount,1);
 assert.equal(player.boardTiles,64);
 assert.equal(sample.matchId,player.matchId);
 assert.equal(sample.version,player.version);
 assert.equal(sample.configDigest,published.digest);
 assert.equal(sample.version,sample.beforeVersion+1);
 assert.equal(sample.refreshedVersion,sample.version);
 assert.ok(sample.committedDeadlineUnixMs>0);

 assert.equal(sample.pet,'pet-v3-fire-icarus');
 const pet=bundle.pets.find(row=>row.id===sample.pet);
 const ability=bundle.skills.find(row=>row.id===pet.fireZone);
 assert.equal(ability.kind,'fire-zone');
 assert.equal(ability.effect.kind,'damage-over-time');
 assert.equal(sample.ability,ability.id);
 assert.equal(sample.manaBefore-sample.manaAfter,ability.manaCost);
 assert.ok(sample.cooldownAfter>0&&sample.cooldownAfter<=ability.cooldownTurns);
 assert.equal(sample.activeTurns,ability.effect.durationTurns-1);
 assert.equal(sample.hudLabel,'Fire Zone · '+sample.activeTurns+(sample.activeTurns===1?' turn':' turns'));
 // The projected zone is the engine's centered four-by-four region on the eight-by-eight board.
 assert.deepEqual(sample.cells,Array.from({length:16},(_,index)=>18+Math.floor(index/4)*8+index%4));

 const receipt=await verifyGhostAbilityJournal(pool,sample,published,fixture);
 const frames=await committedFrames(directory,'fire-zone-solo');
 await writeFile(join(directory,'solo-shared-fire-zone-verification.json'),
  JSON.stringify({candidate,receipt,mapAccess:fixture.purpose,playerLevel:fixture.playerLevel,sample,frames},null,2)+'\n',{mode:0o600});
}

async function verifyGhostAbilityJournal(pool,sample,published,fixture){
 const {rows:[receipt]}=await pool.query(
  `SELECT m.account_id,m.content_hash,m.level::int AS level,m.functional_config_version::int AS version,m.functional_config_digest AS digest,
     m.functional_allocation->>'bossId' AS encounter,r.actor_id,encode(r.receipt_hash,'hex') AS hash,
     (SELECT count(*)::int FROM game_native_receipts all_receipts WHERE all_receipts.match_id=m.match_id) AS receipt_count
   FROM platform_native_arena8_matches m JOIN game_native_receipts r ON r.match_id=m.match_id
   WHERE m.match_id=$1 AND r.command_id=$2 AND r.committed_version=$3`,
  [sample.matchId,commandUuid(sample.receiptId),sample.version]);
 assert.equal(receipt.account_id,fixture.accountId);
 assert.equal(receipt.actor_id,fixture.accountId);
 assert.equal(receipt.content_hash,sample.contentHash);
 assert.equal(receipt.level,fixture.playerLevel);
 assert.equal(receipt.version,published.version);
 assert.equal(receipt.digest,published.digest);
 assert.equal(receipt.encounter,encounter);
 assert.equal(receipt.receipt_count,sample.version);

 return receipt;
}

async function committedFrames(directory,prefix){
 const frames=[];
 for(const name of ['01-ready','02-committed','03-readmitted'].map(suffix=>prefix+'-'+suffix+'.png')){
  const image=await readFile(join(directory,name));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  frames.push({name,sha256:createHash('sha256').update(image).digest('hex')});
 }
 assert.equal(new Set(frames.map(frame=>frame.sha256)).size,frames.length);
 return frames;
}
