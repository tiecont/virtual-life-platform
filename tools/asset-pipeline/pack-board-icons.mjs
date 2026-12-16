#!/usr/bin/env node
// Pack a reviewed R04-derived sheet and an isolated replacement strip.
// Only extraction, proportional resizing and layout happen here.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import sharp from 'sharp'

const { values: { recipe, source, edits, out } } = parseArgs({ options: {
  recipe: {type:'string'}, source: {type:'string'}, edits: {type:'string'}, out: {type:'string'},
} })
if (!recipe || !source || !edits || !out)
  throw Error('Expected --recipe FILE --source PNG --edits PNG --out DIRECTORY')
const spec = JSON.parse(await readFile(recipe, 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const inputs = [await readFile(source), await readFile(edits)]
for (const [index, bytes] of inputs.entries()) {
  const meta = await sharp(bytes).metadata()
  const input = spec.inputs[index]
  if (sha(bytes) !== input.sha256 || meta.format !== 'png' || !meta.hasAlpha ||
      meta.width !== input.width || meta.height !== input.height)
    throw Error('Unexpected source, dimensions or alpha for input ' + index)
}
const names = ['sword','mana','rage','heart','shield','paw','frost','elemental']
const files = new Map()
const layers = []
for (const [i,name] of names.entries()) {
  const [input,left,top,width,height] = spec.crops[name]
  const cell = sharp(inputs[input]).extract({left,top,width,height})
  if (width !== 128 || height !== 128)
    cell.resize(128,128,{fit:'contain',background:'#00000000'})
  const bytes = await cell.png().toBuffer()
  files.set(name + '.png',bytes)
  layers.push({input:bytes,left:2+132*(i%4),top:2+132*Math.floor(i/4)})
}
const sheet = await sharp({create:{width:528,height:264,channels:4,background:'#00000000'}})
  .composite(layers).png().toBuffer()
files.set('Board-Gems.png',sheet)
const hashes = Object.fromEntries([...files].map(([name,bytes]) => [name,sha(bytes)]))
if (!isDeepStrictEqual(spec.outputHashes, hashes))
  throw Error('Packed board icons differ from the pinned outputs')
await mkdir(out,{recursive:true})
for (const [name,bytes] of files) await writeFile(path.join(out,name), bytes,{flag:'wx'})
console.log(JSON.stringify(hashes,null,2))
