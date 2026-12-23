// La app abierta (puerto 9222) en modo prueba: enlace en el chat -> Eclipse en su hueco.
const { chromium } = require('playwright-core');
const { execFileSync } = require('node:child_process');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = (...a) => JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'ventanas.ps1', ...a], { encoding: 'utf8' }).trim().split('\n').pop());
const MP4 = 'https://raw.githubusercontent.com/mediaelement/mediaelement-files/master/big_buck_bunny.mp4';
let bad = 0;
const ok = (what, cond, more) => { console.log(cond ? 'ok    ' : 'FALLO ', what, more === undefined ? '' : JSON.stringify(more)); if (!cond) bad++; };
(async () => {
  let page;
  for (let i = 0; !page && i < 40; i++) { try { page = (await chromium.connectOverCDP('http://127.0.0.1:9222')).contexts()[0].pages()[0]; } catch { await wait(1000); } }
  page.setDefaultTimeout(15000);
  await page.waitForSelector('#login', { state: 'attached' });
  await page.evaluate(() => { window.__eventos = []; window.__TAURI__.event.listen('video', (e) => window.__eventos.push(e.payload)); });
  const say = async (t) => { await page.fill('#chatInput', t); await page.press('#chatInput', 'Enter'); };
  const events = () => page.evaluate(() => window.__eventos);
  const last = () => page.evaluate(() => document.querySelector('#messages').innerText.split('\n').filter(Boolean).slice(-2));
  const until = async (f, s) => { for (let i = 0; i < s * 4; i++) { const v = await f(); if (v) return v; await wait(250); } return null; };
  // ¿La ventana de Eclipse está justo encima del hueco? (2 px de margen por redondeos)
  const fits = async (...a) => {
    const w = wins(...a);
    const box = await page.evaluate(() => { const r = document.querySelector('#videoBox').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => n * devicePixelRatio); });
    const want = [w.voz[0] + box[0], w.voz[1] + box[1], box[2], box[3]].map(Math.round);
    return { yes: !!w.eclipse && want.every((n, i) => Math.abs(n - w.eclipse[i]) <= 2), want, got: w.eclipse, procesos: w.procesos };
  };
  // El modo prueba pide la clave al servidor: aquí se contesta que sí
  await page.route('**/api/login', (r) => r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
  await page.click('#creatorLogin');
  await page.fill('dialog.ask input[name=user]', 'test'); await page.fill('dialog.ask input[name=password]', 'x');
  await page.click('dialog.ask button.primary');
  await page.waitForSelector('#app', { state: 'visible' });
  ok('modo prueba', await page.isVisible('#app'));

  await say(`mira ${MP4} jaja`);
  await say('https://www.tibia.com no es un video');
  ok('un solo enlace pulsable', (await page.$$('#messages a[data-video]')).length === 1);
  await page.click('#messages a[data-video]');
  await page.waitForSelector('dialog.ask[open]');
  ok('pregunta antes de bajar', true, await page.innerText('dialog.ask h3'));
  await page.click('dialog.ask button.primary');
  const play = await until(async () => (await events()).find((e) => e.estado === 'reproduciendo' || e.estado === 'fin'), 60);
  ok('reproduce', play?.estado === 'reproduciendo', play);
  await wait(1500);
  let f = await fits('-Foto', '1-viendo'); ok('en su hueco', f.yes, f);
  f = await fits('-Mover', '40,30'); ok('sigue a la ventana', f.yes, f);
  await page.click('#btnSettings'); await wait(800);
  let w = wins('-Foto', '2-ajustes'); ok('se aparta con un diálogo', w.eclipse?.[0] < -10000, w);
  await page.evaluate(() => document.querySelector('#settingsDialog').close()); await wait(800);
  f = await fits(); ok('vuelve al cerrarlo', f.yes, f);
  const n = (await events()).length; await wait(3000);
  ok('sin avisos cada segundo', (await events()).length === n);
  await page.click('#btnVideoClose'); await wait(1000);
  w = wins(); ok('se cierra', w.procesos === 0 && !(await page.isVisible('#videoView')), w);

  // Otra vez: ya no pregunta; y cerrar mientras carga
  await page.click('#messages a[data-video]'); await wait(200);
  ok('ya no pregunta', !(await page.$('dialog.ask[open]')));
  await page.click('#btnVideoClose'); await wait(2000);
  w = wins(); ok('cerrar mientras carga', w.procesos === 0, w);

  // YouTube: desde GitHub suele pedir "no soy un robot"; vale con que reproduzca o lo explique en el chat
  await page.evaluate(() => { window.__eventos.length = 0; });
  await say('https://youtu.be/aqz-KE-bpKQ?t=30');
  await page.click('#messages a[data-video*="youtube"]');
  await page.waitForSelector('dialog.ask[open]'); await page.click('dialog.ask button.primary');
  const yt = await until(async () => (await events()).find((e) => e.estado === 'reproduciendo' || e.estado === 'fin'), 90);
  await wait(1500); wins('-Foto', '3-youtube');
  ok('YouTube reproduce o explica el error', yt?.estado === 'reproduciendo' || /ERROR:/.test(yt?.mensaje || ''), yt);
  console.log('chat:', await last());
  if (yt?.estado === 'reproduciendo') { execFileSync('taskkill', ['/IM', 'voz.exe', '/F']); await wait(1500); ok('se cierra si Voz se cae', !execFileSync('tasklist', { encoding: 'utf8' }).includes('eclipse.exe')); }
  console.log(bad ? `${bad} fallos` : 'todo bien');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
