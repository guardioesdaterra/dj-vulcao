import {randomUUID} from 'node:crypto';
import {gate,db,idFor,readBounded,CAPACITY,LIMIT} from '../utils/vault';
import {probeMetadata,parseFilename} from '../../modules/library/src/metadata';
import {coverTagLength} from '../../modules/library/src/id3-header.mjs';
const acceptedMix={webm:'audio/webm',ogg:'audio/ogg',m4a:'audio/mp4'} as const;
export default defineEventHandler(async event=>{
 const method=getMethod(event);gate(event,method!=='GET');const q=getQuery(event);
 if(method==='GET'){
   if(q.id!==undefined&&q.cover==='1'){
     const database=db(),id=idFor(event);
     const row=database.prepare("SELECT n,format,substr(audio,1,10) AS header FROM items WHERE id=? AND kind='track'").get(id);
     if(!row)throw createError({statusCode:404,statusMessage:'Item not found'});
     const n=row.format==='mp3'?coverTagLength(row.header):0;
     if(!n||n>Number(row.n)){setResponseStatus(event,204);return;}
     const tag=database.prepare('SELECT substr(audio,1,?) AS tag FROM items WHERE id=?').get(n,id)?.tag;
     setHeader(event,'Content-Type','application/octet-stream');return Buffer.from(tag as Uint8Array);
   }
   if(q.id!==undefined){const row=db().prepare('SELECT mime,audio FROM items WHERE id=?').get(idFor(event));if(!row)throw createError({statusCode:404,statusMessage:'Item not found'});setHeader(event,'Content-Type',String(row.mime));return Buffer.from(row.audio as Uint8Array);}
   return {enabled:true,maxFileSize:LIMIT,records:db().prepare('SELECT id,kind,name,title,artist,format,n AS byteSize,created FROM items ORDER BY created DESC,id').all()};
 }
 if(method==='DELETE'){const found=db().prepare('DELETE FROM items WHERE id=?').run(idFor(event));if(!found.changes)throw createError({statusCode:404,statusMessage:'Item not found'});return {removed:true};}
 if(method!=='POST')throw createError({statusCode:405,statusMessage:'Method not allowed'});
 const kind=q.kind==='track'||q.kind==='mix'?q.kind:null,name=typeof q.name==='string'?q.name.normalize('NFC').replace(/[\x00-\x1f\x7f]/g,'').trim():'';
 if(!kind||!name||name.length>160||/[\\/]/.test(name))throw createError({statusCode:400,statusMessage:'Invalid media name or type'});
 const binary=await readBounded(event);let mime:string,format:string,title= name.replace(/\.[^.]+$/,''),artist='';
 if(kind==='track'){
   const buf=binary.buffer.slice(binary.byteOffset,binary.byteOffset+binary.byteLength);const tag=probeMetadata(buf,name);const fn=parseFilename(name);format=tag.format;
   if(format==='unknown')throw createError({statusCode:415,statusMessage:'Only recognizable WAV and MP3 are accepted'});
   mime=format==='wav'?'audio/wav':'audio/mpeg';title=(tag.title??fn.title??title).slice(0,256);artist=(tag.artist??fn.artist??'').slice(0,256);
 }else{
   format=name.split('.').at(-1)?.toLowerCase()??'';
   const valid=format==='webm'?binary.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])):format==='ogg'?binary.subarray(0,4).toString()==='OggS':format==='m4a'?binary.subarray(4,8).toString()==='ftyp':false;
   if(!valid)throw createError({statusCode:415,statusMessage:'Unsupported mix format'});
   mime=acceptedMix[format as keyof typeof acceptedMix];
 }
 const database=db();
 const requested=q.recordingId;
 if(requested!==undefined&&(kind!=='mix'||typeof requested!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requested)))throw createError({statusCode:400,statusMessage:'Invalid recording id'});
 if(typeof requested==='string'){
   const prior=database.prepare('SELECT id,kind,name,title,artist,format,n AS byteSize,created,audio FROM items WHERE id=?').get(requested);
   if(prior){
     const {audio,...metadata}=prior;
     if(prior.kind!=='mix'||prior.name!==name||!Buffer.from(audio as Uint8Array).equals(binary))throw createError({statusCode:409,statusMessage:'Recording id already used'});
     return metadata;
   }
 }
 const filled=Number(database.prepare('SELECT COALESCE(SUM(n),0) n FROM items').get()?.n);
 if(filled+binary.byteLength>CAPACITY)throw createError({statusCode:507,statusMessage:'Local library capacity reached'});
 const id=typeof requested==='string'?requested:randomUUID(),created=Date.now();database.prepare('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,kind,name,title,artist,format,mime,binary.byteLength,created,binary);setResponseStatus(event,201);return {id,kind,name,title,artist,format,byteSize:binary.byteLength,created};
});
