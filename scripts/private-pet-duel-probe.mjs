import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {pureSwap} from './coop-visible-kind-swap.mjs';

const encounter='private-pet-duel';
const kinds=['sword','mana','rage','heart','shield','special','nature','frost','astral'];

// Engineering fixture only. The published release candidates are unmodified.
export function privateDuelFixture(bundle){
 bundle.configId='private-pet-duel-engineering-fixture';
 bundle.privateDuel={petIds:['water-foamcurl','ghost-bellshade'],level:1,maxRounds:18};
 bundle.damage.contributionScalePm=3;
}

function validSwap(action){
 const motion=action.boardMotion;
 const packed=action.boardBefore;
 assert.ok(motion&&packed?.length===128,'The committed acting seat must carry its own board motion');
 const tiles=Array.from({length:64},(_,index)=>kinds[Number(packed[index*2])]);
 const {first,second}=motion;
 assert.equal(Math.abs(first%8-second%8)+Math.abs(Math.floor(first/8)-Math.floor(second/8)),1);
 [tiles[first],tiles[second]]=[tiles[second],tiles[first]];
 assert.ok([first,second].some(cell=>
  [1,8].some(stride=>[-2,-1,0].some(shift=>{
   const start=cell+shift*stride,end=start+2*stride;
   return start>=0&&end<64&&(stride===8||Math.floor(start/8)===Math.floor(end/8))
    &&tiles[start]===tiles[start+stride]&&tiles[start]===tiles[end];
  }))), 'The submitted swap must match the board seen before that action');
}

function chooseAction(state,legalSwap){
 for(const kind of ['ultimate','signature','skill']){
  if(state.abilities.some(ability=>ability.kind===kind&&ability.ready))
   return {kind};
 }
 return pureSwap(state.board,'mana',true)?.action??pureSwap(state.board,'special',true)?.action
  ??pureSwap(state.board,'sword',true)?.action??legalSwap(state.board);
}

