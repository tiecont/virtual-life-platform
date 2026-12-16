// Run in the local legend review cache. The box is measured on a 160x240
// reference tile. Only cropped review stills are sent through the AI HD model.
const sharp = require('sharp')
const fs = require('node:fs')
const path = require('node:path')
const root='../../../review-legend'
const items=JSON.parse(fs.readFileSync(root+'/catalog.json')).items
if(fs.existsSync('supplement.json'))items.push(...JSON.parse(fs.readFileSync('supplement.json')))
const overrides=fs.existsSync('overrides.json')?JSON.parse(fs.readFileSync('overrides.json')):{}
for(const p of items)Object.assign(p,overrides[p.code])
const source=p=>p.still?path.join("stills",p.still):path.join(root,p.id+'.jpg')
const raw=p=>({left:Math.round(p.start*p.width),top:0,width:Math.round(p.width*p.span),height:p.height})
async function sheets(){
 for(let offset=0;offset<items.length;offset+=24){
  const comps=[]
  for(const [j,p] of items.slice(offset,offset+24).entries()){
   const top=Math.floor(j/6)*264,left=j%6*166
   const tile=await sharp(source(p)).extract(raw(p)).resize(160,240,{fit:'fill'}).png().toBuffer()
   const marks=Array.from({length:11},(_,k)=>'<path d="M0 '+(k+1)*20+'h7 M153 '+(k+1)*20+'h7 M'+(k+1)*20+' 0v6 M'+(k+1)*20+' 234v6" stroke="#fffe00" />').join('')
   comps.push({input:tile,left,top},{input:Buffer.from('<svg width="160" height="264">'+marks+'<text x="3" y="257" font-size="14" fill="white">'+p.code+' '+p.name.slice(0,12)+'</text></svg>'),left,top})
  }
  await sharp({create:{width:996,height:Math.ceil(comps.length/12)*264,channels:3,background:'#111'}}).composite(comps).jpeg({quality:92}).toFile('rect'+offset+'.jpg')
 }
}
if(process.argv[2]==='sheets')sheets()
const assert=require('node:assert/strict'),crypto=require('node:crypto')
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const boxes=Object.fromEntries(fs.readFileSync(path.join(__dirname,'legend-boxes.txt'),'utf8').trim().split('\n').map(l=>{const [code,...r]=l.split(/\s+/);return [code,r.map(Number)]}))
function rect(p){
 const b=raw(p)
 const [l,t,r,d]=boxes[p.code]
 assert(l>=0&&r<=160&&r>l&&t>=0&&d<=240&&d>t)
 return {left:b.left+Math.floor(l*b.width/160),top:Math.floor(t*b.height/240),width:Math.round((r-l)*b.width/160),height:Math.round((d-t)*b.height/240)}
}
const work='review-hd'
const key=p=>p.code+'-'+hash(JSON.stringify([p.sha256,boxes[p.code]])).slice(0,12)+'.png'
async function crop(){
 fs.mkdirSync(work+'/input',{recursive:true})
 fs.mkdirSync(work+'/sr',{recursive:true})
 for(const p of items){
  if(!boxes[p.code])continue
  assert.equal(hash(fs.readFileSync(source(p))),p.sha256)
  const file=work+'/input/'+key(p)
  if(!fs.existsSync(file))await sharp(source(p)).extract(rect(p)).png().toFile(file)
 }
 console.log('Ready',items.length)
}
if(process.argv[2]==='crop')crop()
async function finish(){
 const model='realesrgan-x4plus-anime'
 const dir=root+'/edits'
 fs.mkdirSync(dir,{recursive:true})
 const data=JSON.parse(fs.readFileSync(root+'/catalog.json'))
 if(fs.existsSync('supplement.json'))data.items.push(...JSON.parse(fs.readFileSync('supplement.json')))
 const matches=JSON.parse(fs.readFileSync(path.join(__dirname,'legend-matches.json')))
 for(const p of data.items){
  Object.assign(p,overrides[p.code])
  for(const [field,group] of Object.entries(matches))if(group[p.code])p[field]=group[p.code]
  p.candidate=!(p.inOriginal||p.previouslyKept||p.priorAlbum||p.priorDiscard)
 }
 const ids=new Set(),codes=new Set()
 for(const p of data.items){
  assert(!codes.has(p.code)&&!ids.has(p.id)&&boxes[p.code])
  codes.add(p.code);ids.add(p.id)
  const b=rect(p)
  const original=fs.readFileSync(work+'/input/'+key(p))
  const fn=work+'/sr/'+key(p)
  const meta=await sharp(fn).metadata()
  assert(meta.width===b.width*4&&meta.height===b.height*4,p.code)
  const options={fit:'inside',kernel:'lanczos3'}
  const {data:hd,info}=await sharp(fn).resize(1080,1080,options).png().toBuffer({resolveWithObject:true})
  assert(Math.max(info.width,info.height)===1080)
  for (const [suffix,bytes] of [['original',original],['hd',hd]]){
   const dest=dir+'/'+p.id+'-'+suffix+'.png'
   fs.writeFileSync(dest+'.tmp',bytes);fs.renameSync(dest+'.tmp',dest)
  }
  Object.assign(p,{crop:b,frameWidth:p.width,frameHeight:p.height,width:b.width,height:b.height,hdWidth:info.width,hdHeight:info.height,hdSha256:hash(hd),originalSha256:hash(original)})
 }
 const total=data.items.length
 data.model=model
 const sideAudit=JSON.parse(fs.readFileSync('side-audit.json'))
 const sides=Object.values(sideAudit)
 const stills=fs.readdirSync('stills').filter(f=>f.endsWith('.jpg')&&fs.statSync('stills/'+f).size)
 const stats={
   videos:sides.length,previews:sides.reduce((n,v)=>n+v.frames,0),
   leftGroups:sides.reduce((n,v)=>n+v.left.groups.length,0),
   rightGroups:sides.reduce((n,v)=>n+v.right.groups.length,0),
   stills:stills.length,withStills:new Set(stills.map(f=>f.split('-')[0])).size,
   uniqueScreens:new Set(data.items.map(p=>p.sha256)).size,
   first:items.filter(p=>!p.extra).length,supplement:items.filter(p=>p.extra).length,
   albumViews:data.items.filter(p=>p.albumSecond).length,
   previous:data.items.filter(p=>p.previouslyKept).length,
   compare:data.items.filter(p=>p.priorAlbum).length,
   omitted:data.items.filter(p=>p.priorDiscard).length,
   candidates:data.items.filter(p=>p.candidate).length,
   newCandidates:data.items.filter(p=>p.candidate&&p.extra).length,
   matchedOriginal:data.items.filter(p=>p.inOriginal).length,
   left:items.filter(p=>p.side==='left').length,right:items.filter(p=>p.side==='right').length
 }
 data.summary={...stats,total,groups:{},ranks:{}}
 for (const p of data.items)for(const [k,v]of [['groups',p.collection],['ranks',p.rank]])data.summary[k][v]=(data.summary[k][v]||0)+1
 const videos=Object.entries(sideAudit).map(([index,v])=>({
   index:+index,frames:v.frames,step:v.step,leftGroups:v.left.groups.length,rightGroups:v.right.groups.length,
   stills:stills.filter(f=>f.startsWith(index+'-')).length,
   left:data.items.filter(p=>p.video==index&&p.side==='left').map(p=>p.code),
   right:data.items.filter(p=>p.video==index&&p.side==='right').map(p=>p.code)
 }))
 fs.writeFileSync(root+'/side-report.json',JSON.stringify({summary:data.summary,
   notes:['Trái và phải là vị trí phát hiện trong trận. Ảnh có albumSecond lấy từ video 3 ở đúng mốc đó.',
          'Số lượng thẻ bao gồm cả các đối chiếu lịch sử. Chỉ hiển thị ứng viên chưa khớp trong hàng chờ mặc định.',
          'Đếm vùng trái và phải của mọi ảnh xem trước kể cả giao diện, cảnh chuyển và khung lặp.',
          'Nhóm tương tự chỉ dùng để rà hình. Nhiều nhóm có thể cùng một Pet. Một nhóm có thể gộp nhiều nhân vật.',
          'Thẻ là ứng viên duyệt. Số lượng không đại diện cho toàn bộ Pet của trò chơi.',
          'Video 117 chỉ có ảnh xem trước. Không đưa lại Goku đã bỏ và Loch đã chọn.',
          'Chưa xác minh dạng tiến hóa. Nhãn bậc là gợi ý.'],
   matches,videos},null,2)+'\n')
 const manifest=root+'/hd.json'
 fs.writeFileSync(manifest+'.tmp',JSON.stringify(data,null,2)+'\n')
 fs.renameSync(manifest+'.tmp',manifest)
 console.log('Verified',total,model)
}
if(process.argv[2]==='finish')finish()
