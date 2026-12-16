/** Build one local review across providers without promoting draft images.
 * Run the Flow import with --draft first. Each Meshy job is accompanied by
 * the file downloaded for its task ID. No provider calls or account URLs.
 */
import {readFile, writeFile, mkdir, readdir, copyFile, rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const batch=process.argv[2];
assert.match(batch,/^lo-\d+$/);
const library=path.resolve(import.meta.dirname,'../../artifacts/pokiwar-production/library');
const folder=path.join(library,batch);
const json=async file=>JSON.parse(await readFile(path.join(folder,file),'utf8'));
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const selected=await json('originals.json');
const plan=await json('flow/plan.json');
const actual=await json('flow/draft/preflight.json');
const sources=new Map((await json('../original/catalog.json')).pets.map(p=>[p.pet_id,p]));
const files=(await readFile(path.join(folder,'flow/mapped-files.txt'),'utf8')).trim().split(/\r?\n/);
assert.equal(actual.length,files.length);
assert.equal(selected.length,100);
assert.equal(new Set(selected.map(p=>p.pet_id)).size,100);
assert.equal(plan.length,300);
const slots=new Map(plan.map(p=>[p.key,p]));
assert.equal(slots.size,300);
const root=path.join(folder,'flow');
const found=new Map(),hashes=new Set(),jobs=new Set(),upscaled=[];
const readOptional=async file=>readFile(file).catch(e=>{if(e.code!=='ENOENT')throw e});
await mkdir(path.join(root,'upscaled'),{recursive:true});
await mkdir(path.join(root,'preview'),{recursive:true});
async function record(item, file, size, relative){
  assert(slots.has(item.key) && !found.has(item.key),item.key);
  const buf=await readFile(file);
  const meta=await sharp(buf).metadata();
  assert(meta.width===size && meta.height===size && ['png','jpeg'].includes(meta.format),file);
  assert(hash(buf)===item.sha256 && !hashes.has(item.sha256),file);
  const job=item.source.url||item.source.task_id;
  assert(job && !jobs.has(job),item.key);
  hashes.add(item.sha256);jobs.add(job);
  const key=item.key;
  await sharp(buf).resize(512,512).webp({quality:94}).toFile(path.join(root,'preview',key+'.webp'));
  found.set(key,{...item,size,relative});
}
for(const [i,item] of actual.entries()){
  const ext=item.extension;
  const relative='pack/'+item.key+'.'+ext;
  await record(item,path.join(root,relative),2048,relative);
  const target=path.join(root,'upscaled',item.key+'.jpg');
  const name=path.parse(files[i]);
  assert.equal(item.originalName,name.base);
  const download=path.join(name.dir,name.name+'_8K.jpg');
  const bytes=await readOptional(download);
  if(!bytes)continue;
  const meta=await sharp(bytes).metadata();
  assert(meta.width===8192 && meta.height===8192 && meta.format==='jpeg',download);
  const large={sha256:hash(bytes),width:8192,height:8192,provider:'Google Flow',mode:'upscaled',parent:item.sha256,relative:'upscaled/'+item.key+'.jpg'};
  assert(!hashes.has(large.sha256)); hashes.add(large.sha256);
  const old=await readOptional(target);
  if(!old || hash(old)!==large.sha256)await copyFile(download,target);
  assert.equal(hash(await readFile(target)),large.sha256);
  found.get(item.key).upscale=large;
  upscaled.push({key:item.key,...large});
}
const smallList=await readOptional(path.join(root,'1k.json'));
if(smallList){
  const small=JSON.parse(smallList);
  const items=new Map((await json('flow/plan-1k.json')).map(item=>[item.key,item]));
  const paths=(await readFile(path.join(root,'1k-files.txt'),'utf8')).trim().split(/\r?\n/);
  assert.equal(paths.length,small.length);
  for(const [i,row] of small.entries()){
    const {id,key,stage,mode,refs,prompt,url}=row;
    const expected=items.get(key);
    assert(expected && slots.has(key) && expected.prompt===prompt,key);
    assert.deepEqual(refs,slots.get(key).refs);
    assert.match(url,/^https:\/\/flow\.google\.com\/(?:u\/\d+\/)?project\/[a-f0-9-]+\/edit\/[a-f0-9-]+$/);
    assert.equal(url.split('/edit/')[0],expected.project);
    const bytes=await readFile(paths[i]);
    const {format}=await sharp(bytes).metadata();
    const revision=expected.revision;
    if(revision!==undefined)assert(Number.isSafeInteger(revision)&&revision>1);
    const relative='pack/'+key+(revision?'-v'+revision:'')+'.'+(format==='png'?'png':'jpg');
    const dest=path.join(root,relative);
    assert(!found.has(key) && /^\d{4}-D[123]$/.test(key));
    const old=await readOptional(dest);
    if(!old)await copyFile(paths[i],dest);
    const source={provider:'Google Flow',model:'Nano Banana 3',url,prompt};
    await record({id,key,stage,mode,source,sha256:hash(bytes),originalName:path.basename(paths[i])},dest,1024,relative);
  }
}
const meshPlan=await json('meshy/plan.json');
for(const file of await readdir(path.join(folder,'meshy/jobs'))){
  if(!/^\d{4}-D[123]\.json$/.test(file))continue;
  const job=await json('meshy/jobs/'+file);
  if(job.status!=='SUCCEEDED')continue;
  const {id,key,stage,mode,refs,sha256,provider,model,task_id,prompt,consumed_credits}=job;
  assert.equal(file,key+'.json');
  assert.match(task_id,/^[a-f0-9-]{36}$/);
  assert(provider==='Meshy MCP'&&model==='nano-banana-pro'&&consumed_credits===9);
  const expected=meshPlan.find(p=>p.key===key);
  assert(expected && expected.prompt===prompt && slots.has(key),key);
  assert.deepEqual(refs,slots.get(key).refs);
  const relative='../meshy/images/'+key+'.png';
  const item={id,stage,mode,key,sha256,source:{provider,model,task_id,prompt,consumed_credits}};
  if(found.has(key))continue; // A later 2K master takes precedence, never inherits a draft vote.
  await record(item,path.join(root,relative),1024,relative);
}
const rows=[];
for(const pet of selected){
  const id=pet.pet_id.replace(/^vision-/,'');
  assert.match(id,/^\d{4}$/);
  const live=sources.get(pet.pet_id);
  assert(live && live.rank && pet.rank===live.rank && pet.name===live.name);
  assert.deepEqual(pet.forms,live.forms);
  for(const stage of [1,2,3]){
    const key=id+'-D'+stage,request=slots.get(key),item=found.get(key);
    assert(request && request.id===id && request.stage===stage && request.prompt.trim(),key);
    const originals=[];
    for(const asset of request.refs){
      assert.match(asset,/^\d{4}-form-[123]$/);
      assert(live.forms.some(f=>f?.images.some(i=>i.asset===asset)));
      originals.push({asset,sha256:hash(await readFile(path.join(library,'original/assets',asset+'.png')))});
    }
    assert(originals.length>0);
    assert.equal(request.mode,live.forms[stage-1]?.images.length?'ref':'inferred');
    if(item){
      assert(item.id===id && item.stage===stage && request.mode===item.mode,key);
      if(item.sources)assert.deepEqual(item.sources,originals);
    }
    rows.push({id,key,stage,mode:request.mode,rank:pet.rank,sources:originals,
      ...item,classification:item?.classification??{title:pet.name+' · Dạng '+stage,rank:pet.rank},
      pending:!item});
  }
}
assert.equal(rows.filter(r=>!r.pending).length,found.size);
const complete=selected.filter(p=>rows.filter(r=>r.id===p.pet_id.slice(-4)&&!r.pending).length===3).length;
const data={batch,complete,total:selected.length,rows};
const template=await readFile(path.join(import.meta.dirname,'flow-concept-review.html'),'utf8');
const page=template.replace('__FLOW_DATA__',()=>JSON.stringify(data).replaceAll('<','\\u003c')).replace('__APPROVED__','{}');
for(const [file,body] of [['review.json',JSON.stringify(data,null,2)],['upscaled.json',JSON.stringify(upscaled,null,2)],['index.html',page]]){
  await writeFile(path.join(root,file+'.tmp'),body);
  await rename(path.join(root,file+'.tmp'),path.join(root,file));
}
const meshy=rows.filter(r=>r.source?.provider==='Meshy MCP').length;
console.log({complete,available:found.size,pending:plan.length-found.size,flow2k:actual.length,flow1k:found.size-actual.length-meshy,upscaled:upscaled.length,meshy});
