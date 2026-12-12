import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {run} from './browser.mjs';
const SR=44100, seconds=12;
function wav(sample){const a=Buffer.alloc(44+SR*seconds*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*seconds;i++)a.writeInt16LE(Math.round(32767*sample(i/SR)),44+i*2);return a;}
const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
const tracks=[['single-pulse.wav', t=>t<.05 ? .6*sine(900,t):0],['drive-tone.wav',t=>.53*sine(440,t)]];
await run(async(browser,url)=>{const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
const click=s=>p.getByRole('button',{name:s,exact:true}).click(); const range=(s,k)=>p.getByRole('slider',{name:s,exact:true}).press(k);const status=s=>p.getByRole('status').filter({hasText:s}).waitFor();
await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);await p.locator('input[type=file]').setInputFiles(tracks.map(([name,f])=>({name,mimeType:'audio/wav',buffer:wav(f)})));
for(const [kind,name,title] of [['reverb','single-pulse','pulse'],['drive','drive-tone','tone']]) {
 await click(`Carregar ${name} no deck A`);await status(`Deck A: ${name}`); await range('Crossfader','Home');await p.getByRole('combobox',{name:'Tipo de efeito A'}).selectOption(kind);await range('Quantidade de efeito A','End');
 for(const mode of ['dry','wet']){
  if(mode==='wet')await click('Ligar efeito A');
  await click('Gravar mix');await p.waitForTimeout(350);await click('Play deck A');await p.waitForTimeout(1250);const dl=p.waitForEvent('download');await click('Gravar mix');await (await dl).saveAs(`artifacts/${title}-${mode}.webm`);await click(`Carregar ${name} no deck A`);await status(`Deck A: ${name}`);
 }
 await click('Ligar efeito A');
}
assert.deepEqual(errors,[]);
});
