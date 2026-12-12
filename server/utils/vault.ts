import { mkdirSync,chmodSync } from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {H3Event} from 'h3';
let database:DatabaseSync|undefined;
export const LIMIT=64*1024*1024;
export const CAPACITY=1024*1024*1024;
export function gate(event:H3Event,write=false){
 const host=getHeader(event,'host')??'', peer=event.node.req.socket.remoteAddress??'';
 for(const proxy of ['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-real-ip'])if(getHeader(event,proxy))throw createError({statusCode:404,statusMessage:'Disk library disabled'});
 const site=getHeader(event,'sec-fetch-site');if(site&&site!=='same-origin'&&site!=='none')throw createError({statusCode:403,statusMessage:'Same-origin request required'});
 if(process.env.DJ_DISK_LIBRARY!=='1'||!/^((localhost|127\.0\.0\.1)(:[0-9]{1,5})?|\[::1\](:[0-9]{1,5})?)$/.test(host)||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer))throw createError({statusCode:404,statusMessage:'Disk library disabled'});
 if(write&&getHeader(event,'origin')!==`http://${host}`&&getHeader(event,'origin')!==`https://${host}`)throw createError({statusCode:403,statusMessage:'Same-origin request required'});
 setHeader(event,'Cache-Control','no-store');setHeader(event,'X-Content-Type-Options','nosniff');
}
export function db(){
 if(!database){const dir=resolve(process.env.DJ_DATA_DIR||'.dj-data');mkdirSync(dir,{recursive:true,mode:0o700});const path=resolve(dir,'library.sqlite');database=new DatabaseSync(path);chmodSync(path,0o600);database.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('track','mix')), name TEXT NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL, format TEXT NOT NULL, mime TEXT NOT NULL, n INTEGER NOT NULL, created INTEGER NOT NULL, audio BLOB NOT NULL); CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wave_cache(track_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, version INTEGER NOT NULL, rate INTEGER NOT NULL, peaks BLOB NOT NULL);`)}
 return database;
}
export function idFor(event:H3Event){const id=getQuery(event).id;if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))throw createError({statusCode:400,statusMessage:'Invalid id'});return id}
export async function readBounded(event:H3Event,limit=LIMIT){
 const header=getHeader(event,'content-length')??'';const declared=Number(header);
 if(getHeader(event,'content-type')!=='application/octet-stream')throw createError({statusCode:415,statusMessage:'Expected binary audio'});
 if(!/^\d+$/.test(header)||declared<1||declared>limit)throw createError({statusCode:413,statusMessage:'Body exceeds limit'});
 const chunks:Buffer[]=[];let size=0;for await(const chunk of event.node.req){size+=chunk.length;if(size>declared||size>limit)throw createError({statusCode:413,statusMessage:'Body exceeds limit'});chunks.push(Buffer.from(chunk));}
 if(size!==declared)throw createError({statusCode:400,statusMessage:'Truncated body'});return Buffer.concat(chunks,size);
}
export function setConfig(key:string,value:string){db().prepare('INSERT INTO config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,value)}
export function getConfig(key:string){return db().prepare('SELECT value FROM config WHERE key=?').get(key)?.value}
