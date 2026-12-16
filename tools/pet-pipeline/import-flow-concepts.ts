// pnpm exec tsx tools/pet-pipeline/import-flow-concepts.ts lo-02 [--import|--draft]
// Input: flow/results.json and one original 2K PNG or JPEG path per row in mapped-files.txt.
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, copyFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {addFlowAsset, readFlowImage} from '../../apps/admin-web/server/flow-library';

type Row = { key:string; id:string|number; stage:number; mode:'ref'|'inferred'|'owner'; refs:string[]; prompt:string; url:string;
  ownerInput?:{url:string;sha256:string;parentSha256:string} };
type Pet = {pet_id:string;name:string;rank:string;element:string;forms:({images:{asset:string}[]}|null)[]};
const root = path.resolve(__dirname,'../..');
const library = path.join(root,'artifacts/pokiwar-production/library');
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const json=async(file:string)=>JSON.parse(await readFile(file,'utf8'));

async function main(){
  const [batch,action]=process.argv.slice(2);
  assert(/^lo-[0-9]+$/.test(batch) && (!action || action==='--import'||action==='--draft'));
  const draft=action==='--draft';
  const dir=path.join(library,batch,'flow');
  const catalog=await json(path.join(library,'original/catalog.json'));
  const scope:Pet[]|undefined=await json(path.join(dir,'../originals.json')).catch(error=>{
    if(error.code!=='ENOENT')throw error;
  });
  const count=scope?.length===100?100:10;
  const total=count*3;
  const selected=count===100?new Set(scope!.map(p=>p.pet_id)):undefined;
  if(selected)assert.equal(selected.size,count);
  const results:Row[]=await json(path.join(dir,'results.json'));
  const files=(await readFile(path.join(dir,'mapped-files.txt'),'utf8')).trim().split(/\r?\n/);
  if(draft)assert(results.length>0 && results.length<=total);
  else assert.equal(results.length,total);
  assert.equal(files.length,results.length);
  if(!draft)assert.equal(new Set(results.map(x=>String(x.id))).size,count);
  for(const field of ['key','url'] as const)assert.equal(new Set(results.map(x=>x[field])).size,results.length);
  const records=[];
  const hashes=new Set<string>();
  for(const [i,row] of results.entries()){
    const {id,stage,refs,mode,prompt,url,key}=row;
    assert(/^\d{4}$/.test(String(id))&&[1,2,3].includes(stage)&&key===id+'-D'+stage,key);
    assert(/^https:\/\/flow\.google\.com\/(?:u\/\d+\/)?project\/[a-f0-9-]+\/edit\/[a-f0-9-]+$/.test(url));
    assert(prompt.trim() && prompt.length<=12000);
    const pet:Pet=catalog.pets.find((p:Pet)=>p.pet_id==='vision-'+id);
    assert(pet && pet.rank && pet.name,key);
    if(selected)assert(selected.has(pet.pet_id),key);
    const slots=pet.forms.map(f=>f?.images.map(x=>x.asset)??[]);
    const targets=slots[stage-1].length?[stage-1]:stage===2&&slots[0].length&&slots[2].length?[0,2]:
      [slots.map((imgs,k)=>imgs.length?k:-1).filter(k=>k>=0).sort((a,b)=>Math.abs(a-stage+1)-Math.abs(b-stage+1))[0]];
    if(mode==='owner'){
      // The owner supplied a Flow result based on the approved preceding form.
      const input=row.ownerInput;
      assert(input && !draft && stage>1 && refs.length===1 && slots[stage-2].includes(refs[0]),key);
      assert(/^https:\/\/flow\.google\.com\/(?:u\/\d+\/)?project\/[a-f0-9-]+\/edit\/[a-f0-9-]+$/.test(input.url)
        && input.url.split('/edit/')[0]===url.split('/edit/')[0] && input.url!==url,key);
      assert.equal(hash(await readFile(path.join(dir,'inputs',key+'.jpg'))),input.sha256,key);
    }else{
      assert(!row.ownerInput,key);
      assert.equal(mode,slots[stage-1].length?'ref':'inferred',key);
      assert(refs.length===targets.length&&refs.every((name,k)=>slots[targets[k]].includes(name)),key);
    }
    const sources=await Promise.all(refs.map(async asset=>({
      asset,sha256:hash(await readFile(path.join(library,'original/assets',asset+'.png')))
    })));
    const bytes=await readFile(files[i]);
    const info=await sharp(bytes).metadata();
    assert(info.width===2048 && info.height===2048 && (info.format==='png'||info.format==='jpeg') && bytes.length<=16777216,key);
    const extension=info.format==='jpeg'?'jpg':'png';
    const sha256=hash(bytes);
    assert(!hashes.has(sha256),key);
    hashes.add(sha256);
    const label=mode==='owner'?'Bản chủ dự án tạo từ Dạng '+(stage-1):mode==='ref'?'Theo mẫu':'Suy diễn';
    const classification={title:pet.name+' · Dạng '+stage+' · '+label+' · '+refs.join(' + '),
      kind:'pet',stage:'concept',theme:batch+' · '+pet.element,rank:pet.rank,form:String(stage),petName:pet.name};
    const source={provider:'Google Flow',model:'Nano Banana 3',url,prompt,...(row.ownerInput?{referenceUrl:row.ownerInput.url}:{})};
    records.push({key,id,stage,mode,sources,sha256,extension,originalName:path.basename(files[i]),classification,source,
      ...(row.ownerInput?{ownerInput:row.ownerInput}:{})});
  }
  if(!draft){
    const approved=await json(path.join(dir,'approved.json')).catch(error=>{
      if(error.code!=='ENOENT')throw error;
      return {decisions:[]};
    });
    for(const vote of approved.decisions){
      if(vote.status==='approved')assert(records.some(r=>r.key===vote.key && r.sha256===vote.sha256),'Approved image changed: '+vote.key);
    }
    for(const r of records){
      if(!r.ownerInput)continue;
      const prior=records.find(p=>p.id===r.id && p.stage===r.stage-1);
      assert(prior && prior.sha256===r.ownerInput.parentSha256 && prior.sources.some(s=>s.asset===r.sources[0].asset),r.key);
      assert(approved.decisions.some((v:{key:string;sha256:string;status:string})=>
        v.key===prior.key && v.sha256===prior.sha256 && v.status==='approved'),r.key);
    }
  }
  const output=draft?path.join(dir,'draft'):dir;
  await mkdir(path.join(output,'preview'),{recursive:true});
  if(draft)await mkdir(path.join(dir,'pack'),{recursive:true});
  for(const [i,row] of records.entries()){
    const bytes=await readFile(files[i]);
    assert.equal(hash(bytes),row.sha256);
    if(draft){
      const target=path.join(dir,'pack',row.key+'.'+row.extension);
      if(path.resolve(files[i])!==target)await copyFile(files[i],target);
      assert.equal(hash(await readFile(target)),row.sha256);
    }
    if(action==='--import'){
      const saved=await addFlowAsset(root,bytes,{originalName:row.originalName,classification:row.classification,source:row.source});
      const check=await readFlowImage(root,saved.sha256);
      assert.equal(check?.asset.sha256,row.sha256);
      assert.equal(check?.asset.extension,row.extension);
      assert.deepEqual(check?.asset.source,row.source);
      assert.deepEqual(check?.asset.classification,row.classification);
      assert.equal(hash(check!.bytes),row.sha256);
    }
    await sharp(bytes).resize(512,512).webp({quality:94}).toFile(path.join(output,'preview',row.key+'.webp'));
  }
  await writeFile(path.join(output,action==='--import'?'manifest.json':'preflight.json'),JSON.stringify(records,null,2)+'\n');
  if(draft){
    const plan=await json(path.join(dir,'plan.json'));
    assert.equal(plan.length,total);
    assert.equal(new Set(plan.map((r:Row)=>r.key)).size,total);
    assert.equal(new Set(plan.map((r:Row)=>String(r.id))).size,count);
    for(const r of plan){
      assert(/^\d{4}-D[123]$/.test(r.key)&&r.key===r.id+'-D'+r.stage);
      const pet:Pet=catalog.pets.find((p:Pet)=>p.pet_id==='vision-'+r.id);
      assert(pet && r.refs.length && r.prompt.trim());
      if(selected)assert(selected.has(pet.pet_id),r.key);
      const filled=records.find(item=>item.key===r.key);
      assert(['redraw','downloaded','pending'].includes(r.action));
      assert.equal(Boolean(filled),r.action!=='pending',r.key);
      if(filled)assert(filled.source.url.startsWith(r.project+'/edit/'));
      for(const asset of r.refs){
        assert(pet.forms.some(f=>f?.images.some(i=>i.asset===asset)));
        await readFile(path.join(library,'original/assets',asset+'.png'));
      }
    }
    const template=await readFile(path.join(__dirname,'flow-concept-draft.html'),'utf8');
    const data=JSON.stringify({plan,records,batch}).replaceAll('<','\\u003c');
    await writeFile(path.join(output,'index.html'),template.replace('__DRAFT__',()=>data));
  }
  console.log(action==='--import'?'Imported and verified':'Checked',hashes.size,'unique 2K images,',records.filter(r=>r.mode==='ref').length,'direct references');
}
main().catch(e=>{console.error(e);process.exitCode=1});
