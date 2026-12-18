import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { studioCombat } from './studio-combat.mjs'

const load = async file => JSON.parse(await readFile(file, 'utf8'))
const data = 'packages/pokiwar-catalog/data'

for (const [id, expectedForm, expectedCardId] of [
  ['water_tidecrest_01', 1, 'tide_ripple_guard'],
  ['water_tidecrest_02', 2, 'tide_prism_bastion'],
  ['tidecrest', 3, 'tide_sanctuary'],
]) {
  test(`${id} (Rank S Form ${expectedForm}, evolvable) checks its exclusive Ultimate and refuses invalid/borrowed drafts`, async () => {
    const draft = await load('assets/intake/pet/' + id + '/blueprint.json')
    assert.equal(draft.schema_version, '3.4.0')
    assert.equal(draft.pet.rank, 'S')
    assert.equal(draft.pet.form, expectedForm)
    assert.equal(draft.pet.progression_type, 'evolvable')

    const {ultimate} = await studioCombat(process.cwd(), id, draft)
    assert.equal(ultimate.owner_pet_id, id)
    assert.equal(ultimate.id, expectedCardId)
    assert.equal(ultimate.pet_rank, 'S')
    assert.equal(ultimate.pet_form, expectedForm)

    const duplicate = globalThis.structuredClone(draft)
    duplicate.skill_cards.push({...duplicate.skill_cards[0], id:'extra', type:'active_card'})
    await assert.rejects(studioCombat(process.cwd(), id, duplicate))

    for (const patch of [
      {owner_pet_id:'other'},
      {type:'active_card'},
      {pet_rank:'A'},
      {pet_form: expectedForm === 3 ? 1 : 3},
      {effect:{type:'unsupported'}},
    ]) {
      const wrong = globalThis.structuredClone(draft)
      Object.assign(wrong.skill_cards[0], patch)
      await assert.rejects(studioCombat(process.cwd(), id, wrong))
    }
  })
}

test('sync updates only the reserved tidecrest card and validates the result before writing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-combat-'))
  try {
    await cp(data, join(root,data), {recursive:true})
    const draft = await load('assets/intake/pet/tidecrest/blueprint.json')
    const file = join(root,data,'cards.json')
    const expected = await load(file)
    const card = expected.cards.find(c=>c.owner_pet_id==='tidecrest')
    card.description = draft.skill_cards[0].description += ' (QA)'
    await assert.rejects(studioCombat(root,'tidecrest',draft), /--sync/)
    await studioCombat(root,'tidecrest',draft,true)
    assert.deepEqual(await load(file), expected)
    draft.skill_cards[0].effect = {type:'unsupported'}
    await assert.rejects(studioCombat(root,'tidecrest',draft,true), /unsupported/)
    assert.deepEqual(await load(file), expected)
  } finally {
    await rm(root,{recursive:true,force:true})
  }
})
