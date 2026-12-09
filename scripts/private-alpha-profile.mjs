import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {link,lstat,mkdir,open,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {isAbsolute,join} from 'node:path';

export const alphaProfiles = ['campaign', 'duel'];

export async function privateDirectory(directory) {
  assert.ok(isAbsolute(directory), 'The private alpha profile must use an absolute path');
  await mkdir(directory, {recursive:true,mode:0o700});
  const status=await lstat(directory);
  assert.ok(status.isDirectory()&&status.uid===process.getuid()&&(status.mode&0o077)===0,
    'Private alpha state must be an owner-only directory');
}

function loopbackPort() {
  return new Promise((fulfill,reject)=>{
    const server=createServer();
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      const {port}=server.address();
      server.close(error=>error?reject(error):fulfill(port));
    });
  });
}

export async function readAlphaProfile(directory) {
  await privateDirectory(directory);
  const file=join(directory,'profile.json');
  const status=await lstat(file);
  assert.ok(status.isFile()&&status.uid===process.getuid()&&(status.mode&0o077)===0,
    'Private alpha settings must be an owner-only regular file');
  const profile=JSON.parse(await readFile(file,'utf8'));
  const port=value=>Number.isInteger(value)&&value>1024&&value<65536;
  assert.equal(profile.schemaVersion,1);
  assert.match(profile.id,/^[a-f0-9]{8}$/);
  assert.match(profile.databasePassword,/^[a-f0-9]{64}$/);
  assert.match(profile.runtimePassword,/^[a-f0-9]{64}$/);
  assert.match(profile.sessionSecret,/^[A-Za-z0-9_-]{64}$/);
  assert.match(profile.storageKey,/^[a-f0-9]{64}$/);
  assert.ok(port(profile.apiPort)&&port(profile.nativePort)&&profile.apiPort!==profile.nativePort,
    'Invalid private alpha loopback ports');
  return {...profile,directory,project:'aetheria-soulbound-test-'+profile.id,
    role:'alpha_runtime_'+profile.id};
}

export async function ensureAlphaProfile(directory) {
  await privateDirectory(directory);
  try{return await readAlphaProfile(directory);}
  catch(error){if(error.code!=='ENOENT')throw error;}
  const apiPort=await loopbackPort();
  let nativePort;
  do{nativePort=await loopbackPort();}while(nativePort===apiPort);
  const pending=join(directory,'profile-'+randomUUID()+'.tmp');
  try{
    const file=await open(pending,'wx',0o600);
    try{
      await file.writeFile(JSON.stringify({
        schemaVersion:1,id:randomUUID().slice(0,8),apiPort,nativePort,
        databasePassword:randomBytes(32).toString('hex'),runtimePassword:randomBytes(32).toString('hex'),
        sessionSecret:randomBytes(48).toString('base64url'),storageKey:randomBytes(32).toString('hex'),
      })+'\n');
      await file.sync();
    }finally{await file.close();}
    try{await link(pending,join(directory,'profile.json'));}
    catch(error){if(error.code!=='EEXIST')throw error;}
  }finally{await rm(pending,{force:true});}
  return readAlphaProfile(directory);
}
