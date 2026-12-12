import {gate,getConfig,setConfig} from '../utils/vault';
const id=/^[A-Za-z0-9-]{1,80}$/;
export default defineEventHandler(async event=>{
 const method=getMethod(event);gate(event,method!=='GET');
 if(method==='GET'){const raw=getConfig('playlists');return {playlists:typeof raw==='string'?JSON.parse(raw):[]}}
 if(method!=='PUT')throw createError({statusCode:405,statusMessage:'Method not allowed'});
 const n=Number(getHeader(event,'content-length'));
 if(getHeader(event,'content-type')!=='application/json'||!Number.isInteger(n)||n<1||n>65536)throw createError({statusCode:413,statusMessage:'Invalid playlist size'});
 const v=await readBody(event);const lists=v?.playlists;if(!Array.isArray(lists)||lists.length>32)throw createError({statusCode:400,statusMessage:'Invalid playlist group'});
 const ok=lists.every(p=>p&&typeof p.id==='string'&&id.test(p.id)&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=60&&Array.isArray(p.items)&&p.items.length<=500&&p.items.every((x:unknown)=>typeof x==='string'&&id.test(x)));if(!ok||new Set(lists.map(p=>p.id)).size!==lists.length)throw createError({statusCode:400,statusMessage:'Invalid playlist'});
 const clean=lists.map(({id,name,items})=>({id,name:name.trim(),items:[...new Set(items)]}));setConfig('playlists',JSON.stringify(clean));return {playlists:clean};
});
