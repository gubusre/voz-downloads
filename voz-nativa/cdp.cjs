// Entra en la app (como Creator, en el servidor de prueba de este mismo PC) y dice en qué canal está.
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const p = b.contexts()[0].pages()[0];
  if (process.argv[2] === 'entrar') {
    // PTT con Ctrl derecho y el resto como viene de fábrica (con la reducción de ruido fuerte)
    await p.evaluate((rustVoice) => { localStorage.settings = JSON.stringify({ setup: true, rustVoice, leadKey: 'F8' }); localStorage.huntsAsked = 'true'; }, process.argv[3] === 'rust');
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
      // prueba1 a cero y con prioridad: mientras habla, prueba2 se baja a cero, así que tiene que haber ratos en silencio total
      const callado = async () => { await espera(1000); let n = 0; for (let i = 0; i < 160; i++) { n += await inv('voz_level') < -80; await espera(50); } return Math.round(n / 1.6); };
      await pon({ volumes: { prueba1: 0 }, duck: 0 }); r.sinPrioridad = await callado();
      await pon({ volumes: { prueba1: 0 }, duck: 0, prio: ['prueba1'] }); r.conPrioridad = await callado();
      await pon({ volumes: { prueba1: 0, prueba2: 0 } }); r.cero = await mide();
      await inv('voz_sound', { notes: null }); r.sirena = await mide(); await espera(4000);
      await pon({ deaf: true }); r.sordo = await mide();
      return r;
    })));
  } else if (process.argv[2] === 'leaders') { console.log(await p.innerText('#leads'));
  } else if (process.argv[2] === 'volumenleaders') {
    console.log(JSON.stringify(await p.evaluate(async () => {
      const inv = window.__TAURI__.core.invoke, espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const mide = async (conf) => { await inv('voz_set', { conf: { kbps: 24, lead: true, ...conf } }); await espera(1000); let s = 0; for (let i = 0; i < 80; i++) { s += 10 ** (await inv('voz_level') / 10); await espera(50); } return Math.round(10 * Math.log10(s / 80)); };
      return { normal: await mide({}), cero: await mide({ volumes: { prueba1: 0 } }), sordo: await mide({ deaf: true }) };
    })));
  } else if (process.argv[2] === 'ajuste') { // ajuste modo vad | ajuste rust no
    await p.click('#btnSettings'); await p.waitForTimeout(1000);
    if (process.argv[3] === 'modo') await p.selectOption('#settingsForm [name=mode]', process.argv[4]);
    else { await p.click('#settingsTabs [data-tab=advanced]'); await p.click('#rustRow input'); }
    await p.click('#settingsForm button.primary');
  } else if (process.argv[2] === 'foto') { // Ajustes → Advanced, y la lista de micros de Rust
    await p.click('#btnSettings'); await p.waitForTimeout(1500);
    console.log('micros:', await p.evaluate(() => [...document.querySelectorAll('#micSelect option, #speakerSelect option')].map((o) => o.value + '=' + o.textContent).join(' | ') + ' · nivel ' + document.querySelector('#vadMeter').value));
    await p.click('#settingsTabs [data-tab=advanced]'); await p.screenshot({ path: process.argv[3] });
  } else console.log('app:', await p.evaluate(() => JSON.stringify({ aqui: document.querySelector('#channels .here')?.parentElement?.innerText?.slice(0, 400), mic: [...document.querySelectorAll('.log div, .log p, #log *')].map((x) => x.textContent).filter((t) => /mic/i.test(t)).slice(0, 5), audios: document.querySelectorAll('audio').length, estado: document.querySelector('#status').textContent })));
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(1); });
