import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright-core';

const data=await mkdtemp(join(tmpdir(),'dj-continuity-'));
const host='127.0.0.1',port=3043,url=`http://${host}:${port}`;
const api=(path,options)=>fetch(`${url}/api/${path}`,options);
const write=(path,body,type='application/json',method='PUT')=>api(path,{method,headers:{Origin:url,'Content-Type':type},body:type==='application/json'?JSON.stringify(body):body});
let server,browser;
async function start(){
 server=spawn(process.execPath,['.output/server/index.mjs'],{stdio:'inherit',env:{...process.env,HOST:host,PORT:String(port),DJ_DATA_DIR:data,DJ_DISK_LIBRARY:'1'}});
 for(let i=0;i<100;i++){if(await fetch(url).then(r=>r.ok).catch(()=>false))return;await new Promise(r=>setTimeout(r,100));}
 throw Error('server unavailable');
}
async function stop(signal='SIGTERM'){if(server?.exitCode===null){const exited=once(server,'exit');server.kill(signal);await exited;}}
const ok=async promise=>{const r=await promise;assert.ok(r.ok,`${r.status}: ${await r.clone().text()}`);return r};
const read=async path=>(await ok(api(path))).json();
const sample={id:null,pos:0,bpm:120,rate:0,cue:0,hot:Array(8).fill(null),beats:4,fx:'delay',fxEnabled:false,high:0,mid:0,low:0,fader:.83,echo:0,wash:0,dirt:0,filter:0,trim:1};
const legacy={version:1,cross:12,master:.8,balance:0,deck:[sample,sample]};
const hit=(p,name)=>p.getByRole('button',{name,exact:true});
const row=(p,text)=>p.locator('.track-row').filter({hasText:text});
try {
 await start();
 const demo=await readFile('public/demo-2.wav');
 const t=await (await ok(write('disk-library?kind=track&name=continuity.wav',demo,'application/octet-stream','POST'))).json();
 const q=`disk-wave?id=${t.id}&rate=48000`;
 assert.equal((await api(q)).status,204);
 const sqlite=new DatabaseSync(join(data,'library.sqlite'));
 sqlite.prepare("INSERT INTO config VALUES('session', ?)").run(JSON.stringify(legacy));
 const migrated=(await read('disk-session')).session;
 assert.equal(migrated.version,2);assert.equal(migrated.cross,12);assert.equal(migrated.padCount,4);
 assert.deepEqual(migrated.pads,Array.from({length:4},()=>({id:null,vol:.52})));
 assert.equal(JSON.parse(sqlite.prepare("SELECT value FROM config WHERE key='session'").get().value).version,1);
 const eight={...migrated,pads:[...migrated.pads,...migrated.pads],padCount:4,cueVol:.18,history:[t.id,t.id]};
 eight.pads[7]={id:t.id,vol:.82};
 assert.equal((await write('disk-session',{...eight,padCount:16})).status,400);
 const stored=(await (await ok(write('disk-session',eight))).json()).session;
 assert.equal(stored.pads.length,8);assert.equal(stored.padCount,4);assert.deepEqual(stored.history,[t.id]);
 const bad=Buffer.alloc(16);bad.writeFloatLE(NaN);assert.equal((await write(q,bad,'application/octet-stream')).status,400);
 assert.equal((await write(q,Buffer.alloc(17),'application/octet-stream')).status,400);
 sqlite.close();
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(8500);
 await page.goto(url);await row(page,'continuity').click();
 const cacheSaved=page.waitForResponse(r=>r.url().includes('/api/disk-wave?')&&r.request().method()==='PUT'&&r.status()===204);
 await hit(page,'Carregar continuity no deck A').click();const put=await cacheSaved;
 const requestUrl=new URL(put.url());
 const peaks=Buffer.from(await(await ok(api(`disk-wave?${requestUrl.searchParams}`))).arrayBuffer());
 assert.ok(peaks.length>=16);assert.equal((await api(`disk-wave?id=${t.id}&rate=8000`)).status,204);
 await hit(page,'SAMPLERS').click();await hit(page,'Carregar sampler 1').click();await page.locator('.pad-name b').first().getByText('continuity').waitFor();
 const count=page.getByRole('combobox',{name:'Quantidade de samplers'});
 const hasEight=await count.count()>0;
 if(hasEight){await count.selectOption('8');await hit(page,'Carregar sampler 8').click();await page.locator('.pad-name b').last().getByText('continuity').waitFor();}
 await hit(page,'Disco').click();await hit(page,'Salvar sessão atual').click();await page.getByRole('status').filter({hasText:'Sessão dos decks salva'}).waitFor();
 const fresh=(await read('disk-session')).session;assert.deepEqual(fresh.pads[0],{id:t.id,vol:.52});assert.deepEqual(fresh.history,[t.id]);
 if(hasEight){assert.deepEqual(fresh.pads[7],{id:t.id,vol:.52});assert.equal(fresh.padCount,8);}
 await page.getByRole('checkbox',{name:'Salvar importações e mix no disco'}).check();
 await hit(page,'Play deck A').click();await hit(page,'Gravar mix').click();await page.waitForTimeout(1700);
 await page.route('**/api/disk-library?*',async route=>{
  if(route.request().method()==='POST'&&route.request().url().includes('kind=mix')){
   const response=await route.fetch();assert.equal(response.status(),201);await route.abort();
  }else await route.continue();
 });
 await hit(page,'Gravar mix').click();await hit(page,'Salvar mix pendente').waitFor();
 await page.getByRole('status').filter({hasText:'Mix pendente neste navegador'}).waitFor();
 const [original]=(await read('disk-library')).records.filter(x=>x.kind==='mix');assert.ok(original.byteSize>10000);
 const pcmBytes=Buffer.from(await(await ok(api('disk-library?id='+original.id))).arrayBuffer());
 await stop('SIGKILL');await start();
 let regenerated=0;page.on('request',r=>{if(r.url().includes('/api/disk-wave?')&&r.method()==='PUT')regenerated++});
 const reused=page.waitForResponse(r=>r.url().includes('/api/disk-wave?')&&r.request().method()==='GET'&&r.status()===200);
 await page.reload();
 await hit(page,'Disco').click();await hit(page,'Restaurar sessão pausada').click();
 await page.getByRole('status').filter({hasText:'Sessão restaurada com os decks pausados'}).waitFor();
 await page.locator('.pad-name b').first().getByText('continuity').waitFor();
 assert.equal(await hit(page,'Tocar sampler 1').getAttribute('aria-pressed'),'false');
 if(hasEight){await page.locator('.pad-name b').last().getByText('continuity').waitFor();assert.equal(await hit(page,'Tocar sampler 8').getAttribute('aria-pressed'),'false');}
 if(process.env.DJ_EVIDENCE_DIR)await page.screenshot({path:join(process.env.DJ_EVIDENCE_DIR,'dj-disk-pending.png')});
 assert.equal(await page.evaluate(()=>window.__djMetrics().state[0].playing),false);
 await page.locator('.tree').getByRole('button',{name:/Histórico/}).click();await row(page,'continuity').waitFor();
 await reused;assert.equal(regenerated,0);
 assert.deepEqual(Buffer.from(await(await ok(api(`disk-wave?${requestUrl.searchParams}`))).arrayBuffer()),peaks);
 const [download]=await Promise.all([page.waitForEvent('download'),hit(page,'Baixar mix pendente').click()]);
 assert.deepEqual(await readFile(await download.path()),pcmBytes);
 await page.unroute('**/api/disk-library?*');await hit(page,'Salvar mix pendente').click();
 await page.getByRole('status').filter({hasText:'Mix gravado no disco'}).waitFor();
 assert.deepEqual((await read('disk-library')).records.filter(x=>x.kind==='mix').map(x=>x.id),[original.id]);
 await page.reload();await hit(page,'Disco').click();await page.getByRole('link',{name:original.title}).waitFor();assert.equal(await hit(page,'Salvar mix pendente').count(),0);
 await ok(write('disk-library?id='+t.id,'','application/octet-stream','DELETE'));
 assert.equal((await api(`disk-wave?${requestUrl.searchParams}`)).status,204);
 console.log('PASS: v1 read-only migration, v2 8 slots with 4 shown, malformed cache refused, browser waveform cache + snapshot restart, pending byte-exact download, acknowledgement-loss retry without duplicate, cache removal.');
} finally {await browser?.close();await stop();await rm(data,{recursive:true,force:true});}
