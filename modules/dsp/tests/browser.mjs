import http from 'node:http';
import {readFile} from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const server = http.createServer(async (req,res) => {
  const path = req.url;
  if (path === '/') return res.end('<!doctype html><title>DJ audio checks</title>');
  if (!/^\/(src|tests|bench)\/[\w/.-]+\.m?js$/.test(path) || path.includes('..')) { res.writeHead(404); return res.end(); }
  try {
    const buf = await readFile(new URL('..' + path, import.meta.url));
    res.setHeader('content-type','text/javascript');
    res.end(buf);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH || await chromium.executablePath(), headless:true, args:chromium.args});
  const page = await browser.newPage();
  page.on('console', msg => { if (msg.type() === 'log') console.log(msg.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  console.log(await browser.version());
  const result = await page.evaluate(async (benchmark) => {
    if (benchmark) await import('/bench/latency-bench.mjs');
    return (await import('/tests/run-tests.mjs')).report;
  }, process.argv.includes('--bench'));
  process.exitCode = result.every(x => x.pass) ? 0 : 1;
} finally {
  await browser?.close();
  server.close();
}
