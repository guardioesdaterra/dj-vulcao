import assert from 'node:assert/strict';
import {run} from './browser.mjs';
const SR=44100, seconds=14;
function wav(sample){const a=Buffer.alloc(44+SR*seconds*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*seconds;i++)a.writeInt16LE(Math.round(32767*sample(i/SR)),44+i*2);return a;}
const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
const tracks=[['audit-t1.wav',t=>.3*sine(220,t)],['audit-t2.wav',t=>.3*sine(330,t)],['audit-t3.wav',t=>.3*sine(440,t)],['audit-t4.wav',t=>.3*sine(550,t)]];

import {writeFile} from 'node:fs/promises';
const duration=Number(process.env.DJ_SET_SECONDS||2700), slots=12, interval=duration/slots;
assert.ok(Number.isFinite(duration)&&duration>=60&&duration<=7200);
await run(async(browser,url)=>{const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});const errors=[];let crashed=false;
p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>{crashed=true});
const click=s=>p.getByRole('button',{name:s,exact:true}).click();const range=(s,k)=>p.getByRole('slider',{name:s,exact:true}).press(k);const status=s=>p.getByRole('status').filter({hasText:s}).waitFor();
const cross=async pos=>{const el=p.getByRole('slider',{name:'Crossfader',exact:true});if(pos==='mid'){const rect=await el.boundingBox();assert.ok(rect);await el.click({position:{x:rect.width/2,y:rect.height/2}});}else await el.press(pos);};
const fx=async (d,kind)=>{await p.getByRole('combobox',{name:`Tipo de efeito ${d}`}).selectOption(kind);await range(`Quantidade de efeito ${d}`,'End');await click(`Ligar efeito ${d}`);};
await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);await click('4 DECKS');
await p.locator('input[type=file]').setInputFiles(tracks.map(([name,f])=>({name,mimeType:'audio/wav',buffer:wav(f)})));
for(const [i,d] of ['A','B','C','D'].entries()){const name=tracks[i][0].slice(0,-4);await click(`Carregar ${name} no deck ${d}`);await status(`Deck ${d}: ${name}`);await click(`Loop deck ${d}`);await click(`Play deck ${d}`);}
await p.waitForFunction(()=>window.__djMetrics().worklet&&window.__djMetrics().state.every(x=>x.playing&&x.loop));
const metrics=()=>p.evaluate(()=>{const {frames,rate,state,process}=window.__djMetrics();return {now:performance.now(),frames,rate,state,probe:process.at(-1)};});
const start=await metrics();await click('Gravar mix');const tick=performance.now(), stages=[];
const actions=[
 ['center routing baseline',async()=>{},[0,1,2,3]],
 ['crossfader left',async()=>cross('Home'),[0,2]],
 ['crossfader right',async()=>cross('End'),[1,3]],
 ['left, C fader muted',async()=>{await cross('Home');await range('Volume deck C','Home');},[0]],
 ['center, all decks back',async()=>{await range('Volume deck C','End');await cross('mid');},[0,1,2,3]],
 ['reverb A, delay B',async()=>{await fx('A','reverb');await fx('B','delay');}],
 ['drive D, EQ kill C',async()=>{await click('Ligar efeito A');await click('Ligar efeito B');await fx('D','drive');await click('Kill high 2');}],
 ['dry; change crossfader sides C/D',async()=>{await click('Ligar efeito D');await click('Kill high 2');await click('Crossfader deck C');await click('Crossfader deck D');await cross('Home');},[0,3]],
 ['reassigned right',async()=>cross('End'),[1,2]],
 ['center, sampler play then stop',async()=>{await cross('mid');await click('SAMPLERS');await click('Carregar sampler 1');await click('Tocar sampler 1');await p.waitForTimeout(430);await click('Tocar sampler 1');},[0,1,2,3]],
 ['hotcue set/recall D',async()=>{await click('Hotcue D 1');await p.waitForTimeout(340);await click('Hotcue D 1');},[0,1,2,3]],
 ['center mix to finish',async()=>{},[0,1,2,3]]];
for(const [i,[label,action,keep]] of actions.entries()){
 await p.waitForTimeout(Math.max(0,i*interval*1000-(performance.now()-tick)));await action();const actionDone=(performance.now()-tick)/1000;await p.waitForTimeout(650);const now=await metrics();
 assert.ok(now.state.every(d=>d.playing&&d.loop),label);assert.ok(now.probe.peak>.01,label);assert.deepEqual(errors,[],label);assert.equal(crashed,false,label);
 stages.push({label,actionDone,checkAt:(performance.now()-tick)/1000,keep,frames:now.frames-start.frames,peak:now.probe.peak});console.log(label,stages.at(-1).checkAt.toFixed(1));
}
await p.waitForTimeout(Math.max(0,duration*1000-(performance.now()-tick)));const end=await metrics();const dl=p.waitForEvent('download');await click('Gravar mix');await (await dl).saveAs('artifacts/dj-set.webm');
const elapsed=(end.now-start.now)/1000;const frameFraction=(end.frames-start.frames)/elapsed/start.rate;
assert.ok(end.state.every(d=>d.playing&&d.loop));assert.deepEqual(errors,[]);assert.equal(crashed,false);assert.ok(frameFraction>.985&&frameFraction<1.015);
await writeFile('artifacts/dj-set.json',JSON.stringify({requestedSeconds:duration,elapsed,frames:end.frames-start.frames,nominalRate:start.rate,frameFraction,stages,errors,softwareOnly:true},null,2));
});
