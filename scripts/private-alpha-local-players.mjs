import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {lstat,mkdtemp,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {privateDirectory} from './private-alpha-profile.mjs';
import {toolEnvironment} from './test-environment.mjs';

const seats=[2,3,4];
const hostFile='local-players-host.json';
const runName=/^run-[a-zA-Z0-9]{6}$/;
const requestName=/^local-player-[a-zA-Z0-9]{6}$/;
const POLL_MS=150;
const REQUEST_MS=5000;

async function ownedJson(file) {
 const status=await lstat(file);
 assert.ok(status.isFile()&&status.uid===process.getuid()&&(status.mode&0o077)===0&&status.size<512);
 return JSON.parse(await readFile(file,'utf8'));
}

async function privateExistingDirectory(directory) {
 const status=await lstat(directory);
 assert.ok(status.isDirectory()&&status.uid===process.getuid()&&(status.mode&0o077)===0);
 return status;
}

async function processStart(pid) {
 assert.ok(Number.isSafeInteger(pid)&&pid>0);
 const proc='/proc/'+pid;
 assert.equal((await lstat(proc)).uid,process.getuid());
 const stat=await readFile(join(proc,'stat'),'utf8');
 const [state,...fields]=stat.slice(stat.lastIndexOf(')')+2).split(' ');
 assert.ok(state!=='Z'&&state!=='X'&&/^\d+$/.test(fields[18]));
 return fields[18];
}

function atomicReceipt(directory,file,value) {
 const pending=join(directory,file+'.tmp');
 return writeFile(pending,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600})
  .then(()=>rename(pending,join(directory,file)));
}

export async function requestAlphaLocalPlayer(campaign) {
 let host,inbox;
 try{
  await privateExistingDirectory(campaign);
  host=await ownedJson(join(campaign,hostFile));
  assert.equal(host.start,await processStart(host.pid));
  assert.match(host.run,runName);
  const runs=join(campaign,'runs');
  await privateExistingDirectory(runs);
  const run=join(runs,host.run);
  await privateExistingDirectory(run);
  inbox=join(run,'local-players');
  await privateExistingDirectory(inbox);
 }catch{
  throw Error('Open Aetheria Alpha and wait for Central Plaza before adding a local player.');
 }
 let request;
 try{
  request=await mkdtemp(join(inbox,'local-player-'));
  const deadline=Date.now()+REQUEST_MS;
  while(Date.now()<deadline){
   const result=await ownedJson(join(request,'result')).catch(error=>{
    if(error.code!=='ENOENT')throw error;
   });
   if(result?.status==='started'&&seats.includes(result.seat))return result.seat;
   if(result?.status==='full')throw Error('All four local player windows are open.');
   if(result?.status==='failed')throw Error('A local player window could not start. Check the private Alpha player log.');
   if(await processStart(host.pid).catch(()=>null)!==host.start)
    throw Error('The Aetheria Alpha campaign closed. Reopen Central Plaza and try again.');
   await delay(POLL_MS);
  }
  throw Error('The Aetheria Alpha campaign did not answer. Wait for Central Plaza or reopen it.');
 }catch(error){
  if(error.code==='ENOENT')throw Error('The Aetheria Alpha campaign closed. Reopen Central Plaza and try again.');
  throw error;
 }finally{
  if(request)await rm(request,{recursive:true,force:true});
 }
}

export async function startAlphaLocalPlayers({campaign,run,binary,args,environment}) {
 const origin=new URL(environment.AETHERIA_ARENA8_NATIVE);
 assert.ok(origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&origin.port&&
  origin.origin===environment.AETHERIA_ARENA8_NATIVE,'Local players require the owned loopback campaign');
 assert.ok(isAbsolute(environment.AETHERIA_ARENA8_NATIVE_CA));
 const clientEnvironment={
  ...toolEnvironment(environment),
  AETHERIA_ARENA8_NATIVE:origin.origin,
  AETHERIA_ARENA8_NATIVE_CA:environment.AETHERIA_ARENA8_NATIVE_CA,
  AETHERIA_ARENA8_FUNCTIONAL:'1',
 };
 assert.equal(dirname(run),join(campaign,'runs'));
 assert.match(basename(run),runName);
 await privateExistingDirectory(campaign);
 await privateExistingDirectory(dirname(run));
 await privateExistingDirectory(run);
 const inbox=join(run,'local-players');
 await privateDirectory(inbox);
 const host={pid:process.pid,start:await processStart(process.pid),run:basename(run)};
 const marker=join(campaign,hostFile);
 await atomicReceipt(inbox,'host',host);
 await rename(join(inbox,'host'),marker);

 const players=new Map();
 const processed=new Set();
 let stopping=false;
 async function launchSeat(seat) {
  const root=join(campaign,'local-player-'+seat);
  const profiles={XDG_CONFIG_HOME:join(root,'unity'),XDG_DATA_HOME:join(root,'data'),XDG_CACHE_HOME:join(root,'cache')};
  await privateDirectory(root);
  await Promise.all(Object.values(profiles).map(privateDirectory));
  if(stopping)throw Error('Campaign closed');
  const player=spawn(binary,[...args,'-logFile',join(run,'player-'+seat+'.log')],
   {env:{...clientEnvironment,...profiles,AETHERIA_ALPHA_LOCAL_SEAT:String(seat),
    AETHERIA_ALPHA_PRESENTATION_FILE:join(root,'presentation.json')},stdio:'ignore'});
  const exited=new Promise(done=>player.once('close',done));
  players.set(seat,{player,exited});
  void exited.then(()=>players.delete(seat));
  await new Promise((done,fail)=>{player.once('spawn',done);player.once('error',fail);});
 }
 async function respond(request) {
  const directory=join(inbox,request);
  const status=await privateExistingDirectory(directory);
  if(Date.now()-status.mtimeMs>REQUEST_MS||(await readdir(directory)).length!==0)return;
  if(stopping)return;
  const seat=seats.find(candidate=>!players.has(candidate));
  let receipt={status:'full'};
  if(seat){
   try{
    await launchSeat(seat);
    receipt={status:'started',seat};
   }catch{
    receipt={status:'failed'};
   }
  }
  await atomicReceipt(directory,'result',receipt);
 }
 const loop=(async()=>{
  while(!stopping){
   const requests=(await readdir(inbox)).filter(name=>requestName.test(name));
   for(const previous of processed)if(!requests.includes(previous))processed.delete(previous);
   for(const request of requests){
    if(stopping)break;
    if(processed.has(request))continue;
    processed.add(request);
    await respond(request).catch(()=>{});
   }
   if(!stopping)await delay(POLL_MS);
  }
 })();
 void loop.catch(()=>{});
 return {async stop(){
  stopping=true;
  const active=await ownedJson(marker).catch(()=>null);
  if(active?.pid===host.pid&&active.start===host.start&&active.run===host.run)
   await rm(marker,{force:true});
  await loop.catch(()=>{});
  const closing=[...players.values()];
  for(const {player} of closing)player.kill('SIGTERM');
  const limit=setTimeout(()=>{for(const {player} of closing)player.kill('SIGKILL');},2000);
  try{await Promise.all(closing.map(({exited})=>exited));}
  finally{clearTimeout(limit);await rm(inbox,{recursive:true,force:true});}
 }};
}
