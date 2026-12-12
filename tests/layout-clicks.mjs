import {run} from './browser.mjs';
import assert from 'node:assert/strict';
await run(async(browser,url)=>{
for(const [w,h] of [[1152,720],[1280,800],[1440,900]]){
 const p=await browser.newPage({viewport:{width:w,height:h}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(9000);
 await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);
 await p.getByRole('button',{name:'Carregar Sinal da Caldeira no deck A',exact:true}).click();
 await p.getByRole('button',{name:'Carregar Noite no Vulcão no deck B',exact:true}).click();
 await p.waitForFunction(()=>window.__djMetrics().state.every(d=>d.rate===1&&typeof d.trim==='number'));
 for(const [ch,deck] of [['ch0',0],['ch1',1]]){
  // real pointer click on the gain pot center: it must receive focus/keyboard control, not High EQ
  const gain=p.locator('.mixer .channel.'+ch).getByRole('slider',{name:'Ganho'});
  const gb=await gain.boundingBox();
  await p.mouse.click(gb.x+gb.width/2,gb.y+gb.height/2);
  assert.equal(await p.evaluate(()=>document.activeElement?.ariaLabel),'Ganho',`${w} ${ch}: gain center click must land on gain`);
  const trimBefore=(await p.evaluate(()=>window.__djMetrics().state))[deck].trim;
  await p.keyboard.press('ArrowDown');await p.waitForTimeout(100);
  let st=await p.evaluate(()=>window.__djMetrics().state);
  assert.ok(st[deck].trim<trimBefore,`${w} ${ch}: after gain click, ArrowDown must change trim`);
  assert.equal(st[deck].high,0,`${w} ${ch}: gain interaction must not move High EQ`);
  const hi=p.locator('.mixer .channel.'+ch).getByRole('slider',{name:'EQ high '+deck});
  const hb=await hi.boundingBox();
  await p.mouse.click(hb.x+hb.width/2,hb.y+hb.height/2);
  assert.equal(await p.evaluate(()=>document.activeElement?.ariaLabel),'EQ high '+deck,`${w} ${ch}: High EQ center click must land on High EQ`);
  await p.keyboard.press('ArrowDown');await p.waitForTimeout(100);
  st=await p.evaluate(()=>window.__djMetrics().state);
  assert.ok(st[deck].high<0,`${w} ${ch}: after High EQ click, ArrowDown must lower high`);
 }
 assert.deepEqual(errors,[]);
 console.log(w+'x'+h,'gain-vs-EQ real clicks: PASS');
 await p.close();
}});
