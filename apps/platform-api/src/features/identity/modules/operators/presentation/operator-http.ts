import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify';
import {z} from 'zod';
import {OperatorLoginSchema,OperatorRecoverySchema} from '@aetheria/contracts';
import type {Config} from '../../../../../shared/config/environment';
import {DomainError} from '../../../../../shared/common/errors';
import {apiErrorHandler} from '../../../../../shared/common/http-errors';
import {WindowLimiter} from '../../accounts/domain/limits';
import type {OperatorService} from '../application/operator-service';
import type {PrivacyRequestService} from '../../privacy/application/privacy-requests';
import type {AccountControlService} from '../../accounts/application/account-control';
export const operatorCookieName=(production:boolean)=>production?'__Host-city_operator':'city_operator';
const operatorRefreshCookieName=(production:boolean)=>production?'__Host-city_operator_refresh':'city_operator_refresh';
export function registerOperator(http:FastifyInstance,config:Config,service:OperatorService|undefined,now=Date.now,accounts?:AccountControlService,privacy?:PrivacyRequestService){
 const production=config.NODE_ENV==='production';
 const localStudio = config.NODE_ENV === 'development' && config.ADMIN_ORIGIN &&
   ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(config.ADMIN_ORIGIN).hostname);
 const originalRead = (req: FastifyRequest) => localStudio && req.method === 'GET' &&
   req.routeOptions.url === '/v1/operator/session' && req.headers['x-aetheria-studio-read'] === 'original';
 const limiter=new WindowLimiter(now,1000),name=operatorCookieName(production),refreshName=operatorRefreshCookieName(production);
 const options={path:'/',httpOnly:true,secure:config.NODE_ENV==='production',sameSite:'strict' as const};
 const token=(req:FastifyRequest)=>{const value=req.cookies[name];if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw new DomainError('UNAUTHENTICATED',401,'Operator authentication required');return value;};
 const cookies=(reply:FastifyReply,result:Awaited<ReturnType<OperatorService['login']>>)=>{
  const maxAge=(expiresAt:string)=>Math.max(0,Math.floor((Date.parse(expiresAt)-now())/1000));
  reply.setCookie(name,result.token,{...options,maxAge:maxAge(result.session.expiresAt)});
  reply.setCookie(refreshName,result.refreshToken,{...options,maxAge:maxAge(result.session.refreshExpiresAt!)});
 };
 function takeOperatorBudget(req: FastifyRequest) {
  if (!limiter.take('http:' + req.ip, 60) || !limiter.take('operator-total', 120)) {
   throw new DomainError('RATE_LIMITED', 429, 'Please wait before trying again');
  }
 }
 http.register(async api=>{
  api.setErrorHandler(apiErrorHandler);
  api.addHook('onRequest',async req=>{
   if(!service)throw new DomainError('NOT_FOUND',404,'Route not found');
   if (!originalRead(req)) takeOperatorBudget(req);
   if(req.method==='POST'&&['/v1/operator/login','/v1/operator/recover','/v1/operator/step-up'].includes(req.routeOptions.url??'')&&!limiter.take('auth:'+req.ip,5,5*60000))throw new DomainError('RATE_LIMITED',429,'Please wait before authenticating');
  });
  api.post('/login',async(req,reply)=>{const result=await service!.login(OperatorLoginSchema.parse(req.body));cookies(reply,result);return result.session;});
  api.post('/refresh',async(req,reply)=>{
   if(!config.ADMIN_ORIGIN||req.headers.origin!==config.ADMIN_ORIGIN)throw new DomainError('FORBIDDEN',403,'Origin is not allowed');
   z.strictObject({}).parse(req.body??{});
   const matches=(req.headers.cookie??'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(refreshName+'='));
   if(matches.length!==1)throw new DomainError('UNAUTHENTICATED',401,'Operator authentication required');
   const result=await service!.refresh(matches[0].slice(refreshName.length+1));cookies(reply,result);return result.session;
  });
  api.post('/recover',req=>service!.recover(OperatorRecoverySchema.parse(req.body)));
  api.get('/session', async req => {
   try {
    z.strictObject({}).parse(req.query);
    return await service!.session(token(req));
   } catch (error) {
    // Only successful local Original reads are exempt. Each image still validates the live session.
    if (originalRead(req)) takeOperatorBudget(req);
    throw error;
   }
  });
  api.post('/step-up',async(req,reply)=>{const result=await service!.stepUp(token(req),req.headers['x-csrf-token'],OperatorLoginSchema.parse(req.body));cookies(reply,result);return result.session;});
  for(const path of ['/logout','/revoke-all'])api.post(path,async(req,reply)=>{z.strictObject({}).parse(req.body??{});const result=await service!.logout(token(req),req.headers['x-csrf-token'],path==='/revoke-all');reply.clearCookie(name,options);reply.clearCookie(refreshName,options);return result;});
  api.get('/audit',req=>{z.strictObject({}).parse(req.query);return service!.auditEvents(token(req));});
  api.get('/privacy-requests',req=>{if(!privacy)throw new DomainError('NOT_FOUND',404,'Route not found');return privacy.list(token(req),req.query);});
  api.post('/privacy-review',req=>{if(!privacy)throw new DomainError('NOT_FOUND',404,'Route not found');z.strictObject({}).parse(req.query);return privacy.review(token(req),req.headers['x-csrf-token'],req.body);});
  api.get('/account',req=>{if(!accounts)throw new DomainError('NOT_FOUND',404,'Route not found');return accounts.account(token(req),req.query);});
  api.get('/account-audit',req=>{if(!accounts)throw new DomainError('NOT_FOUND',404,'Route not found');return accounts.audit(token(req),req.query);});
  api.post('/account-command',req=>{if(!accounts)throw new DomainError('NOT_FOUND',404,'Route not found');z.strictObject({}).parse(req.query);return accounts.command(token(req),req.headers['x-csrf-token'],req.body);});
 },{prefix:'/v1/operator'});
}
