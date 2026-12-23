// Entra en la app (como Creator, en el servidor de prueba de este mismo PC) y dice en qué canal está.
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const p = b.contexts()[0].pages()[0];
  if (process.argv[2] === 'entrar') {
    // PTT con Ctrl derecho y el resto como viene de fábrica (con la reducción de ruido fuerte)
    await p.evaluate((rustVoice) => { localStorage.settings = JSON.stringify({ setup: true, rustVoice }); localStorage.huntsAsked = 'true'; }, process.argv[3] === 'rust');
    await p.reload(); await p.waitForTimeout(2000);
    await p.click('#creatorLogin');
    await p.fill('dialog.ask input[name=password]', 'creador-pruebas-1234567890');
    await p.click('dialog.ask button.primary');
    await p.waitForSelector('#channels .here', { timeout: 30000 });
    await p.waitForTimeout(4000);
    const s = await p.evaluate(async () => (await (await fetch('http://127.0.0.1:7880/')).text(), document.querySelector('#channels .here').textContent));
    console.log(s.match(/Channel \d+|Lobby/)[0].toLowerCase().replace(' ', '-'));
  } else if (process.argv[2] === 'volumen') { // dB medios que oye el micro (el altavoz virtual) con cada ajuste
    console.log(JSON.stringify(await p.evaluate(async () => {
      const inv = window.__TAURI__.core.invoke, espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const mide = async () => { await espera(1000); let s = 0; for (let i = 0; i < 80; i++) { s += 10 ** (await inv('voz_level') / 10); await espera(50); } return Math.round(10 * Math.log10(s / 80)); };
      const pon = (conf) => inv('voz_set', { conf: { kbps: 24, ...conf } });
      const r = {};
      await pon({}); r.normal = await mide();
      await pon({ prio: ['prueba1'], duck: 0 }); r.prioridad = await mide();
      await pon({ volumes: { prueba1: 0, prueba2: 0 } }); r.cero = await mide();
      await inv('voz_sound', { notes: null }); r.sirena = await mide(); await espera(4000);
      await pon({ deaf: true }); r.sordo = await mide();
      return r;
    })));
  } else if (process.argv[2] === 'foto') { // Ajustes → Advanced, y la lista de micros de Rust
    await p.click('#btnSettings'); await p.waitForTimeout(1500);
    console.log('micros:', await p.evaluate(() => [...document.querySelectorAll('#micSelect option, #speakerSelect option')].map((o) => o.value + '=' + o.textContent).join(' | ') + ' · nivel ' + document.querySelector('#vadMeter').value));
    await p.click('#settingsTabs [data-tab=advanced]'); await p.screenshot({ path: process.argv[3] });
  } else console.log('app:', await p.evaluate(() => JSON.stringify({ aqui: document.querySelector('#channels .here')?.parentElement?.innerText?.slice(0, 400), mic: [...document.querySelectorAll('.log div, .log p, #log *')].map((x) => x.textContent).filter((t) => /mic/i.test(t)).slice(0, 5), audios: document.querySelectorAll('audio').length, estado: document.querySelector('#status').textContent })));
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(1); });
