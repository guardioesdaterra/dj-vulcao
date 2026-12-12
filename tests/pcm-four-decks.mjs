import assert from 'node:assert/strict';
import {run} from './browser.mjs';
import {writeFile} from 'node:fs/promises';
const SR=44100, seconds=14;
function wav(sample){const a=Buffer.alloc(44+SR*seconds*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*seconds;i++)a.writeInt16LE(Math.round(32767*sample(i/SR)),44+i*2);return a;}
const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
const tracks=[['audit-t1.wav',t=>.3*sine(220,t)],['audit-t2.wav',t=>.3*sine(330,t)],['audit-t3.wav',t=>.3*sine(440,t)],['audit-t4.wav',t=>.3*sine(550,t)]];
await run(async(browser,url)=>{const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
const click=s=>p.getByRole('button',{name:s,exact:true}).click();const range=(s,k)=>p.getByRole('slider',{name:s,exact:true}).press(k);
// Test-only pilot tone mixed into the REC stream, not the speakers or deck graph.
// A pilot marks the actual input event (before the app handles it), not the
// Playwright call time. Use a distinct tone per stage to detect missed events.
await p.addInitScript(()=>{
 const original=AudioContext.prototype.createMediaStreamDestination;
 AudioContext.prototype.createMediaStreamDestination=function(...args){
  const destination=original.apply(this,args), ctx=this;
  window.__pcmMark=(tag)=>{
   const now=ctx.currentTime, oscillator=ctx.createOscillator(), envelope=ctx.createGain();
   oscillator.frequency.value=tag;oscillator.connect(envelope).connect(destination);
   envelope.gain.setValueAtTime(0,now);envelope.gain.linearRampToValueAtTime(.10,now+.003);
   envelope.gain.setValueAtTime(.10,now+.045);envelope.gain.linearRampToValueAtTime(0,now+.050);
   oscillator.start(now);oscillator.stop(now+.051);oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
   return now;
  };
  return destination;
 };
});
p.setDefaultTimeout(8000);await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);
await p.locator('input[type=file]').setInputFiles(tracks.map(([name,f])=>({name,mimeType:'audio/wav',buffer:wav(f)})));
await click('4 DECKS');await p.waitForFunction(()=>window.__djMetrics().state.length===4);
for(const [name,deck] of [['audit-t1','A'],['audit-t2','B'],['audit-t3','C'],['audit-t4','D']]){await click(`Carregar ${name} no deck ${deck}`);await p.getByRole('status').filter({hasText:`Deck ${deck}: ${name}`}).waitFor();}
for(const deck of ['A','B','C','D'])await click(`Play deck ${deck}`);
await p.waitForFunction(()=>window.__djMetrics().state.every(x=>x.playing&&x.pos>.25));
await click('Gravar mix');await p.waitForTimeout(400);
const bookmarks=[];
bookmarks.push({stage:'all',tag:1600,audioClock:await p.evaluate(()=>window.__pcmMark(1600))});
async function transition(stage,label,key,tag){
 await p.evaluate(({label,tag})=>{
  window.__pcmLast=null;
  function listen(e){if(e.target.getAttribute?.('aria-label')!==label)return;
   document.removeEventListener('input',listen,true);
   window.__pcmLast=window.__pcmMark(tag);
  }
  document.addEventListener('input',listen,true);
 },{label,tag});
 const start=performance.now();await range(label,key);const elapsedMs=performance.now()-start;
 const audioClock=await p.evaluate(()=>window.__pcmLast);
 assert.equal(typeof audioClock,'number',`${stage}: no input event`);
 assert.ok(elapsedMs<1800,`${stage}: UI command did not complete within 1.8 s (${elapsedMs} ms)`);
 bookmarks.push({stage,tag,audioClock,elapsedMs});
 await p.waitForTimeout(1050);
}
await p.waitForTimeout(1050);
await transition('left','Crossfader','Home',1900);
await transition('right','Crossfader','End',2200);
await transition('left_again','Crossfader','Home',2500);
await transition('fader','Volume deck C','Home',2800);
const dl=p.waitForEvent('download');await click('Gravar mix');await (await dl).saveAs('artifacts/four-decks.webm');
assert.deepEqual(errors,[]);await writeFile('artifacts/pcm-four-decks-markers.json',JSON.stringify(bookmarks,null,2)+'\n');
console.log('Four-deck mix and UI-transition pilots recorded. Verify with tests/pcm-four-decks.py');});
