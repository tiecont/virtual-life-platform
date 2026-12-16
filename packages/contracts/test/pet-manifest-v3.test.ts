import {it,expect} from 'vitest';
import {PetMatchContentPinV3Schema} from '../src/pet-manifest-v3';

const fixture={schemaVersion:3,ruleset:'pet-arena-pve-v3',contentHash:'b'.repeat(64),rulesHash:'a'.repeat(64),encounter:'practice-fire',encounterRevision:1,loadout:'starter',level:1,stats:{hp:100,attack:10,defense:5,speed:10}};
it('accepts the shared Rust/TS v3 binding fixture and rejects malformed versions, nested fields and bounds',()=>{
 expect(PetMatchContentPinV3Schema.parse(fixture)).toEqual(fixture);
 for(const change of [{schemaVersion:1},{ruleset:'pet-arena-pve'},{contentHash:'A'.repeat(64)},{rulesHash:'b'.repeat(63)},{loadout:'../invalid'},{encounterRevision:2147483648},{level:101},{level:'1'},{script:{code:'invalid'}},{stats:{...fixture.stats,extra:1}},{stats:{...fixture.stats,hp:1000001}},{stats:{...fixture.stats,defense:-1}}])expect(PetMatchContentPinV3Schema.safeParse({...fixture,...change}).success).toBe(false);
});
