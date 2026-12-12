import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run} from './browser.mjs';
import {COVER_TAG_CAP,coverTagLength} from '../modules/library/src/id3-header.mjs';
import {extractCover} from '../app/lib/cover.js';
import {coverQueue,COVER_CONCURRENCY,COVER_CACHE_SIZE} from '../app/lib/cover-queue.js';
const tagged=await readFile('tests/fixtures/art-v3.mp3');
const tagLength=coverTagLength(tagged);assert.ok(tagLength>10&&tagLength<tagged.length);
assert.equal(coverTagLength(new Uint8Array([73,68,51,3,0,0,1,0,0,0])),0,'oversized tag is rejected');
const wanted=(a,b)=>Array.from({length:b-a},(_,i)=>({id:a+i}));
const active=new Set(),store=new Set();let high=0,reads=0,evictions=0,settle;const gate=new Promise(ok=>settle=ok);
const jobs=coverQueue({read:async(t,signal)=>{reads++;active.add(t.id);high=Math.max(high,active.size);try{if(t.id>=50)await gate;else await new Promise(ok=>setTimeout(ok,3));return signal.aborted?null:new Blob(['x'])}finally{active.delete(t.id)}},store:id=>{store.add(id);assert.ok(store.size<=COVER_CACHE_SIZE)},drop:id=>{store.delete(id);evictions++}});
const until=async f=>{for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,5))}assert.fail('queue did not drain')};
jobs.update(wanted(0,10));await until(()=>reads===10&&store.size===10);
jobs.update(wanted(10,40));await until(()=>reads===10+COVER_CACHE_SIZE&&wanted(10,34).every(t=>store.has(t.id)));assert.equal(high,COVER_CONCURRENCY);assert.equal(evictions,10);
jobs.update(wanted(50,75));await until(()=>active.size===2);jobs.update([]);const stopped=reads;settle();await until(()=>active.size===0);assert.equal(reads,stopped);assert.ok(!store.has(50)&&!store.has(51));jobs.close();assert.equal(store.size,0);
await run(async(browser,url)=>{
 const p=await browser.newPage({viewport:{width:1440,height:900}});p.setDefaultTimeout(8000);
 await p.goto(url);
 await p.evaluate(async input=>{
  const bytes=new Uint8Array(input);
  const open=indexedDB.open('dj-vulcao-library');
  const db=await new Promise((res,rej)=>{open.onsuccess=()=>res(open.result);open.onerror=()=>rej(open.error)});
  const tx=db.transaction(['tracks','audio'],'readwrite');
  for(let i=1;i<=46;i++){
   const id=`fixture-${i}`,legacy=i===46,title=legacy?'Legacy Audio':`Persisted ${String(i).padStart(2,'0')}`;
   tx.objectStore('tracks').put({id,title,format:'mp3',addedAt:100-i,byteSize:bytes.length,analysisStatus:'pending',coverBlob:!legacy});
   tx.objectStore('audio').put(legacy?bytes.buffer:new Blob([bytes]),id);
  }
  await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=rej});db.close();
 },[...tagged]);
 await p.addInitScript(()=>{
  const log=window.coverIO={gets:[],reads:[],created:0,revoked:0};
  const get=IDBObjectStore.prototype.get;IDBObjectStore.prototype.get=function(key){const result=get.call(this,key);if(this.name==='audio')result.addEventListener('success',()=>log.gets.push([key,result.result instanceof Blob?'blob':'buffer']));return result};
  const read=Blob.prototype.arrayBuffer;Blob.prototype.arrayBuffer=function(){log.reads.push(this.size);return read.call(this)};
  const create=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type.startsWith('image/'))log.created++;return create.call(this,blob)};
  const revoke=URL.revokeObjectURL;URL.revokeObjectURL=function(url){log.revoked++;return revoke.call(this,url)};
 });
 await p.reload();
 const toggle=p.getByRole('button',{name:'Mostrar capas nas linhas'});
 const row=n=>p.locator('.track-row').filter({hasText:n});
 const painted=async n=>p.waitForFunction(name=>[...document.querySelectorAll('.track-row')].some(e=>e.textContent.includes(name)&&/blob:/.test(getComputedStyle(e.querySelector('.track-cover')).backgroundImage)),n);
 await painted('Persisted 01');await p.waitForTimeout(150);
 const stats=()=>p.evaluate(()=>window.coverIO);
 const before=await stats();assert.ok(before.gets.length>0&&before.gets.length<24);assert.ok(before.gets.every(([,kind])=>kind==='blob'));assert.ok(before.reads.every(n=>n===10||n===tagLength));assert.ok(!before.gets.some(([id])=>id==='fixture-41'));
 await row('Persisted 41').scrollIntoViewIfNeeded();await painted('Persisted 41');assert.equal(await row('Persisted 41').getAttribute('aria-selected'),'false');
 await painted('Persisted 45');
 await p.screenshot({path:'artifacts/cover-art-scroll.png'});
 await toggle.click();await p.waitForTimeout(150);const disabled=await stats();
 for(const label of ['Persisted 30','Persisted 38','Persisted 45','Legacy Audio']){await row(label).scrollIntoViewIfNeeded();await row(label).click({position:{x:380,y:9}})}
 await p.waitForTimeout(150);assert.deepEqual(await stats(),disabled,'no art calls with covers off, even with scroll and selection');
 await toggle.click();await p.waitForTimeout(150);assert.match(await row('Legacy Audio').locator('.track-cover').getAttribute('title'),/importe o MP3 de novo/);assert.doesNotMatch(await row('Legacy Audio').locator('.track-cover').evaluate(el=>getComputedStyle(el).backgroundImage),/blob:/);assert.ok((await stats()).gets.every(([,kind])=>kind==='blob'),'legacy audio not read to find art');
 await row('Legacy Audio').focus();await p.keyboard.press('Enter');await p.waitForFunction(()=>document.querySelector('[aria-label="Deck A"] .track-title').textContent.includes('Legacy Audio'));assert.ok((await stats()).gets.some(([id,kind])=>id==='fixture-46'&&kind==='buffer'),'old format still plays when asked');
 console.log(`PASS: ${before.gets.length} initial Blob gets, reads only 10 or ${tagLength} bytes, row 41 paints without selecting, zero off-state reads, legacy fallback and playback, queue ${COVER_CONCURRENCY}/${COVER_CACHE_SIZE}`);
});

