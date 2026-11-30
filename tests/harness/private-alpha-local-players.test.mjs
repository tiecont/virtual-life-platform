import assert from 'node:assert/strict';
import {lstat,mkdir,mkdtemp,readFile,readdir,rm,symlink,utimes,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {requestAlphaLocalPlayer,startAlphaLocalPlayers} from '../../scripts/private-alpha-local-players.mjs';

async function readProbe(path) {
 for(let attempt=0;attempt<50;attempt++){
  try{return JSON.parse(await readFile(path,'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
  await delay(20);
 }
 throw Error('Local player never wrote its probe');
}

test('Alpha local players share only the live loopback authority and keep stable seat storage',async()=>{
 const campaign=await mkdtemp(join(tmpdir(),'alpha-local-players-'));
 const runs=join(campaign,'runs');
 await mkdir(runs,{mode:0o700});
 const run=await mkdtemp(join(runs,'run-'));
 const launcher={
  campaign,run,binary:process.execPath,
  args:['-e',`
   const {writeFileSync}=require('node:fs');
   const {join}=require('node:path');
   const keys=['AETHERIA_ALPHA_LOCAL_SEAT','AETHERIA_ALPHA_ROUTE_REQUEST','AETHERIA_ARENA8_NATIVE',
    'AETHERIA_ARENA8_NATIVE_CA','AETHERIA_ARENA8_FUNCTIONAL','DATABASE_URL','SESSION_SECRET',
    'XDG_CONFIG_HOME','XDG_CACHE_HOME','XDG_DATA_HOME'];
   const vars=Object.fromEntries(keys.filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
   vars.pid=process.pid;
   vars.argv=process.argv.slice(1);
   const path=join(vars.XDG_CONFIG_HOME,'probe');
   writeFileSync(path+'.tmp',JSON.stringify(vars));
   require('node:fs').renameSync(path+'.tmp',path);
   setInterval(()=>{},500);
  `,'--','-aetheria-private-alpha'],
  environment:{
   ...process.env,AETHERIA_ARENA8_NATIVE:'http://127.0.0.1:32199',
   AETHERIA_ARENA8_NATIVE_CA:join(run,'ca.pem'),AETHERIA_ALPHA_ROUTE_REQUEST:'primary-route',
   DATABASE_URL:'integration-fixture-database',SESSION_SECRET:'integration-fixture-session',
  },
 };
 let host;
 try{
  await assert.rejects(requestAlphaLocalPlayer(campaign),/Open Aetheria Alpha/);
  await assert.rejects(startAlphaLocalPlayers({...launcher,
   environment:{...launcher.environment,AETHERIA_ARENA8_NATIVE:'http://127.0.0.1.example:32199'},
  }),/owned loopback campaign/);
  host=await startAlphaLocalPlayers(launcher);
  const inbox=join(run,'local-players');
  await symlink(runs,join(inbox,'local-player-SYMLNK'));
  const stale=await mkdtemp(join(inbox,'local-player-'));
  await utimes(stale,0,0);
  const invalid=await mkdtemp(join(inbox,'local-player-'));
  await writeFile(join(invalid,'invalid-payload'),'4');
  const results=await Promise.all(Array.from({length:3},()=>requestAlphaLocalPlayer(campaign)));
  assert.deepEqual(results.sort(),[2,3,4]);
  await assert.rejects(requestAlphaLocalPlayer(campaign),/All four/);
  assert.deepEqual(await readdir(stale),[]);
  assert.deepEqual(await readdir(invalid),['invalid-payload']);
  assert.equal((await lstat(join(inbox,'local-player-SYMLNK'))).isSymbolicLink(),true);
  const probes=[];
  for(const seat of results){
   const root=join(campaign,'local-player-'+seat);
   const unity=join(root,'unity');
   const probe=await readProbe(join(unity,'probe'));
   assert.equal(probe.AETHERIA_ALPHA_LOCAL_SEAT,String(seat));
   assert.equal(probe.AETHERIA_ARENA8_NATIVE,launcher.environment.AETHERIA_ARENA8_NATIVE);
   assert.equal(probe.AETHERIA_ARENA8_NATIVE_CA,launcher.environment.AETHERIA_ARENA8_NATIVE_CA);
   assert.equal(probe.AETHERIA_ARENA8_FUNCTIONAL,'1');
   assert.equal(probe.XDG_CONFIG_HOME,unity);
   assert.equal(probe.XDG_DATA_HOME,join(root,'data'));
   assert.equal(probe.XDG_CACHE_HOME,join(root,'cache'));
   for(const directory of [root,unity,probe.XDG_DATA_HOME,probe.XDG_CACHE_HOME])
    assert.equal((await lstat(directory)).mode&0o077,0);
   for(const sensitive of ['DATABASE_URL','SESSION_SECRET','AETHERIA_ALPHA_ROUTE_REQUEST'])
    assert.equal(probe[sensitive],undefined);
   assert.deepEqual(probe.argv,['-aetheria-private-alpha','-logFile',join(run,'player-'+seat+'.log')]);
   probes.push(probe);
  }
  const first=probes[0];
  process.kill(first.pid,'SIGTERM');
  for(let i=0;i<50;i++){
   try{process.kill(first.pid,0);}catch(error){if(error.code==='ESRCH')break;throw error;}
   await delay(20);
  }
  assert.equal(await requestAlphaLocalPlayer(campaign),2);
  await host.stop();
  host=undefined;
  for(const probe of probes)assert.throws(()=>process.kill(probe.pid,0),{code:'ESRCH'});
  await assert.rejects(requestAlphaLocalPlayer(campaign),/Open Aetheria Alpha/);
  await writeFile(join(campaign,'local-players-host.json'),JSON.stringify({pid:process.pid,start:'0',run:'run-abc123'}),{mode:0o600});
  await assert.rejects(requestAlphaLocalPlayer(campaign),/Open Aetheria Alpha/);
 }finally{
  await host?.stop();
  await rm(campaign,{recursive:true,force:true});
 }
});
