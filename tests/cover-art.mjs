import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {run} from './browser.mjs';
import {extractCover} from '../app/lib/cover.js';
const dir=process.env.DJ_ART_DIR||'tests/fixtures';
const files=[['art-v3.mp3','Com Capa V3'],['art-v4.mp3','Com Capa V4'],['art-none.mp3','Sem Capa']];
const bytes=Object.fromEntries(await Promise.all(files.map(async([f])=>[f,await readFile(`${dir}/${f}`)])));
// parser level: v2.3 and v2.4 yield an image blob, untagged yields null
assert.equal((await extractCover(bytes['art-v3.mp3']))?.type,'image/png');
assert.equal((await extractCover(bytes['art-v4.mp3']))?.type,'image/jpeg');
assert.equal(extractCover(bytes['art-none.mp3']),null);
assert.equal(extractCover(new Uint8Array([1,2,3])),null);
await run(async(browser,url)=>{
 const p=await browser.newPage({viewport:{width:1440,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(9000);
 await p.goto(url);await p.waitForFunction(()=>!!window.__djMetrics);
 await p.locator('input[type=file]').setInputFiles(files.map(([f])=>({name:f,mimeType:'audio/mpeg',buffer:bytes[f]})));
 const row=n=>p.locator('.track-row').filter({hasText:n});
 for(const n of ['Com Capa V3','Com Capa V4','Sem Capa'])await row(n).first().waitFor();
 const info=async n=>row(n).first().locator('.track-cover').evaluate(async el=>{const c=getComputedStyle(el);const m=/url\("?(blob:[^")]+)"?\)/.exec(c.backgroundImage);let w=0;if(m){const im=new Image();im.src=m[1];await im.decode();w=im.naturalWidth}return {url:!!m,w,text:el.textContent.trim()}});
 await p.waitForFunction(()=>[...document.querySelectorAll('.track-row')].filter(r=>/Com Capa V[34]/.test(r.textContent)&&/blob:/.test(getComputedStyle(r.querySelector('.track-cover')).backgroundImage)).length===2);
 const a=await info('Com Capa V3'),b=await info('Com Capa V4'),c=await info('Sem Capa');
 assert.ok(a.url&&a.w===200&&a.text==='','v2.3 PNG art rendered, no initial');
 assert.ok(b.url&&b.w===200&&b.text==='','v2.4 JPEG art rendered, no initial');
 assert.ok(!c.url&&c.text.length===1,'untagged falls back to the initial');
 // real pixels: the tagged chip is magenta, not the default colour
 const png=await row('Com Capa V3').first().locator('.track-cover').screenshot();
 const {PNG}=await import('pngjs');const img=PNG.sync.read(png);const o=(Math.floor(img.height/2)*img.width+Math.floor(img.width/2))*4;
 assert.ok(img.data[o]>200&&img.data[o+1]<60&&img.data[o+2]>150,`center pixel should be the magenta art, got ${[...img.data.slice(o,o+3)]}`);
 // selecting a tagged row shows its art in the large sidebar cover
 await row('Com Capa V3').first().click({position:{x:400,y:10}});
 assert.ok(/blob:/.test(await p.locator('.cover-large').evaluate(el=>getComputedStyle(el).backgroundImage)));
 // keyboard: two consecutive arrows then Enter loads the row that is highlighted
 const rows=p.locator('.track-row');const total=await rows.count();
 await rows.first().focus();
 await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.track-row')].indexOf(document.activeElement)),2,'focus follows selection');
 const want=(await rows.nth(2).locator('span').nth(2).textContent()).trim();
 assert.ok((await rows.nth(2).getAttribute('class')).includes('chosen'));
 await p.keyboard.press('Enter');
 await p.waitForFunction(t=>document.querySelector('[aria-label="Deck A"] .track-title').textContent.includes(t),want);
 await p.keyboard.press('ArrowUp');
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.track-row')].indexOf(document.activeElement)),1,'ArrowUp moves focus too');
 // off state: no blank gutter, toggle above grid still reachable
 const toggle=p.getByRole('button',{name:'Mostrar capas nas linhas'});
 const widthOn=await p.locator('.track-row').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
 await toggle.click();
 const cols=await p.locator('.track-row').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').map(parseFloat));
 assert.equal(cols.length,widthOn-1,'cover column removed');
 assert.equal(Math.round(cols[0]),52);
 assert.ok(await toggle.isVisible()&&/desligadas/.test(await toggle.textContent()));
 assert.equal(await p.locator('.track-cover').first().isVisible(),false);
 await p.screenshot({path:'artifacts/cover-art-off.png'});
 await toggle.click();await p.screenshot({path:'artifacts/cover-art-on.png'});
 assert.deepEqual(errs,[]);console.log('PASS: real ID3 art (v2.3 PNG, v2.4 JPEG), initial fallback, sidebar art, focus-following arrows + Enter, off state reclaims the column');
});
