import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {run} from './browser.mjs';
const SR=44100, seconds=12;
function wav(sample){const a=Buffer.alloc(44+SR*seconds*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*seconds;i++)a.writeInt16LE(Math.round(32767*sample(i/SR)),44+i*2);return a;}
const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
const tracks=[['audit-a.wav',t=>.24*sine(220,t)+.24*sine(5000,t)],['audit-b.wav',t=>.3*sine(660,t)],['audit-pulse.wav', t=>(t%1.2)<0.045?.4*sine(900,t):0]];
await run(async(browser,url)=>{const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
const click=s=>p.getByRole('button',{name:s,exact:true}).click(); const range=(s,k)=>p.getByRole('slider',{name:s,exact:true}).press(k);
const wait=(f)=>p.waitForFunction(f); p.setDefaultTimeout(8000);await p.goto(url);await wait(()=>!!window.__djMetrics);
await p.locator('input[type=file]').setInputFiles(tracks.map(([name,f])=>({name,mimeType:'audio/wav',buffer:wav(f)})));
for(const [name,deck] of [['audit-a','A'],['audit-b','B']]){await click(`Carregar ${name} no deck ${deck}`);await p.getByRole('status').filter({hasText:`Deck ${deck}: ${name}`}).waitFor();await click(`Play deck ${deck}`);}
await range('Crossfader','Home'); await click('Gravar mix');await p.waitForTimeout(1300);await range('Crossfader','End');await p.waitForTimeout(1300);await range('Crossfader','Home');
await p.getByRole('combobox',{name:'Tipo de efeito A'}).selectOption('filter');await range('Quantidade de efeito A','Home');await click('Ligar efeito A');await p.waitForTimeout(1450);
let dl=p.waitForEvent('download');await click('Gravar mix');await (await dl).saveAs('artifacts/routing.webm');
await click('Ligar efeito A');await click('Carregar audit-pulse no deck A');await p.getByRole('status').filter({hasText:'Deck A: audit-pulse'}).waitFor();await p.getByRole('combobox',{name:'Tipo de efeito A'}).selectOption('delay');await range('Quantidade de efeito A','End');await click('Ligar efeito A');await click('Gravar mix');await click('Play deck A');await p.waitForTimeout(3500);dl=p.waitForEvent('download');await click('Gravar mix');await (await dl).saveAs('artifacts/echo.webm');assert.deepEqual(errors,[]);console.log('Routing and echo recordings downloaded using the production UI');});
