// Player-facing evolution catalog projected from the active published bundle.
// The platform never invents thresholds or multipliers: every value comes from
// the same version the engine validates and allocates.
export type EvolutionKit = Readonly<{
  guard: string | null;
  skill: string | null;
  signature: string | null;
  ultimate: string | null;
  fireZone: string | null;
}>;

export type EvolutionForm = Readonly<{
  id: string;
  unlockLevel: number;
  healthPm: number;
  attackPm: number;
  defensePm: number;
  kit: EvolutionKit;
}>;

export type EvolutionPet = Readonly<{
  id: string;
  name: string;
  element: string;
  forms: readonly EvolutionForm[];
}>;

export type EvolutionCatalog = Readonly<{
  configDigest: string;
  pets: readonly EvolutionPet[];
}>;

const stableId = /^[a-z][a-z0-9-]{2,63}$/;
const permille = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 500 && (value as number) <= 2_000 ? value as number : 1_000;

/** Map the published bundle's Pet forms into the player-facing catalog. */
export function evolutionCatalog(bundle: unknown, configDigest: string): EvolutionCatalog {
  const value = bundle as { pets?: unknown } | null;
  const pets = Array.isArray(value?.pets) ? value.pets : [];
  const projected: EvolutionPet[] = [];
  for (const raw of pets) {
    const pet = raw as Record<string, unknown> | null;
    if (!pet || typeof pet.id !== 'string' || !stableId.test(pet.id)) continue;
    const forms = Array.isArray(pet.forms) ? pet.forms : [];
    if (forms.length === 0) continue;
    const catalog = pet.catalog as { name?: unknown } | undefined;
    const name = typeof catalog?.name === 'string' && catalog.name.trim() !== '' ? catalog.name : pet.id;
    const element = typeof pet.element === 'string' ? pet.element : '';
    const projectedForms: EvolutionForm[] = [];
    for (const rawForm of forms) {
      const form = rawForm as Record<string, unknown> | null;
      if (!form || typeof form.id !== 'string' || !stableId.test(form.id)) continue;
      if (!Number.isInteger(form.unlockLevel) || (form.unlockLevel as number) < 2 || (form.unlockLevel as number) > 100)
        continue;
      const kitOf = (key: string) => {
        const binding = form[key] ?? pet[key];
        return typeof binding === 'string' && binding.length > 0 ? binding : null;
      };
      projectedForms.push({
        id: form.id,
        unlockLevel: form.unlockLevel as number,
        healthPm: permille(form.healthPm),
        attackPm: permille(form.attackPm),
        defensePm: permille(form.defensePm),
        kit: Object.freeze({
          guard: kitOf('guard'),
          skill: kitOf('skill'),
          signature: kitOf('signature'),
          ultimate: kitOf('ultimate'),
          fireZone: kitOf('fireZone'),
        }),
      });
    }
    if (projectedForms.length === 0) continue;
    projected.push(Object.freeze({ id: pet.id, name, element, forms: Object.freeze(projectedForms) }));
  }
  return Object.freeze({ configDigest, pets: Object.freeze(projected) });
}
