// One reviewed view per identity. Input directory contains local video frames and
// a shot list in shots.json (name, source frame filename, crop or prior close-up).
// Steps: prepare, render, publish. Compare both proofs before publishing.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,copyFile} from 'node:fs/promises';
import {resolve,join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const [, ,action,workspace,ncnn]=process.argv;
const work=resolve(workspace);
const studio=fileURLToPath(new URL('../../artifacts/pokiwar-production/studio-ready/',import.meta.url));
const json=async path=>JSON.parse(await readFile(path));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const model='realesrgan-x4plus-anime';
const original=join(work,'crops'), sr=join(work,'upscaled'), dest=join(studio,'review-unique');
const shots=await json(join(work,'shots.json'));
const old=await json(join(studio,'review-video/trial.json'));
assert.equal(shots.length,20);
assert.equal(new Set(shots.map(([name])=>name.toLowerCase())).size,20);
async function proof(rows,suffix){
  const tiles=[];
  for(const [i,item] of rows.entries()){
    const bytes=await readFile(join(work,item.id+'-'+suffix+'.png'));
    assert.equal(hash(bytes),item[suffix+'Sha256']);
    tiles.push({input:await sharp(bytes).resize(290,260,{fit:'contain',background:'#1a2123'}).png().toBuffer(),
      left:(i%5)*296,top:Math.floor(i/5)*266});
  }
  const bytes=await sharp({create:{width:1480,height:1064,channels:3,background:'#313839'}}).composite(tiles).jpeg({quality:94}).toBuffer();
  await writeFile(join(work,suffix+'.jpg'),bytes);
  return hash(bytes);
}
if(action==='prepare'){
  await mkdir(original,{recursive:true});
  const rows=[];
  for(const [name,file,rect] of shots){
    assert.equal(file,basename(file));
    let bytes;
    if(rect){
      const [left,top,width,height]=rect;
      bytes=await sharp(join(work,'frames',file)).extract({left,top,width,height}).removeAlpha().png().toBuffer();
    }else{
      const shot=old.items.find(x=>x.code===file);
      bytes=await readFile(join(studio,'review-video',shot.id+'-close.png'));
      assert.equal(hash(bytes),shot.close.hash);
    }
    const {width,height}=await sharp(bytes).metadata();
    const originalSha256=hash(bytes),id=originalSha256.slice(0,28);
    const code='HD'+String(rows.length+1).padStart(2,'0');
    await writeFile(join(work,id+'-original.png'),bytes);
    await writeFile(join(original,id+'.png'),bytes);
    rows.push({id,name,code,width,height,originalSha256});
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,20);
  const input=await proof(rows,'original');
  await writeFile(join(work,'inputs.json'),JSON.stringify({rows,input}));
}else if(action==='render'){
  const {rows,input}=await json(join(work,'inputs.json'));
  assert.equal(hash(await readFile(join(work,'original.jpg'))),input);
  const bin=resolve(ncnn);
  assert.equal(hash(await readFile(join(bin,'models',model+'.bin'))),'fe01c269cfd10cdef8e018ab66ebe750cf79c7af4d1f9c16c737e1295229bacc');
  await mkdir(sr,{recursive:true});
  const missing=[];
  for(const item of rows){
    const f=item.id+'.png';
    assert.equal(hash(await readFile(join(original,f))),item.originalSha256);
    try{
      const meta=await sharp(join(sr,f)).metadata();
      assert.equal(meta.width,item.width*4);assert.equal(meta.height,item.height*4);
    }catch(e){missing.push(f)}
  }
  if(missing.length){
    const pending=join(work,'to-render-'+Date.now());
    await mkdir(pending);
    for(const f of missing)await copyFile(join(original,f),join(pending,f));
    execFileSync(join(bin,'realesrgan-ncnn-vulkan'),['-i',pending,'-o',sr,'-n',model,'-s','4',
      '-g',process.env.SR_GPU||'0','-t','256','-j','1:1:1','-f','png'],{cwd:bin,stdio:'inherit'});
  }
  for(const item of rows){
    const f=item.id+'.png';
    const ai=sharp(join(sr,f)),meta=await ai.metadata();
    assert.equal(meta.width,item.width*4);assert.equal(meta.height,item.height*4);
    const {data,info}=await ai.resize(1080,1080,{fit:'inside'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(Math.max(info.width,info.height),1080);
    const ref=await sharp(join(original,f)).resize(info.width,info.height).removeAlpha().raw().toBuffer();
    // Preserve the colour of the source, limiting changes near fine details.
    for(let i=0;i<data.length;i++)data[i]=Math.round(ref[i]+.88*(data[i]-ref[i]));
    const png=await sharp(data,{raw:info}).png().toBuffer();
    await writeFile(join(work,item.id+'-hd.png'),png);
    Object.assign(item,{hdWidth:info.width,hdHeight:info.height,hdSha256:hash(png)});
  }
  const output=await proof(rows,'hd');
  await writeFile(join(work,'ready.json'),JSON.stringify({model,input,output,items:rows},null,2));
}else if(action==='publish'){
  const data=await json(join(work,'ready.json'));
  assert.equal(data.items.length,20);
  assert.equal(data.output,hash(await readFile(join(work,'hd.jpg'))));
  assert.equal(data.input,hash(await readFile(join(work,'original.jpg'))));
  await mkdir(dest,{recursive:true});
  for(const item of data.items)for(const v of ['original','hd']){
    const file=item.id+'-'+v+'.png';
    const buf=await readFile(join(work,file));
    assert.equal(hash(buf),item[v+'Sha256']);
    await writeFile(join(dest,file),buf);
  }
  await copyFile(join(work,'ready.json'),join(dest,'trial.tmp'));
  await rename(join(dest,'trial.tmp'),join(dest,'trial.json'));
}else throw Error('Use prepare, render or publish');
