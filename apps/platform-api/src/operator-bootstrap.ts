import {constants} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {lstat,mkdir,mkdtemp,open} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {Pool} from 'pg';
import {readConfig} from './shared/config/environment';
import {OperatorService} from './features/identity/modules/operators/application/operator-service';
import {totp} from './features/identity/modules/operators/infrastructure/operator-crypto';

async function writePrivateJson(path:string,data:unknown) {
 const file=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{await file.writeFile(JSON.stringify(data,null,2)+'\n');await file.sync();}
 finally{await file.close();}
}

async function seedLocalOperator(databaseUrl:string,adminOrigin:string,key:string) {
 const database=new URL(databaseUrl),admin=new URL(adminOrigin);
 if(process.env.NODE_ENV!=='development'||database.protocol!=='postgresql:'||database.hostname!=='db'||
    database.port!=='5432'||database.search||database.hash||admin.origin!==adminOrigin||
    admin.protocol!=='http:'||admin.hostname!=='127.0.0.1'){
  throw Error('Local operator seed requires the development Compose API and a loopback admin origin');
 }
 const pool=new Pool({connectionString:databaseUrl,connectionTimeoutMillis:3000});
 try{
  const existing=await pool.query<{configured:boolean}>('SELECT EXISTS (SELECT 1 FROM identity_operator) AS configured');
  if(existing.rows[0]?.configured){console.log('Local operator already configured.');return;}
  const artifacts=resolve(__dirname,'../../../artifacts');
  await mkdir(artifacts,{recursive:true,mode:0o700});
  if(!(await lstat(artifacts)).isDirectory())throw Error('Private output requires a real artifacts directory');
  const folder=await mkdtemp(join(artifacts,'local-operator-'));
  const password=randomBytes(24).toString('base64url');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const totpSecret=Array.from(randomBytes(32),byte=>alphabet[byte&31]).join('');
  // Keep enrollment recoverable even if the recovery file cannot be written after database commit.
  await writePrivateJson(join(folder,'login.json'),{password,totpSecret,issuer:'Aetheria Local',account:'operator'});
  console.log('Private enrollment folder: '+folder);
  // Provision against the previous time step so the current authenticator code can be used to sign in.
  const result=await new OperatorService(pool,key).bootstrap({password,totpSecret,code:totp(totpSecret,Date.now()-30_000)});
  await writePrivateJson(join(folder,'recovery.json'),result);
  console.log('Local operator provisioned. Recovery codes saved to recovery.json.');
 }finally{await pool.end();}
}

// Out-of-band only. No HTTP bootstrap, env password, command-line secret or printout.
async function main(){
 const [input,output,...extra]=process.argv.slice(2);
 const config=readConfig();if(!config.OPERATOR_AUTH_KEY||!config.ADMIN_ORIGIN)throw Error('Operator configuration required');
 if(input==='--seed-local'&&!output&&!extra.length){
  await seedLocalOperator(config.DATABASE_URL,config.ADMIN_ORIGIN,config.OPERATOR_AUTH_KEY);
  return;
 }
 if(!input||!output||extra.length||resolve(input)===resolve(output))throw Error('Explicit separate private input/output paths required');
 const source=await open(input,constants.O_RDONLY|constants.O_NOFOLLOW);let value:unknown;
 try{const stat=await source.stat();if(!stat.isFile()||stat.size>4096||(stat.mode&0o777)!==0o600||stat.uid!==process.getuid?.())throw Error('Private owner-only bootstrap file required');value=JSON.parse(await source.readFile('utf8'));}finally{await source.close();}
 const destination=await open(output,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 const pool=new Pool({connectionString:config.DATABASE_URL,connectionTimeoutMillis:3000});
 try{const result=await new OperatorService(pool,config.OPERATOR_AUTH_KEY).bootstrap(value);await destination.writeFile(JSON.stringify(result,null,2)+'\n');await destination.sync();console.log('Operator provisioned; private recovery material saved. No session created.');}
 finally{await destination.close();await pool.end();}
}
void main().catch(()=>{console.error('Operator bootstrap rejected; check private input/output, explicit configuration, schema and singleton state. No credentials emitted.');process.exitCode=1;});
