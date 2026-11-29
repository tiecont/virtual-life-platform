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
    pets: shared.pets.map(pet => patch.privateDuel.petIds.includes(pet.id)
      ? { ...pet, maxHp: patch.maxHp[pet.id] }
      : pet),
    privateDuel: patch.privateDuel,
  };
}

// The caller has already checked ownership of the disposable DB and published this exact bundle.
export async function installPrivateDuelRoster(pool, duel) {
  await pool.query('CREATE TABLE local_duel_choices (pet_id text PRIMARY KEY, level integer NOT NULL)');
  await pool.query('INSERT INTO local_duel_choices SELECT pet_id, $2 FROM unnest($1::text[]) AS pet_id',
    [duel.petIds, duel.level]);
  // Slot zero is inserted after all starter pets, before the response roster is read.
  await pool.query(`CREATE FUNCTION local_duel_grant() RETURNS trigger LANGUAGE plpgsql AS $grant$
    BEGIN
      INSERT INTO pet_wave_one_owned(account_id,pet_id,owned_pet_instance_id,level,exp,source)
      SELECT NEW.account_id,c.pet_id,aetheria_pet_instance_id(NEW.account_id::text || ':' || c.pet_id || ':v1'),
             c.level,0,'starter' FROM local_duel_choices c
      ON CONFLICT (account_id,pet_id) DO UPDATE SET level=EXCLUDED.level;
      RETURN NEW;
    END; $grant$;
    CREATE TRIGGER local_duel_roster AFTER INSERT ON pet_wave_one_party
    FOR EACH ROW WHEN (NEW.slot = 0) EXECUTE FUNCTION local_duel_grant()`);
}
