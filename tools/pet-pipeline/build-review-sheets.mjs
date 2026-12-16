// Local review sheets only. Each cell has a stable identity and a source-pixel rectangle.
import sharp from 'sharp';
import { readFile, writeFile, rename, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = fileURLToPath(new URL('../../artifacts/pokiwar-production/', import.meta.url));
const gallery = resolve(base, 'local-gallery');
const out = resolve(base, 'studio-ready');
const sheets = resolve(out, 'batch-previews');
await mkdir(sheets, { recursive: true });
const { frames, stats } = JSON.parse(await readFile(resolve(out, 'vision-batches.json')));
const digest = data => createHash('sha256').update(data).digest('hex');
const kinds = ['first44', 'profile', 'single', 'sheet', 'solo', 'battle', 'variant', 'check'];
const cols = 8, rows = 5, edge = 256, perBatch = rows * cols;
const groups = Object.fromEntries(kinds.map(k => [k, []]));
for (const f of frames) {
  const file = resolve(gallery, f.path);
  if (!file.startsWith(gallery + sep)) throw Error('Invalid gallery entry');
  for (const [idx, rect] of f.boxes.entries()) {
    const id = digest(JSON.stringify([f.sha256, rect])).slice(0, 28);
    groups[f.category].push({id, code: f.key + (f.boxes.length > 1 ? '-' + (idx + 1) : ''),
      ref:f.ref, rect, file, previous:f.previous, size:f.size});
  }
}
const batches = [];
for (const [category, items] of Object.entries(groups)) {
  for (let i=0; i<items.length; i+=perBatch) {
    const cells = items.slice(i,i+perBatch);
    const key = digest(JSON.stringify([edge,cols,rows,cells.map(c=>c.id)])).slice(0,24);
    batches.push({category, key, cells});
  }
}
if (new Set(batches.flatMap(b=>b.cells.map(c=>c.id))).size !== stats.views) throw Error('Repeated region');
sharp.cache({memory:64,files:10,items:80});
sharp.concurrency(1);
let next=0;
async function worker() {
  while(next < batches.length){
    const n = next++;
    const { cells, key } = batches[n];
    const dest = resolve(sheets, key+'.webp');
    if(await access(dest).then(()=>true,()=>false)) continue;
    const composites = [];
    for(const [idx,cell] of cells.entries()){
      const [left,top,width,height]=cell.rect;
      const {data,info} = await sharp(cell.file, {limitInputPixels:160000000})
        .extract({left,top,width,height}).resize(edge,edge,{fit:'inside'})
        .toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
      composites.push({input:data,raw:{width:info.width,height:info.height,channels:4},
        left:idx%cols*edge+Math.floor((edge-info.width)/2),
        top:Math.floor(idx/cols)*edge+Math.floor((edge-info.height)/2)});
    }
    await sharp({create:{width:cols*edge,height:rows*edge,channels:3,background:'#1d282c'}})
      .composite(composites).webp({quality:89,effort:1}).toFile(dest+'.tmp.webp');
    await rename(dest+'.tmp.webp',dest);
    if(n%50===0) console.log(n,batches[n].category);
  }
}
await Promise.all(Array.from({length:4}, worker));
const catalog = {stats,cols,rows,edge,batches};
const file = resolve(out, 'batch-previews.json');
await writeFile(file+'.tmp',JSON.stringify(catalog,(k,v)=>k==='file'?undefined:v));
await rename(file+'.tmp',file);
console.log(batches.length,stats.views);
