// Local intake of one fixed appearance, never an evolution chain.
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { withImageSource } from '../asset-pipeline/images.mjs'

const [edition, key, id] = process.argv.slice(2)
if (!edition || !/^\d{4}-D[123]$/.test(key) || !/^[a-z][a-z0-9_]*$/.test(id))
  throw Error('Usage: import-fixed-art.mjs EDITION SOURCE_KEY PET_ID')
const load = async file => JSON.parse(await readFile(path.join(edition,file),'utf8'))
const row = (await load('review.json')).rows.find(r => r.key === key)
const original = (await load('../originals.json')).find(p => p.pet_id === 'vision-' + row?.id)
const approved = (await load('../../../studio-ready/pet-studio-approved-catalog.json')).pets
  .find(p => p.pet_id === original?.pet_id)
if (!row || row.classification.rank !== 'S' || original?.rank !== 'S' || approved?.pokiwar_rank !== 'S' ||
    !approved.images.some(i => i.action === 'keep' && row.sources.some(s => i.path.endsWith('/'+s.asset+'.png'))))
  throw Error('Need a kept S source and a matching provider record')
const owner = (await load('owner.json')).decisions.some(d => d.key === key && d.sha256 === row.sha256 && d.status === 'approved')
if (!owner && !(await load('inspected.json')).some(r=>r.key===key && r.sha256===row.sha256))
  throw Error('No matching inspection')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const source = path.resolve(edition, row.relative)
if (!source.startsWith(path.resolve(edition,'..')+path.sep)) throw Error('Invalid edition path')
const bytes = await readFile(source)
if (digest(bytes) !== row.sha256) throw Error('Provider source digest mismatch')
const dir = path.join('.asset-cache','intake','pet',id)
await mkdir(dir, {recursive:true})
const save = async (name, data) => {
  const file = path.join(dir,name)
  try { await writeFile(file,data,{flag:'wx'}) }
  catch (e) { if (e.code !== 'EEXIST' || digest(await readFile(file)) !== digest(data)) throw e }
}
await save('concept_raw.jpg',bytes)
await withImageSource(source, true, async matte => {
  if (matte === source) throw Error('BiRefNet is required')
  const rgba = await sharp(matte).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  // PyMatting estimates foreground colors along the contour. Discard residual transparent fringe.
  for (let i=3;i<rgba.data.length;i+=4) if (rgba.data[i]<10) rgba.data[i]=0
  const sprite = await sharp(rgba.data,{raw:rgba.info}).trim({threshold:5}).resize(456,456,{fit:'contain',background:'#00000000'})
    .extend({top:28,right:28,left:28,bottom:28,background:'#00000000'}).png().toBuffer()
  await save('core_body_raw.png',sprite)
  console.log(JSON.stringify({id,key,owner,rank:original.rank,element:original.element,provider:row.source.provider,
    url:row.source.url,model:row.source.model,sha256:row.sha256,body:digest(sprite)}))
}, message => { throw Error(message) })
