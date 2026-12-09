import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const sharedBoardConfig = 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json';
export const privatePetDuelPatch = 'config/gameplay/private/pet-b-duel.candidate.json';

// Compose source-controlled inputs. The runtime validates the resulting bundle before publication.
export async function privatePetDuelBundle(root) {
  const read = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
  const [shared, patch] = await Promise.all([read(sharedBoardConfig), read(privatePetDuelPatch)]);
  return {
    ...shared,
    configId: patch.configId,
    damage: { ...shared.damage, ...patch.damage },
    skills: patch.skills ? [...shared.skills, ...patch.skills] : shared.skills,
    pets: shared.pets.map(pet => patch.privateDuel.petIds.includes(pet.id)
      ? {
          ...pet,
          maxHp: patch.maxHp[pet.id],
          ...(patch.forms?.[pet.id] ? { forms: patch.forms[pet.id] } : {}),
        }
      : pet),
    privateDuel: patch.privateDuel,
  };
}

// The caller has already checked ownership of the disposable DB and published this exact bundle.
export async function installPrivateDuelRoster(pool, duel) {
  const tx=await pool.connect();
  try{
    await tx.query('BEGIN');
    await tx.query('CREATE TABLE IF NOT EXISTS local_duel_choices (pet_id text PRIMARY KEY, level integer NOT NULL)');
    await tx.query('INSERT INTO local_duel_choices SELECT pet_id, $2 FROM unnest($1::text[]) AS pet_id ON CONFLICT DO NOTHING',
      [duel.petIds, duel.level]);
    const {rows}=await tx.query('SELECT pet_id AS id, level FROM local_duel_choices ORDER BY pet_id');
    assert.deepEqual(rows,[...duel.petIds].sort().map(id=>({id,level:duel.level})),
      'The saved duel roster must match its published configuration');
    // Slot zero is inserted after all starter pets, before the response roster is read.
    await tx.query(`CREATE OR REPLACE FUNCTION local_duel_grant() RETURNS trigger LANGUAGE plpgsql AS $grant$
      BEGIN
        INSERT INTO pet_wave_one_owned(account_id,pet_id,owned_pet_instance_id,level,exp,source)
        SELECT NEW.account_id,c.pet_id,aetheria_pet_instance_id(NEW.account_id::text || ':' || c.pet_id || ':v1'),
               c.level,0,'starter' FROM local_duel_choices c
        ON CONFLICT (account_id,pet_id) DO UPDATE SET level=EXCLUDED.level;
        RETURN NEW;
      END; $grant$;
      CREATE OR REPLACE TRIGGER local_duel_roster AFTER INSERT ON pet_wave_one_party
      FOR EACH ROW WHEN (NEW.slot = 0) EXECUTE FUNCTION local_duel_grant()`);
    await tx.query('COMMIT');
  }catch(error){
    await tx.query('ROLLBACK');
    throw error;
  }finally{tx.release();}
}
