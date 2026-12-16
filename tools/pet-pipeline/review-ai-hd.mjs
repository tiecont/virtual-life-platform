// Isolated 20-image review trial. No writes to the source gallery or user votes.
// node tools/pet-pipeline/review-ai-hd.mjs scan /path/to/ncnn-directory
// Inspect candidates.jpg, then run with "render" and a comma-separated list of 20 indices.
import sharp from 'sharp';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, rename, mkdtemp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const [, , action, work, selection] = process.argv;
const scratch = resolve(work);
const base = fileURLToPath(new URL('../../artifacts/pokiwar-production/', import.meta.url));
const gallery = resolve(base,'local-gallery'), out=resolve(base,'studio-ready');
const json=async name=>JSON.parse(await readFile(resolve(out,name+'.json')));
async function votes(name) {
  try { return await json(name); } catch (e) { if(e.code!=='ENOENT') throw e; return {}; }
}
const hash=data=>createHash('sha256').update(data).digest('hex');
const {digest,suggestions}=await json('review-proposals');
const previews=await readFile(resolve(out,'batch-previews.json'));
assert.equal(hash(previews),digest);
const frames=new Map((await json('vision-batches')).frames.map(f=>[f.key,f]));
const saved=await votes('batch-decisions'), prior=await votes('vision-focus-votes');
const pending=JSON.parse(previews).batches.flatMap(b=>b.cells).filter(c=>{
  const h=suggestions[c.id];
  return !saved[c.id] && !prior[c.previous] && h.rank && !h.inOriginal && !h.duplicateOf;
});
function source(c){
  const f=frames.get(c.code.split('-')[0]);
  const path=resolve(gallery,f.path);
  assert(path.startsWith(gallery+sep) && hash(JSON.stringify([f.sha256,c.rect])).slice(0,28)===c.id);
  const [left,top,width,height]=c.rect;
  return sharp(path,{limitInputPixels:160000000}).extract({left,top,width,height}).flatten({background:'#1d282c'});
}
// Compare central high-frequency detail after normalizing the display scale.
// Discount flat backgrounds and account for the original sampling limit.
async function clarity(c) {
  const w=96;
  const a=await source(c).resize(w,w,{fit:'fill'}).greyscale().raw().toBuffer();
  let curvature=0, gradient=0, n=0;
  for(let y=10;y<w-10;y++) for(let x=10;x<w-10;x++){
    const i=y*w+x;
    const g=Math.hypot(a[i+1]-a[i-1],a[i+w]-a[i-w]);
    if(g<8) continue;
    gradient+=g; n++;
    curvature+=Math.abs(4*a[i]-a[i+1]-a[i-1]-a[i-w]-a[i+w]);
  }
  const edge=Math.max(...c.rect.slice(2));
  return (curvature/Math.max(1,gradient))*Math.pow(edge/96,.55)*Math.sqrt(Math.min(n/3000,1));
}
async function sheet(files,path,cols=10,edge=132){
  const tiles=[];
  for(const [i,file] of files.entries()){
    const left=i%cols*edge,top=Math.floor(i/cols)*(edge+22);
    const tile=await file.resize(edge-2,edge-2,{fit:'contain',background:'#202428'}).png().toBuffer();
    tiles.push({input:tile,left,top},{input:Buffer.from(`<svg width="120" height="22"><text x="4" y="16" fill="white" font-size="15">${i+1}</text></svg>`),left,top:top+edge});
  }
  await sharp({create:{width:cols*edge,height:Math.ceil(files.length/cols)*(edge+22),channels:3,background:'#0b1015'}}).composite(tiles).jpeg({quality:94}).toFile(path);
}
const list=resolve(scratch,'clarity.json');
if(action==='scan'){
  let i=0;
  const rows=[];
  async function worker(){
    while(i<pending.length){
      const cell=pending[i++];
      rows.push({id:cell.id,score:await clarity(cell)});
    }
  }
  await Promise.all(Array.from({length:5},worker));
  rows.sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id));
  await writeFile(list,JSON.stringify(rows));
  const top=rows.slice(0,100).map(r=>pending.find(c=>c.id===r.id));
  console.log(rows.length,top.slice(0,20).map(c=>[c.code,...c.rect.slice(2)]));
  await sheet(top.map(source),resolve(scratch,'candidates.jpg'));
}
if(action==='render'){
  const scores=JSON.parse(await readFile(list));
  const selected=selection.split(',').map(index=>scores[Number(index)-1]);
  assert(selected.length===20 && new Set(selected.map(r=>r.id)).size===20);
  const model='realesrgan-x4plus-anime';
  const modelHash=hash(await readFile(resolve(scratch,'models',model+'.bin')));
  assert.equal(modelHash,'fe01c269cfd10cdef8e018ab66ebe750cf79c7af4d1f9c16c737e1295229bacc');
  const run=await mkdtemp(resolve(scratch,'trial-'));
  console.log(run);
  const input=resolve(run,'source'),output=resolve(run,'sr');
  await mkdir(input); await mkdir(output);
  const items=[];
  for(const {id,score} of selected){
    const cell=pending.find(c=>c.id===id);
    assert(cell,'Only pending review items are eligible');
    const [width,height]=cell.rect.slice(2);
    const f=frames.get(cell.code.split('-')[0]);
    assert.equal(hash(await readFile(resolve(gallery,f.path))),f.sha256);
    const png=await source(cell).png().toBuffer();
    await writeFile(resolve(input,id+'.png'),png);
    items.push({id,code:cell.code,score,width,height,originalSha256:hash(png)});
  }
  execFileSync(resolve(scratch,'realesrgan-ncnn-vulkan'),[
    '-i',input,'-o',output,'-m',resolve(scratch,'models'),'-n',model,
    '-g',process.env.SR_GPU||'0','-s','4','-t','128','-j','1:1:1','-x','-f','png'
  ],{cwd:scratch,stdio:'inherit'});
  const dir=resolve(out,'review-ai');
  await mkdir(dir,{recursive:true});
  const compare=[];
  for(const item of items){
    const {id,width,height}=item;
    const raw=await readFile(resolve(input,id+'.png'));
    const sr=await readFile(resolve(output,id+'.png'));
    const meta=await sharp(sr).metadata();
    assert.equal(meta.width,width*4);assert.equal(meta.height,height*4);
    // Re-anchor the coarse colours and geometry to the source. Keep only bounded
    // high frequency detail from the model, especially on very small faces.
    const rgb={width:width*4,height:height*4,channels:3};
    const expand=buffer=>sharp(buffer).removeAlpha().resize(rgb.width,rgb.height).raw().toBuffer();
    const predicted=await sharp(sr).removeAlpha().blur(.55).raw().toBuffer();
    const low=await expand(await sharp(predicted,{raw:rgb}).resize(width,height).png().toBuffer());
    const basePixels=await expand(raw);
    const anchored=predicted.map((v,i)=>Math.round(Math.max(0,Math.min(255,
      basePixels[i]+60*Math.tanh((v-low[i])/60)))));
    const {data,info}=await sharp(anchored,{raw:rgb}).resize(1080,1080,{fit:'inside',kernel:'lanczos3'}).png().toBuffer({resolveWithObject:true});
    assert.equal(Math.max(info.width,info.height),1080);
    Object.assign(item,{hdWidth:info.width,hdHeight:info.height,hdSha256:hash(data)});
    for(const [suffix,bytes] of [['original',raw],['hd',data]]){
      const dest=resolve(dir,id+'-'+suffix+'.png');
      await writeFile(dest+'.tmp',bytes);
      await rename(dest+'.tmp',dest);
      compare.push(sharp(bytes));
    }
  }
  await sheet(compare,resolve(scratch,'compare.jpg'),8,184);
  const manifest=resolve(dir,'trial.json');
  await writeFile(manifest+'.tmp',JSON.stringify({digest,model,modelHash,scale:4,edge:1080,items},null,2));
  await rename(manifest+'.tmp',manifest);
  console.log('Verified',items.length,'pairs');
}
