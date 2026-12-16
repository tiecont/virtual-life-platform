// Local review only. Input is a visually checked shot list plus native-resolution
// PNG crops and Real-ESRGAN x4plus-anime output, keyed by local shot code.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, rename, access} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const work=resolve(process.argv[2]);
const dest=fileURLToPath(new URL('../../artifacts/pokiwar-production/studio-ready/review-library/',import.meta.url));
const model='realesrgan-x4plus-anime';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=async file=>JSON.parse(await readFile(file));
const exists=async file=>access(file).then(()=>true,()=>false);
const selected=await read(join(work,'selected.json'));
const catalog=join(dest,'catalog.json');
const cache=join(work,'proofs');
await mkdir(dest,{recursive:true});
await mkdir(cache,{recursive:true});
sharp.concurrency(2);
const prior=await exists(catalog)?await read(catalog):{items:[]};
const append=process.argv.includes('--append');
const items=append?[...prior.items]:[];
const names=new Set(items.map(p=>p.name.toLowerCase())),hashes=new Set(items.map(p=>p.hdSha256));
const nativeHashes=new Set(items.map(p=>p.originalSha256)),codes=new Set(items.map(p=>p.code));
async function atomic(path,bytes){
  const tmp=path+'.'+process.pid+'.tmp';
  await writeFile(tmp,bytes);
  await rename(tmp,path);
}
for(const {code,name,rank,collection} of selected){
  assert(/^[ABVS][0-9]{4,5}[a-z]?$/.test(code));
  if(collection)assert(['new','still'].includes(collection));
  if(append&&codes.has(code)){
    const prev=items.find(p=>p.code===code);
    assert.equal(prev.originalSha256,sha(await readFile(join(work,'tight',code+'.png'))));
    continue;
  }
  codes.add(code);
  assert(name && rank && !names.has(name.toLowerCase()));
  names.add(name.toLowerCase());
  const source=join(work,'tight',code+'.png');
  const ai=join(work,'disk/sr',code+'.png');
  if(!await exists(ai)){
    if(process.argv.includes('--partial')) continue;
    throw Error('Missing HD '+code);
  }
  const original=await readFile(source);
  const originalSha256=sha(original);
  assert(!nativeHashes.has(originalSha256));nativeHashes.add(originalSha256);
  const id=originalSha256.slice(0,28);
  const proof=join(cache,id+'.json');
  let item;
  if(await exists(proof)){
    item=await read(proof);
    assert.equal(item.originalSha256,originalSha256);
  }else{
    const {width,height}=await sharp(original).metadata();
    const hd=sharp(ai);
    const m=await hd.metadata();
    assert.equal(m.width,width*4);assert.equal(m.height,height*4);
    const {data,info}=await hd.resize(1080,1080,{fit:'inside'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const ref=await sharp(original).resize(info.width,info.height).removeAlpha().raw().toBuffer();
    assert.equal(ref.length,data.length);
    for(let i=0;i<data.length;i++)data[i]=Math.round(ref[i]+.88*(data[i]-ref[i]));
    const png=await sharp(data,{raw:info}).png({compressionLevel:3}).toBuffer();
    item={id,width,height,originalSha256,hdWidth:info.width,hdHeight:info.height,hdSha256:sha(png)};
    await atomic(join(dest,id+'-original.png'),original);
    await atomic(join(dest,id+'-hd.png'),png);
    await atomic(proof,JSON.stringify(item));
  }
  assert.equal(Math.max(item.hdWidth,item.hdHeight),1080);
  assert(!hashes.has(item.hdSha256));
  hashes.add(item.hdSha256);
  for(const v of ['original','hd']){
    const bytes=await readFile(join(dest,id+'-'+v+'.png'));
    assert.equal(sha(bytes),item[v+'Sha256']);
  }
  items.push({...item,code,name,rank,collection});
}
if(!process.argv.includes('--prepare')){
  assert(items.length);
  if(await exists(catalog)){
    const old=await read(catalog);
    const ids=new Set(items.map(p=>p.id));
    assert(old.items.every(p=>ids.has(p.id)),'Unexpected removal of a published item');
    const pos=new Map(old.items.map((p,i)=>[p.id,i]));
    items.sort((a,b)=>(pos.get(a.id)??Infinity)-(pos.get(b.id)??Infinity));
  }
  await atomic(catalog,JSON.stringify({model,items}));
}
console.log(items.length,'HD pairs in catalog');