const data=await mkdtemp(join(tmpdir(),'dj-cover-disk-'));
const big=Buffer.concat([tagged,Buffer.alloc(4*1024*1024)]);
try{
 process.env.DJ_DISK_LIBRARY='1';process.env.DJ_DATA_DIR=data;
 await run(async(browser,url)=>{
  const api=url+'/api/disk-library';
  const post=async(body,name)=>{const r=await fetch(`${api}?kind=track&name=${name}`,{method:'POST',headers:{'Content-Type':'application/octet-stream',Origin:url},body});assert.equal(r.status,201);return (await r.json()).id};
  const bigId=await post(big,'tagged.mp3');const noArt=await readFile('tests/fixtures/art-none.mp3');const noArtTag=coverTagLength(noArt);
  const emptyId=await post(noArt.subarray(noArtTag),'none.mp3');const metadataId=await post(noArt,'metadata-only.mp3');
  const mp3=await fetch(`${api}?id=${bigId}&cover=1`);assert.equal(mp3.status,200);assert.equal(Number(mp3.headers.get('content-length')),tagLength);assert.deepEqual(Buffer.from(await mp3.arrayBuffer()),tagged.subarray(0,tagLength));
  assert.equal((await fetch(`${api}?id=${emptyId}&cover=1`)).status,204);
  assert.equal(extractCover(await (await fetch(`${api}?id=${metadataId}&cover=1`)).arrayBuffer()),null);
  assert.equal((await fetch(`${api}?id=${bigId}&cover=1`,{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  const p=await browser.newPage({viewport:{width:1440,height:900}});p.setDefaultTimeout(8000);
  const requests=[];p.on('request',r=>{if(r.url().startsWith(api))requests.push(new URL(r.url()));});
  await p.goto(url);await p.waitForFunction(()=>[...document.querySelectorAll('.track-row')].some(e=>e.textContent.includes('Com Capa V3')&&/blob:/.test(getComputedStyle(e.querySelector('.track-cover')).backgroundImage)));
  assert.ok(requests.some(u=>u.searchParams.get('id')===bigId&&u.searchParams.get('cover')==='1'));
  assert.ok(requests.every(u=>!u.searchParams.has('id')||u.searchParams.get('cover')==='1'),'no full audio request for disk thumbnails');
  console.log(`PASS: loopback SQLite cover response ${tagLength} bytes for a ${big.length}-byte MP3; real chip loads on desktop without a full audio request, untagged 204, cross-site blocked`);
 });
}finally{await rm(data,{recursive:true,force:true});}
