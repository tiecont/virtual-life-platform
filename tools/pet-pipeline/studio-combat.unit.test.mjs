import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { studioCombat } from './studio-combat.mjs'

const load = async file => JSON.parse(await readFile(file, 'utf8'))
const data = 'packages/pokiwar-catalog/data'
for (const id of ['sylvathorn', 'tidecrest']) {
  test(id + ' checks its own ability and refuses an invalid or borrowed draft', async () => {
    const draft = await load('assets/intake/pet/' + id + '/blueprint.json')
    const {ultimate} = await studioCombat(process.cwd(), id, draft)
    assert.equal(ultimate.owner_pet_id, id)
    const duplicate = globalThis.structuredClone(draft)
    duplicate.skill_cards.push({...duplicate.skill_cards[0], id:'extra', type:'active_card'})
    await assert.rejects(studioCombat(process.cwd(), id, duplicate))
    for (const patch of [{owner_pet_id:'other'}, {type:'active_card'}, {effect:{type:'unsupported'}}]) {
      const wrong = globalThis.structuredClone(draft)
      Object.assign(wrong.skill_cards[0], patch)
      await assert.rejects(studioCombat(process.cwd(), id, wrong))
    }
  })
}

test('sync updates only the reserved card and validates the result before writing', async () => {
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