export async function verifyPrivatePetDuel({
 pool,published,verdict,members,connections,post,soloAdmission,native,closeMatch,legalSwap,mark,
}){
 const base='/v1/pets/wave-a/arena8/native';
 const request=petId=>({requestId:randomUUID(),boardRuleset:'functional',petId,mapId:encounter,encounterId:encounter});
 assert.equal(verdict.digest,published.digest);
 const {bundle}=published;
 for(const [index,host] of members.entries()){
  const other=members[1-index];
  const rejected=await post(host,base+'/allocate',request(other.petId));
  assert.equal(rejected.statusCode,403,rejected.body);
  const input=request(host.petId);
  const admission=await soloAdmission(input,host);
  assert.equal(admission.contentHash,verdict.soloContentHash);
  assert.equal(admission.clientBuild,'unity-native-v4');
  const {rows:[allocation]}=await pool.query(
   `SELECT boot_id, content_hash, functional_config_version::int AS version,
      functional_config_digest AS digest, functional_allocation AS pin, status
    FROM platform_native_arena8_matches WHERE match_id=$1`,[admission.matchId]);
  assert.deepEqual([allocation.boot_id,allocation.content_hash,allocation.version,allocation.digest,allocation.status],
   [admission.bootId,admission.contentHash,published.version,published.digest,'ACTIVE']);
  assert.equal(allocation.pin.bossId,encounter);
  assert.equal(allocation.pin.seat.ownedPetInstanceId,host.instanceId);
  const match={host,input,row:{match_id:admission.matchId,content_hash:admission.contentHash,boot_id:admission.bootId},
   version:published,admission};
  connections.push(match);
  const initial=await native(match,0,0);
  assert.equal(initial.state.duel,true);
  assert.equal(initial.state.bossId,encounter);
  assert.equal(initial.state.activeSeat,0);
  assert.equal(initial.state.you,0);
  assert.equal(initial.state.pending,null);
  assert.deepEqual(initial.state.participants.map(pet=>pet.petId),[host.petId,other.petId]);
  assert.ok(initial.state.participants.every(pet=>pet.level===1&&pet.mana===0&&pet.rage===0));
  for(const pet of initial.state.participants){
   const canonical=bundle.pets.find(row=>row.id===pet.petId);
   assert.equal(pet.maxHp,canonical.maxHp);
   assert.equal(pet.attack,canonical.attack);
   assert.equal(pet.defense,canonical.defense);
  }
  let current=await native(match,0,initial.version,{kind:'start'});
  assert.equal(current.committed,true,JSON.stringify(current));
  assert.equal(current.state.phase,'playing');
  const seen=[new Set(),new Set()];
  let round=0, boardTrace;
  while(current.state.phase==='playing'){
   assert.ok(round<bundle.privateDuel.maxRounds);
   const before=current;
   const action=chooseAction(current.state,legalSwap);
   const id=randomBytes(16);
   current=await native(match,0,before.version,action,id);
   assert.equal(current.committed,true,JSON.stringify(current));
   assert.equal(current.version,before.version+1);
   assert.equal(current.state.ruleset.configDigest,published.digest);
   assert.equal(current.state.ruleset.contentHash,admission.contentHash);
   const actions=current.state.duelActions;
   assert.ok(actions.length===2||current.state.phase!=='playing'&&actions.length===1);
   assert.equal(actions[0].action,action.kind);
   for(const [seat,entry] of actions.entries()){
    assert.equal(entry.seat,seat);
    seen[seat].add(entry.action);
    if(entry.action==='swap'){
     validSwap(entry);
     const waves=entry.boardMotion.steps.filter(step=>step.clear!=='0000000000000000').length;
     if(entry.boardAfter&&!entry.boardAfter.includes('xx')&&waves>(boardTrace?.waves??0)){
      const {boardBefore,boardAfter,boardMotion}=entry;
      boardTrace={seat,waves,version:current.version,boardBefore,boardAfter,boardMotion};
     }
    }
    if(entry.skillId){
     const pet=bundle.pets.find(row=>row.id===current.state.participants[seat].petId);
     assert.equal(entry.skillId,pet[entry.action]);
    }
   }
   if(round++===0){
    closeMatch(match);
    const reconnected=await native(match,0,0);
    assert.equal(reconnected.version,current.version);
    assert.equal(reconnected.state.duelActions,undefined);
    assert.deepEqual(reconnected.state.board,current.state.board);
    assert.deepEqual(reconnected.state.participants,current.state.participants);
    const replay=await native(match,0,before.version,action,id);
    assert.equal(replay.version,current.version);
    assert.deepEqual(replay.state.duelActions,actions);
   }
  }
  assert.ok(seen[1].has('swap'),'No opposing Pet turn reached the journal');
  assert.ok(['won','lost'].includes(current.state.phase));
  const settle=base+'/matches/'+admission.matchId+'/settle';
  assert.equal((await post(other,settle,{requestId:randomUUID()})).statusCode,403);
  const finished=await post(host,settle,{requestId:randomUUID()});
  assert.equal(finished.statusCode,200,finished.body);
  const serial=finished.json();
  assert.equal(serial.won,current.state.phase==='won');
  assert.deepEqual([serial.coins,serial.exp,serial.materials,serial.firstClear,serial.recruitedPetId],[0,0,0,false,null]);
  const retry=await post(host,settle,{requestId:randomUUID()});
  assert.equal(retry.statusCode,200,retry.body);
  assert.deepEqual(retry.json(),serial);
  const {rows:[receipt]}=await pool.query(
   `SELECT m.status, n.status AS runtime_status, o.delivery_outcome, p.coins,owned.exp,
      (SELECT count(*)::int FROM pet_wave_one_encounters e WHERE e.account_id=m.account_id) AS clears,
      (SELECT count(*)::int FROM pet_wave_one_requests r WHERE r.account_id=m.account_id AND r.request_id=m.match_id) AS grants,
      (SELECT count(*)::int FROM game_native_receipts r WHERE r.match_id=m.match_id AND r.actor_id=m.account_id) AS actions
    FROM platform_native_arena8_matches m JOIN game_native_matches n ON n.id=m.match_id
     JOIN game_native_outbox o ON o.match_id=m.match_id JOIN pet_wave_one_players p ON p.account_id=m.account_id
     JOIN pet_wave_one_owned owned ON owned.account_id=m.account_id AND owned.pet_id=m.pet_id
    WHERE m.match_id=$1`,[admission.matchId]);
  assert.deepEqual(receipt,{status:'CLOSED',runtime_status:'FINISHED',delivery_outcome:'granted',
   coins:0,exp:0,clears:0,grants:1,actions:round+1});
  mark('Authenticated private fixture settled once without progression or rewards',{
   matchId:admission.matchId,bootId:admission.bootId,seats:[host.petId,other.petId],version:published.version,
   digest:published.digest,contentHash:admission.contentHash,outcome:current.state.phase,
   committedVersion:current.version,actions:seen.map(kinds=>[...kinds]),receipt,boardTrace,
  });
  closeMatch(match);
 }
}
