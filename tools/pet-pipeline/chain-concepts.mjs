// Build a private Flow queue from Original, owner decisions and inspected image receipts.
import {readFile,writeFile,mkdir,readdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import sharp from 'sharp';

const batch=process.argv[2];
assert.match(batch,/^lo-\d+$/);
const root=path.resolve(import.meta.dirname,'../../artifacts/pokiwar-production/library',batch,'redo');
process.chdir(root);
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const save=(p,x)=>writeFile(p,JSON.stringify(x,null,2));
const sha=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
const {rows}=await json('../flow/review.json'),plan=await json('../flow/plan.json');
const {decisions}=await json('owner.json'),moves=await json('transfers.json');
const fixes=await json('fixes.json').catch(e=>{if(e.code==='ENOENT')return {};throw e});
const notes=new Map(),held=new Map(),queue=[],all=[],completed=new Map();
const old=new Map(rows.map(r=>[r.key,r]));
const guides=new Map();
for(const line of (await readFile('direction.txt','utf8')).trim().split(/\r?\n/)){
  const [id,type,identity,...poses]=line.split('|');
  assert(/^\d{4}$/.test(id)&&!guides.has(id)&&/^[bhqws]$/.test(type)&&identity&&poses.length===3&&new Set(poses).size===3&&poses.every(Boolean),id);
  guides.set(id,{type,identity,poses});
}
assert.equal(rows.length,3*guides.size);
for(const p of ['web','refs','art','receipts','preview'])await mkdir(p,{recursive:true});
for(const r of rows){
  assert(guides.has(r.id)&&r.key===r.id+'-D'+r.stage);
  assert.equal(await sha('../flow/'+r.relative),r.sha256,r.key);
}
for(const d of decisions){
  const row=old.get(d.key);
  assert(row && !notes.has(d.key) && row.sha256===d.sha256 && ['approved','revise'].includes(d.status),d.key);
  notes.set(d.key,d);
  if(d.status==='approved')held.set(d.key,row);
}
for(const [dest,src] of Object.entries(moves)){
  assert(old.has(dest)&&old.has(src)&&old.get(dest).id===old.get(src).id&&!held.has(dest)&&!held.has(src)&&notes.get(src)?.status==='revise'&&notes.get(dest)?.status==='revise');
  held.set(dest,old.get(src));
}
const checked=new Set(await json('inspected.json')),urls=new Set(),hashes=new Set(rows.map(r=>r.sha256));
for(const file of (await readdir('receipts')).filter(f=>f.endsWith('.json'))){
 for(const r of await json('receipts/'+file)){
  const job=plan.find(j=>j.key===r.key);
  assert(job&&!held.has(r.key)&&!completed.has(r.key)&&r.prompt?.trim()&&r.url.startsWith(job.project+'/edit/')&&/\/edit\/[a-f0-9-]+$/.test(r.url)&&!urls.has(r.url),r.key);
  assert(/^art\/[a-z0-9_-]+\.(jpg|png)$/i.test(r.file)&&await sha(r.file)===r.sha256&&!hashes.has(r.sha256),r.key);
  const m=await sharp(r.file).metadata();
  assert([1024,2048].includes(m.width)&&m.width===m.height);
  completed.set(r.key,{...r,size:m.width});urls.add(r.url);hashes.add(r.sha256);
 }
}
for(const key of checked)assert(completed.has(key),key);
const shape={b:'Hai chân, trọng tâm chắc, hình thể Pet cách điệu, không giải phẫu người thật.',w:'Giữ đúng số cánh, chi và khớp từ mẫu, không thêm chi hoặc thú cưỡi.',h:'Lơ lửng chủ động, thân gọn, không chân dài như người thật.',q:'Bốn chân tách rõ, đọc được dáng từ đầu tới đuôi.',s:'Thân lượn linh hoạt, không tự sinh thêm chi.'};
const levels=['','Tạo Dạng 1 chibi baby của chính Pet mẫu. Mềm mại, đáng yêu, hơi tinh nghịch nhưng có thể vào trận. Đầu tròn cân đối, thân nhỏ, chi ngắn, vai mềm, trang bị và sừng cánh chỉ mới nhú. Chỉ một dấu hiệu sức mạnh nhỏ. Tránh cơ bắp, giáp nặng, hình người thật, sơ sinh hay ngồi chơi.','Dạng 2 trung gian của cùng một Pet. Vóc đang lớn, vẫn còn nét non, thân dài hơn chibi, đầu vừa, chi và trang bị mới phát triển một nửa. Nhỏ và đơn giản hơn hẳn dạng cuối, chỉ một điểm phép nhẹ. Không sao chép tư thế, không giáp tối thượng.','Dựng mới Dạng 3 trưởng thành uy lực của Pet này. Giữ nét mặt, loài và bảng màu. Tỉ lệ fantasy gọn khỏe như sprite đánh trận, mặt nổi bật, đổi hẳn tư thế cũ. Nếu hình người, cao khoảng 3 đến 3,5 đầu. Có điểm nhấn phép và vệt aura mảnh theo động tác, không che thân.'];
for(const [id,{type,identity,poses}] of guides){
 const project=plan.find(r=>r.id===id).project;
 const tag=n=>id+'-D'+n;
 const stages=new Map();
 for(const n of [1,2,3]){
  const k=tag(n),prev=held.get(k),r=completed.get(k);
  if(prev)stages.set(n,{key:k,file:'../flow/'+prev.relative,sha256:prev.sha256,size:prev.size,source:prev.source,state:prev.key===k?'approved':'transfer',from:prev.key});
  if(r)stages.set(n,{...r,state:checked.has(k)?'checked':'inspect',source:{provider:'Google Flow',model:'Nano Banana 3',url:r.url,prompt:r.prompt}});
 }
 const src=old.get(tag(3)).sources[0];
 const original={key:src.asset,file:'../../original/assets/'+src.asset+'.png',sha256:src.sha256};
 assert.equal(await sha(original.file),original.sha256);
 const first=held.has(tag(2))&&!held.has(tag(3))&&held.has(tag(1))?2:held.has(tag(1))?1:0;
 for(const n of [3,1,2]){
  const key=tag(n),stage=stages.get(n);
  let needs=n===3?(first?[first]:[]):n===1?(moves[tag(2)]?[2]:[3]):[1,3];
  if(stage?.state==='approved'||stage?.state==='transfer')needs=[];
  const parents=needs.length?needs.map(x=>stages.get(x)):[original];
  const ready=parents.every(x=>x&&x.state!=='inspect');
  const inputs=[];
  if(ready&&!held.has(key)){
    for(const r of parents){
      let name=r.key+path.extname(r.file);
      if(r!==original){
        name=batch+'-'+r.key+'-'+r.sha256.slice(0,10)+path.extname(r.file);
        await copyFile(r.file,'refs/'+name);
        assert.equal(await sha('refs/'+name),r.sha256);
      }
      inputs.push({key:r.key,name,sha256:r.sha256,path:path.resolve(r===original?r.file:'refs/'+name)});
    }
  }
  if(completed.has(key)){
    assert(ready,key);
    assert.deepEqual(stage.parents,inputs.map(x=>x.sha256),key);
  }
  const prompt=[levels[n],n===2?'Ảnh đầu là Dạng 1, ảnh sau là Dạng 3. Hãy tạo một nhân vật nối liền hai đầu mốc.':'',identity+'.',shape[type], 'Tư thế riêng: '+poses[n-1]+'.',type==='w'?'':'NO WINGS.', 'Góc 3/4 hướng PHẢI, mắt nhìn phải, thay đổi đường trục và điểm tựa so với mẫu. Pokiwar anime Flash vector 2D, mí và đồng tử sáng rõ, nét mực mảnh tiệp màu vuốt nhọn, cel shading phân lớp, mép bắt sáng, phản quang và chuyển sắc mượt, rõ ở 128px. Một Pet toàn thân giữa nền '+(old.get(tag(3)).source.prompt.includes('xám sáng')?'xám sáng':'xám than')+' phẳng, lề an toàn 15% bốn phía, không cảnh, chữ, đường chân trời, bóng sàn hay khung.'].filter(Boolean).join(' ');
  const motion=fixes[key]??poses[n-1];
  const instruction=motion+'. '+(n===2?'Vẽ lại từ đầu với động tác trên, KHÁC CẢ HAI MẪU. Chỉ dùng ảnh tham khảo cho nhận diện và hai mốc phát triển. ':'');
  const entry={id,stage:n,key,project,mode:old.get(key).mode,refs:old.get(key).sources.map(x=>x.asset),inputs,needs:needs.map(tag),prompt:stage?.source?.prompt??(instruction+prompt.replace('Tư thế riêng: '+poses[n-1]+'. ',''))};
  if(ready&&!stage)queue.push(entry);
  all.push({...entry,prior:notes.get(key),state:ready?'ready':'waiting',...stage});
 }
}
assert.equal(new Set(all.map(x=>x.key)).size,rows.length);
await save('progress.json',all);
await save('queue.json',queue);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
await writeFile('web/queue.html','<!doctype html><meta charset="utf-8"><title>Hàng đợi Pokiwar</title><h1>Phiếu tạo hình</h1><pre style="white-space:pre-wrap">'+esc(JSON.stringify(queue))+'</pre>');
console.log({decisions:notes.size,held:held.size,inspected:checked.size,generated:completed.size,ready:queue.length,byStage:[1,2,3].map(n=>queue.filter(q=>q.stage===n).length),waiting:all.filter(r=>r.state==='waiting').length});

if(process.argv.includes('--review')){
  assert(all.every(x=>['approved','checked','transfer'].includes(x.state)),'Unverified images remain');
  assert.equal(new Set(all.map(x=>x.sha256)).size,rows.length);
  const saved={},review=[];
  for(const item of all){
    const {key,id,stage,file,sha256,size,source,state,prior,needs}=item;
    const prev=old.get(key);
    if(state==='approved'){
      assert.equal(prior.status,'approved');
      saved[sha256]={status:'approved',note:prior.note??''};
    }
    if(state==='checked'&&stage===2)assert.deepEqual(needs,[id+'-D1',id+'-D3']);
    const picture=sharp(file);
    const preview='preview/'+key+'.webp';
    await picture.resize(512,512).webp({quality:94}).toFile(preview);
    const rgb=await sharp(preview).removeAlpha().resize(16,16).extract({top:0,left:0,width:1,height:1}).toColourspace('srgb').raw().toBuffer();
    const backdrop='#'+rgb.toString('hex');
    const transfer=state==='transfer'?{fromStage:old.get(item.from).stage}:undefined;
    const upscale=state==='approved'&&prev.upscale?{...prev.upscale,relative:'../flow/'+prev.upscale.relative}:undefined;
    review.push({key,id,stage,sha256,size,relative:file,source,state,needs,transfer,upscale,prior,backdrop,
      mode:prev.mode,classification:{title:'Pet #'+id+' · Dạng '+stage,rank:prev.rank},
      sources:prev.sources,previous:'../flow/'+prev.relative,parents:item.parents});
  }
  review.sort((a,b)=>a.key.localeCompare(b.key));
  const data={batch,edition:'-rework',total:guides.size,complete:guides.size,rows:review};
  const escape=payload=>JSON.stringify(payload).replaceAll('<','\\u003c');
  const tmpl=await readFile(path.join(import.meta.dirname,'flow-concept-review.html'),'utf8');
  await save('review.json',data);
  await writeFile('index.html',tmpl.replace('__FLOW_DATA__',()=>escape(data)).replace('__APPROVED__',()=>escape(saved)));
  console.log({total:review.length,carriedVotes:Object.keys(saved).length,generated:completed.size});
}
