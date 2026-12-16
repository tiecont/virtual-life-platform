// Review-only enlarged previews. Always start from the local frame, never the 256 px sheet.
import sharp from 'sharp';
import { readFile, rename, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = fileURLToPath(new URL('../../artifacts/pokiwar-production/', import.meta.url));
const gallery = resolve(base,'local-gallery');
const out = resolve(base,'studio-ready');
const dir = resolve(out,'review-hd');
await mkdir(dir,{recursive:true});
const {frames} = JSON.parse(await readFile(resolve(out,'vision-batches.json')));
const source = new Map(frames.map(f=>[f.key,f]));
const input = await readFile(resolve(out,'batch-previews.json'));
const {batches} = JSON.parse(input);
const {digest,suggestions} = JSON.parse(await readFile(resolve(out,'review-proposals.json')));
if (createHash('sha256').update(input).digest('hex')!==digest) throw Error('Review index changed');
const entries=batches.flatMap(b=>b.cells);
entries.sort((a,b)=>Number(Boolean(suggestions[a.id].duplicateOf))-Number(Boolean(suggestions[b.id].duplicateOf)));
let cursor=0;
sharp.concurrency(1);
sharp.cache({memory:64,files:8,items:50});
async function render(){
  while(cursor<entries.length){
    const idx=cursor++, cell=entries[idx];
    const frame=source.get(cell.code.split('-')[0]);
    const file=resolve(gallery,frame.path);
    const key=createHash('sha256').update(JSON.stringify([frame.sha256,cell.rect])).digest('hex').slice(0,28);
    if (!file.startsWith(gallery+sep)||key!==cell.id) throw Error('Invalid local review region');
    const dest=resolve(dir,key+'.jpg');
    if(await access(dest).then(()=>true,()=>false)) continue;
    const [left,top,width,height]=cell.rect;
    const edge=Math.min(2048,Math.max(768,width,height));
    const pipe=sharp(file,{limitInputPixels:160000000}).extract({left,top,width,height})
      .flatten({background:'#1d282c'})
      .resize(edge,edge,{fit:'inside',kernel:'lanczos3'});
    if(Math.max(width,height)<edge) pipe.sharpen();
    await pipe.jpeg({quality:92,chromaSubsampling:'4:4:4',optimiseCoding:false}).toFile(dest+'.tmp');
    await rename(dest+'.tmp',dest);
    if(!(idx%2000)) console.log('Review HD:',idx);
  }
}
await Promise.all(Array.from({length:6},render));
console.log('Review HD complete:',entries.length);
