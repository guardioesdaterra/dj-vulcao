import {run} from './browser.mjs';
import assert from 'node:assert/strict';
const SR=44100,sec=6;
function wav(f){const a=Buffer.alloc(44+SR*sec*2);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(SR,24);a.writeUInt32LE(SR*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(a.length-44,40);for(let i=0;i<SR*sec;i++)a.writeInt16LE(Math.round(32767*.3*Math.sin(2*Math.PI*f*i/SR)),44+i*2);return a;}
const title='Uma faixa com nome extremamente longo para verificar a ficha completa';
const titleD='Deriva-live-at-the-caldeira-four-deck-identification-d-extraordinarily-long-title-for-testing-the-entire-visible-disclosure';
await run(async(browser,url)=>{
 const p=await browser.newPage({viewport:{width:1152,height:720}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(9000);
 await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);
 await p.locator('input[type=file]').setInputFiles([{name:title+'.wav',mimeType:'audio/wav',buffer:wav(440)}]);
 await p.getByRole('button',{name:`Carregar ${title} no deck A`,exact:true}).click();
 await p.getByRole('status').filter({hasText:`Deck A: ${title}`}).waitFor();
 let found=false;
 for(let n=0;n<90;n++){await p.keyboard.press('Tab');const label=await p.evaluate(()=>document.activeElement?.ariaLabel);if(label==='Ficha da faixa do deck A'){found=true;break}}
 assert.ok(found,'Tab must reach the deck A metadata trigger');
 await p.keyboard.press('Enter');
 const pop=p.getByRole('dialog',{name:'Faixa do deck A'});
 await pop.waitFor();
 assert.ok((await pop.textContent()).includes(title),'popover must show the FULL long title');
 assert.equal(await p.getByRole('button',{name:'Ficha da faixa do deck A'}).first().getAttribute('aria-expanded'),'true');
 const clearA=await pop.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el.querySelector('b'));const first=range.getClientRects()[0];const close=el.querySelector('.meta-close').getBoundingClientRect();return {firstRight:first.right,closeLeft:close.x}});
 assert.ok(clearA.firstRight<=clearA.closeLeft-2,`deck A first title line must clear the close button, got ${JSON.stringify(clearA)}`);
 await p.screenshot({path:'artifacts/r4-meta-pop.png'});
 await p.keyboard.press('Escape');
 assert.equal(await pop.count(),0,'Escape must close the disclosure');
 assert.equal(await p.evaluate(()=>document.activeElement?.ariaLabel),'Ficha da faixa do deck A','Escape must restore focus to the opener');
 await p.getByRole('button',{name:'Ficha da faixa do deck A'}).first().click();
 await pop.waitFor();
 await p.getByRole('button',{name:'Fechar ficha do deck A'}).click();
 assert.equal(await pop.count(),0);
 assert.equal(await p.evaluate(()=>document.activeElement?.ariaLabel),'Ficha da faixa do deck A','close button must restore focus to the opener');
 // four-deck: both openers on deck D, card geometry inside the viewport
 await p.getByRole('button',{name:'4 DECKS',exact:true}).click();
 await p.locator('input[type=file]').setInputFiles([{name:titleD+'.wav',mimeType:'audio/wav',buffer:wav(550)}]);
 await p.getByRole('button',{name:`Carregar ${titleD} no deck D`,exact:true}).click();
 await p.getByRole('status').filter({hasText:`Deck D: ${titleD}`}).waitFor();
 const openers=p.getByRole('button',{name:'Ficha da faixa do deck D'});
 assert.equal(await openers.count(),2);
 for(const [k,closeBy] of [[0,'escape'],[1,'button']]){
  await openers.nth(k).click();
  const popD=p.getByRole('dialog',{name:'Faixa do deck D'});
  await popD.waitFor();
  assert.ok((await popD.textContent()).includes(titleD),'dialog must show the full deck D title');
  const box=await popD.boundingBox();
  assert.ok(box.width>=200,`card should have room, got ${box.width}px`);
  assert.ok(box.x>=0&&box.x+box.width<=1152,`card must stay in viewport, got x=${box.x} w=${box.width}`);
  const lines=await popD.evaluate(el=>{const b=el.querySelector('b');return Math.round(b.getBoundingClientRect().height/parseFloat(getComputedStyle(b).lineHeight||'16'))});
  assert.ok(lines<=8,`title should not wrap into ${lines} lines`);
  const clear=await popD.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el.querySelector('b'));const first=range.getClientRects()[0];const close=el.querySelector('.meta-close').getBoundingClientRect();return {firstRight:first.right,closeLeft:close.x}});
  assert.ok(clear.firstRight<=clear.closeLeft-2,`first title line must clear the close button, got ${JSON.stringify(clear)}`);
  if(closeBy==='escape')await p.keyboard.press('Escape');else await p.getByRole('button',{name:'Fechar ficha do deck D'}).click();
  assert.equal(await popD.count(),0);
  const part=await p.evaluate(()=>({label:document.activeElement?.ariaLabel,part:document.activeElement?.dataset?.part}));
  assert.equal(part.label,'Ficha da faixa do deck D');
  assert.equal(part.part,k===0?'title':'artist',`focus must return to the ${k===0?'title':'artist'} opener after ${closeBy}`);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: keyboard disclosure, focus restore to the actual opener (Escape and close button), deck D card geometry, both openers');
 await p.close();
});
