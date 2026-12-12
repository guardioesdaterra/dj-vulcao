import {gate,getConfig,setConfig} from '../utils/vault';
import {normalizeSession} from '../utils/session';
export default defineEventHandler(async event=>{
 const method=getMethod(event);gate(event,method!=='GET');
 if(method==='GET'){
   const raw=getConfig('session');
   if(typeof raw!=='string')return {session:null};
   let session;
   try{session=normalizeSession(JSON.parse(raw));}catch{}
   if(!session)throw createError({statusCode:422,statusMessage:'Unreadable snapshot; the original was retained'});
   return {session};
 }
 if(method!=='PUT')throw createError({statusCode:405,statusMessage:'Method not allowed'});
 const n=Number(getHeader(event,'content-length'));
 if(getHeader(event,'content-type')!=='application/json'||!Number.isInteger(n)||n<1||n>16384)throw createError({statusCode:413,statusMessage:'Invalid session size'});
 const clean=normalizeSession(await readBody(event));
 if(!clean)throw createError({statusCode:400,statusMessage:'Invalid session'});
 setConfig('session',JSON.stringify(clean));return {session:clean};
});
