/** Pack the BiRefNet preview sheets for an offline, three-form concept review.
 * node tools/pet-pipeline/build-flow-concept-review.mjs lo-02
 * flow/layout.json maps each QC sheet to image keys in three-column row order.
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const batch = process.argv[2];
assert(/^lo-\d+$/.test(batch));
const root = path.resolve(import.meta.dirname, '../..');
const dir = path.join(root, 'artifacts/pokiwar-production/library', batch, 'flow');
const records = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
const layout = JSON.parse(await readFile(path.join(dir, 'layout.json'), 'utf8'));
assert.deepEqual(Object.values(layout).flat().sort(), records.map(r=>r.key).sort());
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
for(const item of records) {
  assert(/^\d{4}-D[123]$/.test(item.key) && /^[a-f0-9]{64}$/.test(item.sha256));
  const extension=item.extension??'png';
  assert(['jpg','png'].includes(extension));
  const source=path.join(root,'.asset-cache/intake/flow-library',item.sha256,'original.'+extension);
  assert.equal(digest(await readFile(source)),item.sha256);
  await access(path.join(dir,'preview',item.key+'.webp'));
  await access(path.join(dir,'../../lo-01','form-'+item.stage,'back_aura-512.png'));
}
const layers = path.join(dir,'layers');
await mkdir(layers, {recursive:true});
for(const [name,keys] of Object.entries(layout)) {
  assert(/^[a-z0-9-]+$/.test(name));
  const input = path.join(dir,'../qc/layers',name+'.png');
  const {width,height,hasAlpha} = await sharp(input).metadata();
  const size=width/3;
  assert(hasAlpha && Number.isInteger(size) && height===Math.ceil(keys.length/3)*size);
  for(const [index,key] of keys.entries()){
    const tile=sharp(input).extract({left:index%3*size,top:Math.floor(index/3)*size,width:size,height:size});
    const bytes=await tile.png().toBuffer();
    const alpha=(await sharp(bytes).stats()).channels[3];
    assert(alpha.max>220 && alpha.min<20,key);
    await writeFile(path.join(layers,key+'.png'),bytes);
  }
}
const template=await readFile(path.join(import.meta.dirname,'flow-concept-review.html'),'utf8');
// Keep the actual provider prompt unchanged when an owner reassigns a form.
const transfers=JSON.parse(await readFile(path.join(dir,'form-transfers.json'),'utf8').catch(error=>{
  if(error.code==='ENOENT')return '[]';
  throw error;
}));
for(const {key,sha256,fromStage,aura} of transfers){
  const item=records.find(r=>r.key===key&&r.sha256===sha256);
  assert(item && !item.transfer && [1,2,3].includes(fromStage) && item.stage!==fromStage,key);
  assert(typeof aura==='boolean');
  item.transfer={fromStage,aura};
}
const saved = {};
const approval = await readFile(path.join(dir,'approved.json'),'utf8').catch(error=>{
  if(error.code!=='ENOENT')throw error;
  return '{"decisions":[]}';
});
for(const {key,sha256,status,note} of JSON.parse(approval).decisions) {
  assert(records.some(r=>r.key===key && r.sha256===sha256) && !Object.hasOwn(saved,sha256),key);
  assert(['approved','revise'].includes(status) && typeof note==='string',key);
  saved[sha256]={status,note};
}
const data = {__FLOW_DATA__:records,__APPROVED__:saved};
await writeFile(path.join(dir,'index.html'),template.replace(/__FLOW_DATA__|__APPROVED__/g,k=>JSON.stringify(data[k]).replaceAll('<','\\u003c')));
console.log('Verified originals, previews and alpha layers:',records.length);
