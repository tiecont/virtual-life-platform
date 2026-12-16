// Keep native sizes per receipt. Changing the target affects only pending jobs.
import {readFile,writeFile,mkdir,readdir,copyFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import sharp from 'sharp';

const [batch]=process.argv.slice(2);
assert.match(batch,/^lo-\d+$/);
process.chdir(path.resolve(import.meta.dirname,'../../artifacts/pokiwar-production/library',batch,'edition-2k'));
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const save=(p,x)=>writeFile(p,JSON.stringify(x,null,2)+'\n');
const sha=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
const lines=async p=>(await readFile(p,'utf8')).trim().split(/\r?\n/);
for(const dir of ['web','art','preview','receipts','refs'])await mkdir(dir,{recursive:true});
const {rows}=await json('../redo/review.json'),base='../redo/audit/d1-v2/';
const approved=await json('owner.json'),src=await json(base+'source.json');
const activeProject=await json('active-project.json').catch(e=>{if(e.code==='ENOENT')return src.project;throw e});
const targetSize=await json('target-size.json').catch(e=>{if(e.code==='ENOENT')return 2048;throw e});
assert([1024,2048].includes(targetSize),'Expected native size 1024 or 2048');
assert.match(activeProject,/^https:\/\/flow\.google\.com\/(?:u\/\d+\/)?project\/[a-f0-9-]+$/);
const checked=new Map((await json('inspected.json')).map(r=>[r.key,r.sha256]));
const accepted=new Map(),saved={},hashes=new Set(),urls=new Set(),jobs=[],queue=[],out=[];
const lookup=new Map(rows.map(r=>[r.key,r]));
const signatures=new Map();
for(const line of await lines('signatures.txt')){
 const [id,style,features,growth]=line.split('|');
 assert(lookup.has(id+'-D1')&&['A','B'].includes(style)&&features&&growth&&!signatures.has(id),id);
 signatures.set(id,{style,features,growth});
}
const ref=async(key,file,hash)=>{
 const dig=await sha(file);assert.equal(dig,hash,key);
 return {key,path:path.resolve(file),name:path.basename(file),sha256:dig};
};
const style={};
for(const [code,key,name] of [['A','1951-D1','Ve_lai_thu_non_2D_70eab24b.png'],['B','2997-D1','Vẽ_lại_nhân_vật_pet_ff3daf80.png']]){
 style[code]=await ref(key,name,src.refs[key]);
}
async function accept(r){
 const m=await sharp(r.relative).metadata();
 assert([1024,2048].includes(r.size)&&m.width===r.size&&m.height===r.size,r.key);
 assert(lookup.has(r.key)&&!accepted.has(r.key)&&!hashes.has(r.sha256)&&!urls.has(r.source.url),r.key);
 assert.equal(await sha(r.relative),r.sha256,r.key);
 urls.add(r.source.url);hashes.add(r.sha256);accepted.set(r.key,r);
}
const votes=new Map(approved.decisions.map(v=>[v.key,v]));
assert.equal(votes.size,approved.decisions.length);
for(const vote of approved.decisions){
 const {key,sha256,status}=vote;
 assert.equal(status,'approved');assert.equal(key.match(/^\d{4}-D[123]$/)?.[0],key);
 const job=src.jobs[key],relative=base+key+'.jpg';
 if(job)await accept({key,sha256,size:2048,state:status,relative,source:{provider:src.provider,model:src.model,url:job.url,prompt:'Bản mẫu đã duyệt. Xem prompt gốc trên Flow.'},refs:job.refs});
 saved[sha256]={status,note:vote.note??''};
}
for(const f of (await readdir('receipts')).filter(f=>f.endsWith('.json'))){
 for(const r of await json('receipts/'+f)){
  assert.match(r.url,/^https:\/\/flow\.google\.com\/(?:u\/\d+\/)?project\/[a-f0-9-]+\/edit\/[a-f0-9-]+$/);
  const ext=path.extname(r.file);
  assert(['.jpg','.png'].includes(ext),r.key);
  assert.equal(r.file,'art/'+r.key+ext);
  assert.equal((await sharp(r.file).metadata()).format,ext==='.png'?'png':'jpeg',r.key);
  assert(!rows.some(old=>old.sha256===r.sha256),r.key);
  const vote=votes.get(r.key);
  if(vote?.revision){
   assert.match(vote.revision,/^v[1-9]\d*$/);
   const stem='revisions/'+r.key+'-'+vote.revision;
   const v=await json(stem+'.json');
   assert.equal(v.key,r.key);assert.equal(v.relative,stem+'.jpg');assert.equal(v.replaces,r.url);
   assert.equal(v.url.startsWith(src.project+'/edit/'),true);
   assert.equal(await sha(r.file),r.sha256);
   assert.deepEqual(v.parents,[r.sha256]);
   assert.equal(v.inputs[0].sha256,r.sha256);
   await accept({key:r.key,sha256:v.sha256,size:2048,state:'approved',relative:v.relative,parents:v.parents,source:{provider:v.provider,model:v.model,url:v.url,prompt:v.prompt}});
  }else await accept({key:r.key,sha256:r.sha256,size:r.size??2048,styleVersion:r.styleVersion??1,state:vote?'approved':checked.has(r.key)?'checked':'inspect',relative:r.file,parents:r.parents,source:{provider:'Google Flow',model:'Nano Banana 3',url:r.url,prompt:r.prompt}});
 }
}
for(const [key,h] of checked)assert.equal(accepted.get(key)?.sha256,h,key);
for(const [key,vote] of votes)assert.equal(accepted.get(key)?.sha256,vote.sha256,key);
const instructions=await json('corrections.json');
const ownStyle=new Set(await json('same-line.json'));
const previous=new Map((await json('../flow/review.json')).rows.map(r=>[r.key,r]));
const days=await lines('direction.txt');
assert.deepEqual(days.map(x=>x.split('|')[0]).sort(),[...new Set(rows.map(r=>r.id))].sort());
const drawing='Vẽ sprite chiến đấu anime 2D thời game Flash Pokiwar. Ưu tiên hình bóng và nét bút. Viền ngoài đậm theo màu địa phương, nét trong thanh gọn vuốt nhọn. Mỗi vùng màu lớn dùng màu nền và một mảng bóng cel cắt cạnh dứt khoát. Chỉ chuyển sắc nhẹ bên trong một vài mảng lớn. Đốm sáng đồ họa nhỏ ở mắt, cạnh ngọc hoặc giáp. Để khoảng trống tách chi và phụ kiện. Không tô khối tròn từng bộ phận, không bóng tiếp xúc mềm, ánh viền, phản quang nhựa, lông tả thực, texture nổi, tượng 3D hay render CGI.';
// Version 1 stays reproducible for the receipts already collected. Never rewrite a past prompt.
const flatDrawing='Vẽ một sprite Pokiwar Flash 2D bằng đường viền màu mực và các vùng tô kín. Đọc hình gốc như một bản vẽ đồ họa. Từng đường cong dài liền mạch bao mảng trơn lớn, cạnh rõ, bên trong chỉ một mảng bóng cel phẳng và vài nét màu nhận diện. Để khoảng trống. Không bao giờ vẽ sợi, cụm lông, chùm xù, viền răng cưa, vệt cọ, texture, khối nổi, đổ bóng mềm hay 3D. Không thêm vật liệu để lấp khoảng trống. Dáng đứng không quyết định mặt người. Giữ đúng những phần lộ diện trên mẫu, mặt nạ và khoảng rỗng, không tự thêm da thịt, tóc, miệng hoặc tay chân người.';
const flatShape=s=>s.replaceAll('lông vũ','phiến').replaceAll('lông','mảng').replaceAll('bông','tròn').replaceAll('bờm','mảng trang trí cổ');
for(const line of days){
 const [id,type,identity,...poses]=line.split('|'),key=n=>id+'-D'+n;
 const first=lookup.get(key(1)),s=first.sources[0];
 const original=await ref(s.asset,'../../original/assets/'+s.asset+'.png',s.sha256);
 const spec=signatures.get(id),fixed=accepted.get(key(1))?.state==='approved';
 if(fixed)assert([1,2,3].every(n=>accepted.get(key(n))?.state==='approved'));
 const isYoung=s.asset.endsWith('-1');
 for(const stage of [1,3,2]){
  const k=key(stage),prior=lookup.get(k),result=accepted.get(k);
  const needs=stage===1?[]:stage===3?[key(1)]:[key(1),key(3)];
  const entry={key:k,id,stage,needs,mode:prior.mode,classification:prior.classification,sources:prior.sources,previous:'../redo/'+prior.relative,prior:prior.prior};
  if(!fixed){
   assert(spec,'Missing signature '+id);
   const {features,growth,style:code}=spec;
   const role=code==='A'?'thú xanh đậm má vàng':'thú tím mắt hồng';
   const life=[
    '',
    'Vẽ chibi Dạng 1. Mẫu '+role+' CHỈ hướng dẫn nét Flash vector, tỉ lệ chibi, cách đi mảng và điểm sáng mắt. Hình còn lại là nhân vật duy nhất cần '+(isYoung?'vẽ lại đúng nét riêng':'trẻ hóa thành linh thú non')+'. Tuyệt đối không vay màu, trang phục hay giải phẫu của mẫu nét. Giữ khuôn mặt đặc trưng loài, đáng yêu tinh nghịch, có thể vào trận ngay. Giảm trang bị, tránh sơ sinh, người thật và thú bông.',
    'Vẽ riêng Dạng 2 đang lớn ở giữa hai mẫu cùng dòng, vẫn còn nét non. Thay trọng tâm, góc trục thân và điểm tì. Đầu nhỏ hơn dạng bé, lớn hơn dạng trưởng thành theo tỉ lệ thân. Vật liệu, trang bị, sức mạnh mới mở một phần. Chưa có đại hiệu ứng. Không sao chép tư thế một trong hai đầu mốc.',
    'Vẽ riêng Dạng 3 trưởng thành tối thượng. '+(isYoung?'Phát triển trực tiếp từ mẫu chibi.':'Ảnh chibi giữ nét mặt và ngôn ngữ nét. Ảnh Original trưởng thành giữ giải phẫu, cấu tạo giáp và vật liệu đặc trưng.')+' Dáng chủ động, thuôn khỏe, thần thái quyết đoán, chuyển động có lực, điểm phép mảnh theo hướng chuyển động. Đổi tỉ lệ và đường bao thật sự.'+(type==='b'||type==='h'?' Nhân vật dạng người giữ tỷ lệ chiến binh SD gọn.':'')
   ][stage];
   const anatomy=type==='w'?'Đếm đúng các cánh và chi như Original, tách mép rõ, không thêm cánh phụ.':'NO WINGS.';
   const brief=ownStyle.has(id)&&stage===1?'Vẽ lại mới Dạng 1 chibi chiến đấu của chính nhân vật này. Bám hình thể, nét mặt, đôi mắt lớn sáng và cách vận động của ảnh. Đầu lớn thân tí hon, tư thế linh hoạt. Không đổi loài, không tự thêm mõm, lông, tai mèo, đuôi hay chân thú. Mảng màu lớn như hoạt hình Flash, tiết chế giáp và hiệu ứng.':life;
   const describeGrowth=stage===3||(stage===2&&!instructions[k]);
   const age=[
    '',
    isYoung?'Giữ đúng đường bao non, số chi và cách di chuyển như Original. Không mọc thêm chân, đuôi hoặc bờm trưởng thành.':'Bỏ bớt các lớp trang trí trưởng thành, giữ dấu hiệu riêng dễ nhận nhất.',
    'Tách hẳn dáng cả hai đầu mốc. Giữ thân ngắn, vai nhỏ, chi và phụ kiện mới nhú. Tuyệt đối chưa có bờm, giáp hay đuôi hoàn thiện của D3. Biểu cảm tập trung.',
    'TRƯỞNG THÀNH RÕ. Đổi cả gương mặt lẫn tỷ lệ: đầu nhỏ hơn so với thân, ánh nhìn sắc, mí trên hạ, miệng khép nghiêm nghị, bỏ mắt tròn và vẻ cười non. Thể hiện lực qua trục thân, vai hoặc gốc vây, điểm trụ và nhịp chuyển động theo đúng loài. Phát triển dấu hiệu đặc trưng thành hình bóng lớn rõ. Nếu chi tiết mẫu non mâu thuẫn thì ưu tiên tuổi trưởng thành.'
   ][stage];
   const styleVersion=result?.styleVersion??(stage===1&&!isYoung?4:5);
   assert([1,2,3,4,5].includes(styleVersion),k);
   const framing='Duy nhất một Pet toàn thân 3/4 nhìn và hướng PHẢI. Đọc rõ tại 128px. Nền xám '+(code==='A'?'ấm':'xanh')+' nhạt phẳng, lề 15%, không chữ, cảnh, bệ, bóng sàn, khung, bảng so sánh hay nhân vật phụ.';
   const flatLife=[
    '',
    'Chibi D1 gọn, lanh lợi vào trận, đầu hay phần chính hơi lớn, giữ cấu trúc khác thường của ảnh, rút gọn trang trí. Không sao chép tỷ lệ trưởng thành.',
    'D2 đúng giữa hai mốc về tỉ lệ và mức phát triển, chỉ mở một phần dấu hiệu riêng, thay đổi trục và điểm tựa so với cả hai.',
    'D3 trưởng thành uy nghi, đường bao mạnh, trọng tâm mới, phần đầu nhỏ hơn theo thân, mắt sắc nếu có, thể hiện sức mạnh qua tư thế. Giữ đặc điểm của ảnh nhỏ và cấu tạo của Original.'
   ][stage];
   // Keep explicit pose revisions authoritative when the earlier growth notes disagree.
   const includeGrowth=describeGrowth&&(styleVersion<5||!instructions[k]);
   const prompt=[3,4].includes(styleVersion)
    ?['REDESIGN into its FIRST EVOLUTION. Draw a tiny super-deformed battle chibi, TWO HEADS TALL. Huge head occupying half the whole character, large lively eyes or visor, tiny compact body and stubby limbs. Simplify the adult reference drastically. Remove 80% of armor, accessories and decoration. Change the pose. Do not trace, shrink or reproduce the adult. Keep its species, colors and identifying shapes. No infant props.',
      flatShape(identity)+'.',flatShape(instructions[k]||poses[0]+'.'),anatomy,
      'Classic Flash 2D icon. Long smooth closed contours, clean broad flat color fills, one hard cel shadow. Leave surfaces plain. NO FUR, no tufts, no texture, no CGI, no new human face. Preserve any mask, void or slit eyes.',framing].join(' ')
    :styleVersion===1
    ?[drawing,identity+'.',instructions[k]||poses[stage-1]+'.',brief,stage===1?features+'.':'',describeGrowth?growth+'.':'',age,anatomy,framing].filter(Boolean).join(' ')
    :[flatDrawing,flatLife,flatShape(identity)+'.',flatShape(instructions[k]||poses[stage-1]+'.'),stage===1?flatShape(features)+'.':'',includeGrowth?flatShape(growth)+'.':'',anatomy,framing].filter(Boolean).join(' ');
   const ready=needs.every(key=>accepted.get(key)?.state==='checked');
   const inputs=[];
   if(ready){
    if(stage===1&&[2,4,5].includes(styleVersion)){
     inputs.push(original);
    }else if(stage===1&&ownStyle.has(id)){
     const anchor=prior.state==='approved'?previous.get(k):previous.get(key(3));
     if(prior.state==='approved'){
      const dest='refs/'+k+'-prior-'+anchor.sha256.slice(0,10)+path.extname(anchor.relative);
      await copyFile('../flow/'+anchor.relative,dest,constants.COPYFILE_EXCL).catch(e=>{if(e.code!=='EEXIST')throw e});
      inputs.push(await ref(k+'-prior',dest,anchor.sha256));
     }else inputs.push(original);
    }else if(stage===1)inputs.push(style[code],original);
    for(const parent of needs){
     const p=accepted.get(parent),dest='refs/'+parent+'-'+p.sha256.slice(0,10)+path.extname(p.relative);
     await copyFile(p.relative,dest,constants.COPYFILE_EXCL).catch(e=>{if(e.code!=='EEXIST')throw e});
     inputs.push(await ref(parent,dest,p.sha256));
    }
    if(stage===3&&!isYoung)inputs.push(original);
   }
   const job={id,key:k,stage,size:result?.size??targetSize,styleVersion,project:result?result.source.url.split('/edit/')[0]:activeProject,inputs,refs:[s.asset],needs,prompt};
   jobs.push(job);
   if(result){assert(ready,k);assert.deepEqual(result.parents,inputs.map(i=>i.sha256),k);assert.equal(result.source.prompt,prompt,k)}
   else if(ready)queue.push(job);
  }
  if(!result||result.state==='inspect'){out.push({...entry,pending:true});continue}
  const preview='preview/'+k+'-'+result.sha256+'.webp';
  try{const m=await sharp(preview).metadata();assert.equal(m.width,512);assert.equal(m.height,512)}
  catch{await sharp(result.relative).resize(512,512).webp({quality:94}).toFile(preview)}
  const rgb=await sharp(preview).resize(16,16).extract({top:0,left:0,width:1,height:1}).raw().toBuffer();
  out.push({...entry,...result,preview,backdrop:'#'+rgb.toString('hex')});
 }
}
assert.equal(new Set(out.map(r=>r.key)).size,rows.length);
const complete=days.filter(line=>out.filter(r=>!r.pending&&r.id===line.slice(0,4)).length===3).length;
const review={batch,edition:'-2k',total:days.length,complete,rows:out};
for(const [name,list] of Object.entries({review,queue,jobs}))await save(name+'.json',list);
const esc=x=>JSON.stringify(x).replaceAll('<','\\u003c');
const tmpl=await readFile(path.join(import.meta.dirname,'flow-concept-review.html'),'utf8');
await writeFile('index.html',tmpl.replace('__FLOW_DATA__',()=>esc(review)).replace('__APPROVED__',()=>esc(saved)));
await writeFile('web/queue.html','<!doctype html><meta charset="utf-8"><title>Flow · '+batch+'</title><h1>Phiếu vẽ '+targetSize/1024+'K</h1><pre style="white-space:pre-wrap">'+esc(queue).replaceAll('&','&amp;')+'</pre>');
await copyFile(path.join(import.meta.dirname,'flow-result-sheet.html'),'web/index.html');
console.log({complete,approved:votes.size,inspected:checked.size,inspect:[...accepted.values()].filter(r=>r.state==='inspect').length,ready:queue.length,planned:jobs.length,total:rows.length});
