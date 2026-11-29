import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,chmod,lstat,mkdtemp,rename,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {privateDirectory} from './private-alpha-profile.mjs';

const execute=promisify(execFile);

async function generateCertificates(root,days){
 async function openssl(args){await execute('openssl',args,{cwd:root,timeout:15000,maxBuffer:1024**2});}
 await openssl(['req','-x509','-newkey','rsa:2048','-nodes','-keyout','ca.key','-out','ca.pem','-days',days,'-subj',days==='1'?'/CN=VL013 disposable CA':'/CN=Aetheria private alpha CA']);
 await openssl(['req','-x509','-newkey','rsa:2048','-nodes','-keyout','wrong-ca.key','-out','wrong-ca.pem','-days',days,'-subj','/CN=VL013 untrusted CA']);
 await openssl(['req','-newkey','rsa:2048','-nodes','-keyout','server.key','-out','server.csr','-subj','/CN=127.0.0.1']);
 await writeFile(root+'/server.ext','subjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n',{mode:0o600});
 await openssl(['x509','-req','-in','server.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-out','server.pem','-days',days,'-extfile','server.ext']);
 for(const name of ['ca.key','wrong-ca.key','server.key'])await chmod(root+'/'+name,0o600);
}
export async function prepareAdmissionTestTls(directory,pool,{persistent=false}={}){
 const project=process.env.AETHERIA_TEST_DB_PROJECT;
 assert.match(project??'',/^aetheria-soulbound-test-[a-f0-9]{8}$/,'TLS requires wrapper-owned Docker PG');
 const root=resolve(directory,'tls');
 if(persistent){
  await privateDirectory(directory);
  // Install the profile CA and its matching keys atomically. Reusing the same
  // bytes is safe if power is lost while copying files into persistent PGDATA.
  const present=await lstat(root).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if(!present){
   const staged=await mkdtemp(resolve(directory,'tls-'));
   try{await generateCertificates(staged,'3650');await rename(staged,root);}
   finally{await rm(staged,{recursive:true,force:true});}
  }
  await privateDirectory(root);
 }else{
  await mkdir(root,{recursive:true,mode:0o700});
  await generateCertificates(root,'1');
 }
 const container=(await execute('docker',['ps','--filter','label=com.docker.compose.project='+project,'--filter','label=com.docker.compose.service=db','--format','{{.ID}}','--no-trunc'])).stdout.trim();
 assert.match(container,/^[a-f0-9]{64}$/);
 const hash=async name=>createHash('sha256').update(await readFile(root+'/'+name)).digest('hex');
 const dbPath=persistent?'/var/lib/postgresql/alpha-data/vl013-':'/tmp/vl013-';
 return{
  caFile:root+'/ca.pem',wrongCaFile:root+'/wrong-ca.pem',certFile:root+'/server.pem',keyFile:root+'/server.key',
  publicFacts:{scope:persistent?'Private alpha loopback PostgreSQL TLS':'Ephemeral disposable PostgreSQL TLS; no production CA',caSha256:await hash('ca.pem'),serverSha256:await hash('server.pem'),privateKeysExcluded:true},enable:async()=>{
  for(const name of ['server.pem','server.key']){
   const staged='/tmp/next-vl013-'+name;
   await execute('docker',['cp',root+'/'+name,container+':'+staged]);
   await execute('docker',['exec','--user','0',container,'install','-o','postgres','-g','postgres','-m','600',staged,dbPath+name+'.new']);
   await execute('docker',['exec','--user','0',container,'mv','-f',dbPath+name+'.new',dbPath+name]);
   await execute('docker',['exec','--user','0',container,'rm','-f',staged]);
  }
  await pool.query("ALTER SYSTEM SET ssl_cert_file='"+dbPath+"server.pem'");
  await pool.query("ALTER SYSTEM SET ssl_key_file='"+dbPath+"server.key'");
  await pool.query("ALTER SYSTEM SET ssl_min_protocol_version='TLSv1.2'");
  await pool.query("ALTER SYSTEM SET ssl='on'");await pool.query('SELECT pg_reload_conf()');
 }};
}
