// Independently curated stills for the one-second inspection. Run in the local legend cache.
// Input lines: video{l|r|c}second left top right bottom rank display name (source pixels).
// Render, then inspect the output locally before using --publish.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp')
const {execFileSync}=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const dir='../../../review-legend',dataFile=dir+'/hd.json',auditFile=dir+'/side-report.json'
const read=f=>JSON.parse(fs.readFileSync(f)),hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const write=(f,obj)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(obj,null,2)+'\n');fs.renameSync(f+'.tmp',f)}
const names=new Set(),normalize=n=>n.normalize('NFC').toLowerCase().replace(/[^\p{L}\d]/gu,'')
const data=read(dataFile),report=read(auditFile),base=data.items.filter(p=>!p.secondPass)
for(const p of [...base,...read('../../../review-library/catalog.json').items,...read('../../../pet-studio-original-catalog.json').pets])names.add(normalize(p.name))
const videos=fs.readFileSync('videos','utf8').trim().split('\n')
const tmp='fps1/selected'
const annotations=fs.existsSync('fps1/inspection.json')?read('fps1/inspection.json'):{}
const clips=fs.existsSync('fps1/notches.json')?read('fps1/notches.json'):{}
fs.mkdirSync(tmp,{recursive:true})
async function render(){
 const shots=[]
 const entries=fs.readFileSync('fps1/choices.txt','utf8').split('\n').filter(l=>l.trim()&&!l.startsWith('#'))
 for(const line of entries){
  const [key,x,y,x2,y2,rank,...rest]=line.trim().split(/\s+/)
  const [,i,r,t]=key.match(/^(\d+)([lrc])(\d+)$/),name=rest.join(' ')
  assert(name&& !names.has(normalize(name)),name)
  names.add(normalize(name))
  const side=r==='c'?'center':r==='l'?'left':'right'
  const check=read('fps1/'+i+'/lanes.json')
  assert(check[side].some(g=>g.members.includes(+t)))
  const source=i+'-'+t+'.jpg',image=fs.readFileSync('stills/'+source),meta=await sharp(image).metadata()
  const crop={left:+x,top:+y,width:x2-x,height:y2-y}
  assert(crop.width>60&&crop.height>60&&crop.left>=0&&crop.top>=0&&+x2<=meta.width&&+y2<=meta.height)
  assert(crop.width<meta.width*.55 && crop.height<meta.height*.92)
  const id=hash('fps1:'+normalize(name)).slice(0,28),code='F'+String(shots.length+1).padStart(3,'0')
  // For an irregular crop the clear region is specified in source coordinates.
  const notch=clips[key]
  const clip=async(img,scale)=>{
    if(!notch)return img.png().toBuffer()
    const [right,bottom]=notch
    assert(right>crop.left&&right<+x2&&bottom>crop.top&&bottom<+y2)
    return img.ensureAlpha().composite([{left:0,top:0,blend:'dest-out',input:{create:{
      width:Math.ceil((right-crop.left)*scale),height:Math.ceil((bottom-crop.top)*scale),channels:4,background:'#ffffff'
    }}}]).png().toBuffer()
  }
  const original=await clip(sharp(image).extract(crop),1)
  const stem=tmp+'/'+hash(original).slice(0,24)
  fs.writeFileSync(stem+'.png',original)
  if(!fs.existsSync(stem+'-x4.png'))execFileSync('../realesrgan-ncnn-vulkan',['-i',stem+'.png','-o',stem+'-x4.png','-m','../models','-n','realesrgan-x4plus-anime','-s','4','-g','0','-t','256','-j','1:1:1','-f','png'],{stdio:'pipe'})
  const sr=sharp(stem+'-x4.png'),high=await sr.metadata()
  assert(high.width===crop.width*4&&high.height===crop.height*4)
  const hd=await clip(sr.resize(1080,1080,{fit:'inside'}),1080/Math.max(crop.width,crop.height))
  const info=await sharp(hd).metadata()
  assert(Math.max(info.width,info.height)===1080)
  const pet={id,code,collection:/^pukiwo/i.test(videos[i-1].split('|')[2])?'pukiwo':'pokiwar',candidate:true,secondPass:true,side,name,rank,stage:null,
    video:+i,second:+t,time:Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),title:videos[i-1].split('|').slice(2).join('|'),
    start:r==='c' ? 0.25 : r==='l' ? 0 : 0.5,...(side==='center'?{albumSecond:+t}:{}),span:.5,still:source,sha256:hash(image),frameWidth:meta.width,frameHeight:meta.height,
    width:crop.width,height:crop.height,crop,...(notch?{notch}:{}),hdWidth:info.width,hdHeight:info.height,hdSha256:hash(hd),originalSha256:hash(original)}
  const detail=annotations[key]
  if(detail?.variantOf)pet.variantOf=detail.variantOf
  if(detail?.sighting){
   const {video,second,side}=detail.sighting
   const track=read('fps1/'+video+'/lanes.json')
   assert(['left','right'].includes(side)&&track[side].some(g=>g.members.includes(second)))
   pet.sighting=detail.sighting
  }
  shots.push(pet)
  fs.writeFileSync(tmp+'/'+code+'.png',hd)
  if(process.argv.includes('--publish')){
   for(const [variant,b] of [['hd',hd],['original',original]]){
    const file=dir+'/edits/'+id+'-'+variant+'.png'
    if(fs.existsSync(file))assert(hash(fs.readFileSync(file))===hash(b))
    else fs.writeFileSync(file,b,{flag:'wx'})
   }
  }
  console.log(code,name,pet.width,pet.height)
 }
 if(!process.argv.includes('--publish'))return
 const old=data.items.filter(p=>p.secondPass)
 for(const [j,p] of old.entries())assert(shots[j]?.id===p.id&&shots[j].hdSha256===p.hdSha256)
 data.items=[...base,...shots]
 const count=cb=>data.items.filter(cb).length
 const summary={...data.summary,albumViews:count(p=>!!p.albumSecond),secondPass:shots.length,candidates:count(p=>p.candidate),total:data.items.length,
  left:count(p=>p.side==='left'),right:count(p=>p.side==='right'),center:count(p=>p.side==='center'),uniqueScreens:new Set(data.items.map(p=>p.sha256)).size,groups:{},ranks:{}}
 for(const p of data.items)for(const [k,v]of [['groups',p.collection],['ranks',p.rank]])summary[k][v]=(summary[k][v]||0)+1
 for(const v of report.videos)for(const side of ['left','right','center'])v[side]=data.items.filter(p=>p.video==v.index&&p.side===side).map(p=>p.code)
 const scan=read(dir+'/coverage-1s.json')
 data.scan=scan.summary
 report.scan=scan.summary
 report.notes=report.notes.filter(n=>!n.startsWith('Video 117')&&!n.startsWith('Rà bổ sung'))
 report.notes.push('Rà bổ sung theo từng giây. Xem coverage-1s.json để kiểm tra mức độ bao phủ. Các thẻ F là kết quả từ lượt này.')
 report.secondPass=shots.map(({code,name,video,second,side,variantOf,sighting})=>({code,name,video,second,side,variantOf,sighting}))
 report.summary=data.summary=summary
 write(auditFile,report)
 write(dataFile,data)
}
render().catch(e=>{console.error(e);process.exitCode=1})
