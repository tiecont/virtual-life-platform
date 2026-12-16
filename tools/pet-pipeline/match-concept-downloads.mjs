// Match Flow downloads by displayed title and verified, operator-supplied disambiguations.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const [batch,wave,action,edition='redo']=process.argv.slice(2);
assert.match(batch,/^lo-\d+$/);assert.match(wave,/^\d+$/);
assert(['redo','edition-2k'].includes(edition));
process.chdir(path.resolve(import.meta.dirname,'../../artifacts/pokiwar-production/library',batch,edition));
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const paths=(await readFile('paths'+wave,'utf8')).trim().split('\n').filter(Boolean);
const data=await json('results'+wave+'.json');
const queue=await json('queue.json');
const excluded=await json('excluded-candidates.json').catch(e=>{if(e.code==='ENOENT')return [];throw e});
const manual=await json('overrides'+wave+'.json').catch(e=>{if(e.code==='ENOENT')return {};throw e});
if(edition==='redo')assert.equal(data.length,paths.length);
const norm=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\d]/gu,'');
const names=paths.map(p=>norm(path.basename(p).replace(/_[a-f\d]{8}( \(\d+\))?\.(jpg|png)$/i,'')));
const used=new Set(Object.values(manual).map(o=>o.index));
const matches=[];
for(const [i,r] of data.entries()){
 const q=queue.find(q=>q.key===r.key);
 assert(q&&q.prompt===r.prompt&&r.url.startsWith(q.project+'/edit/'),r.key);
 assert.deepEqual(q.inputs,r.inputs);
 if(edition==='edition-2k')assert.equal(r.size??2048,q.size??2048,r.key);
 const candidates=names.map((s,j)=>({s,j})).filter(({s})=>s&&norm(r.heading).startsWith(s)).sort((a,b)=>b.s.length-a.s.length||Math.abs(i-a.j)-Math.abs(i-b.j));
 const j=manual[r.key]?.index??candidates.find(o=>!used.has(o.j))?.j;
 const ambiguous=candidates.filter(c=>Math.abs(c.j-i)<7).length>1;
 if(j===undefined||ambiguous&&manual[r.key]===undefined)console.log(i,r.key,j,candidates.filter(c=>Math.abs(c.j-i)<7).map(c=>c.j).join(','));
 if(edition==='edition-2k'&&candidates.length>1&&!manual[r.key]){console.log('ambiguous',r.key);continue}
 if(j===undefined)continue;
 assert(candidates.some(c=>c.j===j)||manual[r.key]?.reason?.trim(),r.key);
 used.add(j);
 const sha256=createHash('sha256').update(await readFile(paths[j])).digest('hex');
 assert.equal(r.replaces,q.replaces,r.key);
 if(q.replaces) {
  assert.match(q.replaces,/^[a-f0-9]{64}$/);
  assert.notEqual(sha256,q.replaces);
 }
 const prior=excluded.filter(x=>x.key===r.key);
 assert(!prior.some(x=>x.sha256===sha256),'Excluded candidate '+r.key);
 const file='art/'+r.key+(q.replaces||prior.length?'-'+sha256.slice(0,12):'')+path.extname(paths[j]);
 if(manual[r.key])assert.equal(manual[r.key].sha256,sha256,r.key);
 matches.push({...r,verification:manual[r.key]?.reason,download:path.basename(paths[j]),index:j,file,sha256,parents:r.inputs.map(x=>x.sha256)});
}
console.log({found:matches.length,unique:used.size,missing:names.flatMap((x,j)=>used.has(j)?[]:[j])});
await writeFile('match'+wave+'.json',JSON.stringify(matches,null,2));
if(action==='accept'){
 assert.equal(matches.length,data.length);assert.equal(used.size,data.length);
 for(const r of matches){
  const size=edition==='edition-2k'?(r.size??2048):1024;
  assert([1024,2048].includes(size),r.key);
  const m=await sharp(paths[r.index]).metadata();assert(m.width===size&&m.height===size);
  await copyFile(paths[r.index],r.file,constants.COPYFILE_EXCL).catch(async e=>{if(e.code!=='EEXIST')throw e;assert.equal(createHash('sha256').update(await readFile(r.file)).digest('hex'),r.sha256)});
 }
 await writeFile('receipts/wave'+wave+'.json',JSON.stringify(matches,null,2),{flag:'wx'});
}
