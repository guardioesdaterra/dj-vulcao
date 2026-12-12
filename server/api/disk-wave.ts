import {db, gate, idFor, readBounded} from '../utils/vault';

// Derived data only. A cache miss is normal after algorithm/rate changes.
const VERSION = 1;
const MAX_COLUMNS = 1536;
export default defineEventHandler(async event => {
 const method = getMethod(event);
 gate(event, method !== 'GET');
 if (method !== 'GET' && method !== 'PUT') throw createError({statusCode:405});
 const id = idFor(event), raw = getQuery(event).rate;
 const rate = typeof raw === 'string' ? Number(raw) : NaN;
 if (!Number.isInteger(rate) || rate < 8000 || rate > 192000) throw createError({statusCode:400});
 const database = db();
 if (method === 'GET') {
   const hit = database.prepare('SELECT peaks FROM wave_cache WHERE track_id=? AND version=? AND rate=?').get(id,VERSION,rate);
   if (!hit) {setResponseStatus(event,204);return;}
   setHeader(event,'Content-Type','application/octet-stream');
   return Buffer.from(hit.peaks as Uint8Array);
 }
 const blob = await readBounded(event, MAX_COLUMNS*16);
 if (blob.length % 16 !== 0) throw createError({statusCode:400,statusMessage:'Invalid waveform length'});
 for (let offset=0; offset<blob.length; offset+=4) {
   const n = blob.readFloatLE(offset);
   if (!Number.isFinite(n) || n<0 || n>32) throw createError({statusCode:400,statusMessage:'Invalid waveform sample'});
 }
 const saved = database.prepare(`INSERT INTO wave_cache (track_id,version,rate,peaks)
 SELECT id,?,?,? FROM items WHERE id=? AND kind='track'
 ON CONFLICT(track_id) DO UPDATE SET version=excluded.version,rate=excluded.rate,peaks=excluded.peaks`).run(VERSION,rate,blob,id);
 if (!saved.changes) throw createError({statusCode:404});
 setResponseStatus(event,204);
});
