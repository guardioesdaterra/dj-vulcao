import assert from 'node:assert/strict';
import {run} from './browser.mjs';
const SR=22050,sec=3;
const wav=f=>{const a=Buffer.alloc(44+SR*sec*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*sec;i++)a.writeInt16LE(Math.round(9000*Math.sin(2*Math.PI*f*i/SR)),44+i*2);return a};
await run(async(browser,url)=>{
 for(const [w,h] of [[1024,640],[1280,720],[1440,900]]){
  const p=await browser.newPage({viewport:{width:w,height:h}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(9000);
  await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);
  await p.locator('input[type=file]').setInputFiles(['Alfa','Bravo','Charlie','Delta'].map((n,i)=>({name:`${n} faixa de teste.wav`,mimeType:'audio/wav',buffer:wav(200+i*90)})));
  await p.locator('.track-row').first().waitFor();
  const toggle=p.getByRole('button',{name:'Mostrar capas nas linhas'});
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  const probe=()=>p.evaluate(()=>{const bad=[];const lib=document.querySelector('.library');const lr=lib.getBoundingClientRect();document.querySelectorAll('.track-row').forEach((r,i)=>{if(i>3)return;for(const el of r.querySelectorAll('button')){const q=el.getBoundingClientRect();if(q.width<3)continue;const x=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);if(!(x===el||el.contains(x)))bad.push('covered:'+(el.getAttribute('aria-label')||el.textContent));if(q.right>lr.right+1)bad.push('clip:'+el.textContent)}});const row=document.querySelector('.track-row');return {bad,h:Math.round(row.getBoundingClientRect().height),cover:getComputedStyle(row.querySelector('.track-cover')).display}});
  let r=await probe();assert.deepEqual(r.bad,[]);assert.equal(r.h,36);assert.equal(r.cover,'grid');
  await p.screenshot({path:`artifacts/cover-rows-on-${w}.png`});
  // real pointer: row select, preview button, load buttons, keyboard
  const rows=p.locator('.track-row');
  await rows.nth(1).click({position:{x:300,y:10}});
  assert.ok((await rows.nth(1).getAttribute('class')).includes('chosen'));
  await rows.nth(1).focus();await p.keyboard.press('ArrowDown');
  assert.ok((await rows.nth(2).getAttribute('class')).includes('chosen'),'ArrowDown moves selection');
  await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('[aria-label="Deck A"]').textContent.includes('faixa de teste'));
  await rows.nth(0).hover();await rows.nth(0).getByRole('button',{name:/no deck B$/}).click();
  await p.waitForFunction(()=>document.querySelector('[aria-label="Deck B"]').textContent.includes('faixa de teste'));
  // toggle off
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');
  r=await probe();assert.deepEqual(r.bad,[]);assert.equal(r.h,24);assert.equal(r.cover,'none');
  assert.ok(await toggle.isVisible(),'toggle stays reachable when covers are hidden');
  await p.screenshot({path:`artifacts/cover-rows-off-${w}.png`});
  await toggle.focus();await p.keyboard.press('Enter');assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.deepEqual(errs,[]);console.log(w,'cover rows PASS');await p.close();
 }
});
