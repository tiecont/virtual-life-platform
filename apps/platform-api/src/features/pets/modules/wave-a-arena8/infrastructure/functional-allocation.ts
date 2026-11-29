import type {Pool} from 'pg';
import {gameplayEngineBinding} from '@aetheria/contracts';
import {bindArtifactLoadout,readArtifactSeat} from '../../../../coop/modules/match/domain/loadout';
import type {CoopSkillService} from '../../../../coop/modules/skills/application/service';
import type {GameplayBundleValidator} from '../../../../gameplay/modules/config/infrastructure/engine-validator';
import {GameplayConfigStore,type GameplayVersion} from '../../../../gameplay/modules/config/infrastructure/version-store';
import {readOwnedArtifactLoadouts} from '../../wave-a-artifacts/infrastructure/store';
import type {NativeArena8MatchRecord} from '../application/native-provisioner';
import {PRIVATE_DUEL_ENCOUNTER,forbidden,invalid,readOwnedArena8Allocation,unavailable,type AllocateInput} from '../application/allocation';

import {campaignRoute,isCampaignRoute} from '../../campaign-routes/domain/published-route';
import {assertCampaignPrerequisite} from '../../campaign-routes/infrastructure/progress-store';

const RULESET='arena8-coop-pve';
const stableId=/^[a-z][a-z0-9-]{2,63}$/;

function soloEncounter(bundle:Record<string,unknown>,mapId:string,encounterId:string,allowPrivateDuel:boolean):string{
  if(bundle.privateDuel!==undefined||encounterId===PRIVATE_DUEL_ENCOUNTER||mapId===PRIVATE_DUEL_ENCOUNTER){
    if(!allowPrivateDuel||!bundle.privateDuel||mapId!==PRIVATE_DUEL_ENCOUNTER||encounterId!==PRIVATE_DUEL_ENCOUNTER)
      throw unavailable('Private Pet duel configuration is unavailable');
    return PRIVATE_DUEL_ENCOUNTER;
  }
  if(isCampaignRoute(encounterId))return campaignRoute(bundle,encounterId,'solo',mapId).id;
  const catalog=Array.isArray(bundle.bosses)?bundle.bosses:[];
  const selected=catalog.find(candidate=>candidate?.mapId===mapId);
  if(encounterId===mapId+'-regular'&&selected?.regular?.id===encounterId&&selected.regular.rewardPolicy)
    return encounterId;
  if(encounterId===mapId+'-boss'&&selected?.rewardPolicy&&(bundle.schemaVersion===6||bundle.schemaVersion===7||selected.solo)&&
    typeof selected.id==='string'&&stableId.test(selected.id))
    return selected.id;
  throw unavailable('This encounter has no published functional solo profile');
}

export class FunctionalSoloAllocation {
  constructor(
    private readonly db:Pick<Pool,'connect'|'query'>,
    private readonly skills:CoopSkillService,
    private readonly validator:GameplayBundleValidator,
    private readonly store=new GameplayConfigStore(),
    private readonly allowPrivateDuel=false,
  ){}

  private async verify(published:GameplayVersion|undefined){
    const binding=gameplayEngineBinding(published?.bundle.schemaVersion);
    if(!published?.publishedAt||!binding?.soloVersion||published.engineCapability!==binding.capability||!published.contentDigest)
      throw unavailable('Published functional solo configuration is unavailable');
    const verdict=await this.validator.validate(RULESET,published.bundle).catch(()=>{
      throw unavailable('Published functional solo configuration is invalid');
    });
    if(verdict.engineCapability!==published.engineCapability||verdict.digest!==published.contentDigest||!verdict.soloContentHash)
      throw unavailable('Published functional solo config does not match its engine binding');
    return {bundle:published.bundle,configVersion:published.version,configDigest:verdict.digest,contentHash:verdict.soloContentHash};
  }

  async allocate(accountId:string,input:AllocateInput){
    const routeRequested=isCampaignRoute(input.encounterId);
    const duelRequested=input.mapId===PRIVATE_DUEL_ENCOUNTER&&input.encounterId===PRIVATE_DUEL_ENCOUNTER;
    if(duelRequested&&!this.allowPrivateDuel)throw unavailable('Private Pet duel is unavailable');
    if(!duelRequested&&!routeRequested&&input.encounterId!==input.mapId+'-boss'&&input.encounterId!==input.mapId+'-regular')
      throw invalid('Encounter does not belong to the functional solo map');
    const tx=await this.db.connect();
    let published:GameplayVersion|undefined,seat:Awaited<ReturnType<typeof readOwnedArtifactLoadouts>>[number];
    let skillLevels:Awaited<ReturnType<CoopSkillService['allocationLevels']>>[number]|undefined;
    try{
      await tx.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      if(!duelRequested&&!routeRequested)await readOwnedArena8Allocation(tx,accountId,input);
      const selection=await this.store.active(tx,RULESET);
      published=selection?await this.store.read(tx,RULESET,selection.version):undefined;
      if(!published||!gameplayEngineBinding(published.bundle.schemaVersion)?.soloVersion)throw unavailable('Published functional solo configuration is unavailable');
      if(routeRequested)
        await assertCampaignPrerequisite(tx,accountId,campaignRoute(published.bundle,input.encounterId,'solo',input.mapId));
      const owner=(await tx.query<{id:string}>(
        'SELECT owned_pet_instance_id AS id FROM pet_wave_one_owned WHERE account_id=$1 AND pet_id=$2',
        [accountId,input.petId],
      )).rows[0];
      if(!owner)throw forbidden('Pet is not owned');
      if(duelRequested){
        const duel=published.bundle.privateDuel as {petIds?:unknown;level?:unknown}|undefined;
        if(!duel||!Array.isArray(duel.petIds)||!duel.petIds.includes(input.petId))
          throw forbidden('Pet is outside the private match roster');
        if(typeof duel.level!=='number')throw unavailable('Private Pet duel level is unavailable');
        seat={account:accountId,petId:input.petId,ownedPetInstanceId:owner.id,petLevel:duel.level,entries:[]};
      }else{
        const [owned]=await readOwnedArtifactLoadouts(tx,[{account:accountId,petId:input.petId,ownedPetInstanceId:owner.id}]);
        if(!owned)throw forbidden('Pet is not owned');
        seat=owned;
        [skillLevels]=await this.skills.allocationLevels(published.bundle,[{instanceId:owner.id,petId:input.petId}],tx);
      }
      await tx.query('COMMIT');
    }catch(error){
      await tx.query('ROLLBACK');throw error;
    }finally{tx.release();}
    const {bundle,contentHash,configVersion,configDigest}=await this.verify(published);
    const {entries,...identity}=seat;
    const bound=readArtifactSeat({
      ...identity,...(skillLevels?.length?{skillLevels}:{}),loadout:bindArtifactLoadout(configDigest,identity,entries),
    },configDigest);
    return {
      contentHash,bundle,pin:{configVersion,configDigest,bossId:soloEncounter(bundle,input.mapId,input.encounterId,this.allowPrivateDuel),seat:bound},
    };
  }

  async load(record:NativeArena8MatchRecord){
    const pin=record.functional;
    if(!pin)throw unavailable('Pinned functional solo configuration is unavailable');
    const verified=await this.verify(await this.store.read(this.db,RULESET,pin.configVersion));
    if(verified.configDigest!==pin.configDigest||verified.contentHash!==record.contentHash||soloEncounter(verified.bundle,record.mapId,record.encounterId,this.allowPrivateDuel)!==pin.bossId)
      throw unavailable('Pinned functional solo configuration does not match the allocation');
    return verified.bundle;
  }
}
