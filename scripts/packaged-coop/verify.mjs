import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {checkWaterOpening,checkWaterEffect} from '../coop-advanced-publication-probe.mjs';

const root=process.argv[2];
const read=async file=>JSON.parse(await readFile(join(root,file+'.json'),'utf8'));
const environment=await readFile(join(root,'environment.txt'),'utf8');
const expectedSize=environment.match(/(1024x768|1280x720|1920x1080|2560x1440|3840x2160) Gamescope/)?.[1];
assert.ok(expectedSize,'Missing requested player size in the environment receipt');
const before=await read('before-restart'),after=await read('after-restart'),renewed=await read('host-renewed');
assert.equal(before.version,after.version);
assert.deepEqual(after.state,before.state);
assert.equal(before.state.board.length,64);
const screenshots=['07-multiplier-board-before-restart','09-same-multiplier-board-after-reconnect',
 '12-visible-four-seat-reward','21-water-equipped-native-hud'];
if(before.state.ruleset.version===2)screenshots.push('22-water-started-board','23-water-after-host-swap');
for(const name of screenshots){
 const png=await readFile(join(root,name+'.png'));
 assert.ok(png.length>32&&png.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
  png.toString('ascii',12,16)==='IHDR'&&png.toString('ascii',png.length-8,png.length-4)==='IEND',name);
 assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),expectedSize,name+' dimensions');
}
if(before.state.ruleset.version===2){
 const verifier=fileURLToPath(new URL('./board_capture.py',import.meta.url));
 execFileSync('python3',[verifier,join(root,'22-water-started-board.png'),join(root,'23-water-after-host-swap.png')],{stdio:'inherit'});
}
const states=(await Promise.all((await readdir(root)).filter(name=>/^state-\d{3}\.json$/.test(name)).map(name=>read(name.slice(0,-5))))).sort((a,b)=>a.version-b.version);
const stateAt=version=>states.find(s=>s.version===version)?.state;
const version=before.state.ruleset.version;
assert.ok(version===1||version===2);
const field=version===2?'kind':'element';
const vocabulary=version===2?['sword','mana','rage','heart','shield','special']:['fire','water','electric','ghost','ground','light'];
for(const {state} of states.filter(s=>s.state.phase==='playing')){
 assert.equal(state.ruleset.version,version);
 assert.ok(state.board.every(tile=>tile&&vocabulary.includes(tile[field])&&!Object.hasOwn(tile,version===2?'element':'kind')), 'Invalid board contract');
}
const multipliers=before.state.board.filter(tile=>tile.multiplier>1).length;
assert.ok(multipliers>0);
assert.ok(renewed.hostTickets>after.hostTickets);
const actions=await read('player-actions');
const need=[['swap',0],['skill',4],['signature',8],['ultimate',12],['guard',16]];
for(const [kind,turn] of need){
 const receipt=actions.find(a=>a.expectedCtrl===kind&&a.preActionTurn===turn);
 assert.ok(receipt,kind);
 const prior=stateAt(receipt.version-1).participants[0];
 const unit=stateAt(receipt.version).participants[0];
 switch(kind){
  case 'swap': assert.notDeepEqual(stateAt(receipt.version).board,stateAt(receipt.version-1).board);break;
  case 'skill': assert.ok(unit.cooldowns[1]>prior.cooldowns[1]);break;
  case 'signature': assert.ok(unit.cooldowns[2]>prior.cooldowns[2]);break;
  case 'ultimate': assert.ok(unit.cooldowns[3]>prior.cooldowns[3]);break;
  case 'guard': assert.ok(unit.statuses.some(status=>status.kind==='defense-buff'));break;
 }
}
const transformed=states.find(entry=>entry.state.boss.phase===2);
assert.ok(transformed && transformed.state.phase==='playing');
assert.equal(states.at(-1).state.phase,'won');
const rewards=await read('reward-facts');
assert.equal(rewards.count,4);
assert.deepEqual(rewards.rewards,Array.from({length:4},()=>({achievement_points:333,coins:144,exp:105})));
assert.deepEqual(rewards.materialRows,Array.from({length:4},()=>({materials:157})));
const gear=await read('gear-water-facts'),water=await read('water-allocation-facts');
assert.equal(gear.waterRoom.bossId,'tideglass-lagoon-warden');
assert.equal(gear.preUpgrade.upgrade_level,1);
assert.equal(gear.materialsSpent,60);
assert.equal(water.seats,4);
assert.equal(water.petId,'fire-coalwhisk');
const advancedWater=(await readdir(root)).includes('advanced-water-publication.json');
if(advancedWater)assert.notEqual(water.configDigest,before.state.ruleset.configDigest);
else assert.equal(water.configDigest,before.state.ruleset.configDigest);
assert.equal(water.entries.length,1);
assert.equal(water.entries[0].artifactId,gear.preUpgrade.artifact_id);
assert.equal(water.entries[0].definitionId,'core-emberglass');
assert.equal(water.entries[0].upgradeLevel,2);
if(version===2){
 const started=await read('water-started'),swapped=await read('water-swapped');
 if(advancedWater){
  const publication=await read('advanced-water-publication');
  assert.equal(water.configDigest,publication.digest);
  assert.equal(started.state.ruleset.contentHash,publication.contentHash);
  const frost=checkWaterOpening(started.state,publication.bundle);
  assert.deepEqual(started.move,frost.action);
  checkWaterEffect(swapped.state,publication.bundle,frost.matched);
  water.frostTilesMatched=frost.matched;
  water.chillReductionPm=swapped.state.chillReductionPm;
 }
 assert.equal(started.version,1);
 assert.equal(swapped.version,2);
 assert.deepEqual(swapped.receipts,[{host:true,version:1},{host:true,version:2}]);
 assert.equal(started.state.turn,0);
 assert.equal(started.state.activeSeat,0);
 assert.equal(swapped.state.turn,1);
 assert.equal(swapped.state.activeSeat,1);
 assert.notDeepEqual(started.state.board,swapped.state.board);
 assert.equal(swapped.state.participants[0].maxHp,started.state.participants[0].maxHp);
 for(const {state} of [started,swapped]){
  assert.equal(state.phase,'playing');
  assert.equal(state.bossId,gear.waterRoom.bossId);
  assert.equal(state.ruleset.version,advancedWater?4:version);
  assert.equal(state.ruleset.configDigest,water.configDigest);
  assert.equal(state.board.length,64);
  assert.ok(state.board.every(tile=>tile&&(vocabulary.includes(tile.kind)||(advancedWater&&tile.kind==='frost'))&&!Object.hasOwn(tile,'element')));
  assert.equal(state.participants.length,4);
  const host=state.participants[0];
  const comparison=state.participants.find(unit=>unit.seat!==0&&unit.petId===water.petId);
  assert.ok(comparison);
  assert.equal(host.petId,water.petId);
  assert.equal(host.level,comparison.level);
  assert.equal(host.maxHp,comparison.maxHp+water.artifactHp);
 }
 water.startedVersion=started.version;
 water.swapVersion=swapped.version;
 water.boardTiles=swapped.state.board.length;
 water.equippedMaxHp=swapped.state.participants[0].maxHp;
}
const log=(await readFile(join(root,'backend.log'),'utf8')).split('\n');
// Older retained runs used the reward-specific label for the same outcome.
const outcome=log.map(line=>line.match(/^(?:Packaged backend verified|reward rows verified) (.+)$/)).find(Boolean);
assert.ok(outcome, 'Missing verified backend outcome');
const report=JSON.parse(outcome[1]);
assert.equal(report.result,'PASS');
assert.ok(report.scenarios.includes('packaged-player-consumed-a-native-admission-in-the-equipped-water-allocation'));
if(advancedWater)assert.ok(report.scenarios.includes('packaged-host-scored-an-authored-frost-group-and-committed-chill'));
console.log(JSON.stringify({result:'PASS',playerSize:expectedSize,screenshots,boardContract:advancedWater?'advanced-water':version===2?'functional':'elemental',boardTiles:64,multiplierTiles:multipliers,fireVersionBeforeRestart:before.version,
 resumedGeneration:after.generation,extraHostAdmissions:renewed.hostTickets-after.hostTickets,actions:need,
 transformedVersion:transformed.version,fireWonVersion:states.at(-1).version,rewardRows:rewards.count,water},null,2));
