// Review only. Run with the directory of original videos, then inspect proof.jpg.
// Arguments: video directory and optional "publish" after checking the proof.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rename,copyFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const root=fileURLToPath(new URL('../../artifacts/pokiwar-production/',import.meta.url));
const out=resolve(root,'studio-ready'),gallery=resolve(root,'local-gallery');
const tmp=resolve(process.argv[2]),dir=resolve(out,'review-video');
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=async f=>JSON.parse(await readFile(f));
const trial=await read(resolve(out,'review-ai/trial.json'));
const frames=new Map((await read(resolve(out,'vision-batches.json'))).frames.map(f=>[f.key,f]));
const clips=[
  [12,'9Jl_dIRbifI.mp4','Primal Giaprey'],
  [27,'OAfux56325M.mp4','Linh Vật 2016'],
  [37,'UCF3V6MxCx8.webm','Galaxy White Kitsune'],
  [59,'iVsQoQxvxKk.mp4','Primal Pegasus']
];
const ff=(args)=>execFileSync('ffmpeg',['-loglevel','error',...args],{maxBuffer:256*1024**2});
function frame(file,time){
  return sharp(ff(['-ss',time.toFixed(3),'-i',file,'-frames:v','1','-f','image2pipe','-vcodec','png','-']));
}
const manifest=resolve(tmp,'video.json');
if(process.argv[3]==='publish'){
  const data=await read(manifest);
  assert.equal(data.proof,hash(await readFile(resolve(tmp,'proof.jpg'))));
  assert.deepEqual(data.items.map(x=>x.id),trial.items.map(x=>x.id));
  await mkdir(dir,{recursive:true});
  for(const item of data.items)for(const name of ['match','close']){
    const f=item.id+'-'+name+'.png';
    assert.equal(hash(await readFile(resolve(tmp,f))),item[name].hash);
    await copyFile(resolve(tmp,f),resolve(dir,f));
  }
  await writeFile(resolve(dir,'trial.tmp'),JSON.stringify(data,null,2));
  await rename(resolve(dir,'trial.tmp'),resolve(dir,'trial.json'));
  process.exit(0);
}
// Search close to the time of the corresponding storyboard frame. Use the
// entire frame to distinguish similar poses, without altering the output pixels.
const items=trial.items.map(({id,code})=>({id,code}));
for(const [ep,filename,title] of clips){
  const file=resolve(tmp,filename);
  const [stream]=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate','-of','json',file])).streams;
  const {width:W,height:H}=stream;
  assert.equal(stream.r_frame_rate,'25/1');
  const group=items.filter(i=>frames.get(i.code).path.includes('/tap-'+ep+'/'));
  const [w,h]=frames.get(group[0].code).size;
  const raw=ff(['-i',file,'-vf','scale='+w+':'+h+':flags=area','-pix_fmt','rgb24','-f','rawvideo','-']);
  const step=w*h*3;
  for(const item of group){
    const f=frames.get(item.code);
    const src=resolve(gallery,f.path);
    assert(src.startsWith(gallery+sep)&&hash(await readFile(src))===f.sha256);
    const ref=await sharp(src).raw().toBuffer();
    assert.equal(ref.length,step);
    const t=(Number(f.path.match(/anh-(\d+)/)[1])-1)*(ep===37?2:1);
    let best=Infinity,sec;
    for(let j=Math.max(0,(t-6)*25);j<=Math.min((t+3)*25,raw.length/step-1);j++){
      let sum=0;
      for(let k=0;k<step;k++)sum+=Math.abs(raw[j*step+k]-ref[k]);
      const error=sum/step+Math.abs(t-j/25)*.025;
      if(error<best){best=error;sec=j/25}
    }
    const [x,y,a,b]=f.boxes[0];
    const rect=[Math.round(x*W/w),Math.round(y*H/h),Math.round(a*W/w),Math.round(b*H/h)];
    Object.assign(item,{title,frame:[W,H]});
    const take=async (name,at,[left,top,width,height])=>{
      const region={left,top,width:Math.min(width,W-left),height:Math.min(height,H-top)};
      const data=await frame(file,at).extract(region).png().toBuffer();
      await writeFile(resolve(tmp,item.id+'-'+name+'.png'),data);
      item[name]={at,...region,hash:hash(data)};
    };
    console.log(item.code,t,sec,best.toFixed(2),rect);
    // In the transition at 45s a similar idle frame after the effect scores
    // higher. Keep the original timestamp to retain the attack pose.
    await take('match',ep===59 && t===45 ? t : sec,rect);
    let detail;
    if(ep===12)detail=[2,[288,0,665,500]];
    if(ep===37)detail=t>=60?[61.5,[310,0,660,520]]:[7.5,[415,0,540,520]];
    if(ep===59)detail=[66,[335,0,660,508]];
    if(ep===27)detail= t<20?[2,[495,88,284,315]]:t<52?[24,[390,0,490,504]]:t<80?[56,[335,0,635,504]]:[90,[405,0,465,504]];
    await take('close',...detail);
  }
}
const tiles=[];
for(const [i,item] of items.entries()){
  for(const [k,src] of [resolve(out,'review-ai',item.id+'-original.png'),...['match','close'].map(n=>resolve(tmp,item.id+'-'+n+'.png'))].entries()){
    tiles.push({left:(i%3*3+k)*160,top:Math.floor(i/3)*160,
      input:await sharp(src).resize(156,156,{fit:'contain',background:'#36373b'}).png().toBuffer()});
  }
}
const proof=await sharp({create:{width:1440,height:1120,channels:3,background:'#151918'}}).composite(tiles).jpeg({quality:93}).toBuffer();
await writeFile(resolve(tmp,'proof.jpg'),proof);
await writeFile(manifest,JSON.stringify({digest:trial.digest,items,proof:hash(proof)}));
