// Entra en la app (como Creator, en el servidor de prueba de este mismo PC) y dice en qué canal está.
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const p = b.contexts()[0].pages()[0];
  if (process.argv[2] === 'entrar') {
    // PTT con Ctrl derecho y el resto como viene de fábrica (con la reducción de ruido fuerte)
    await p.evaluate(() => { localStorage.settings = JSON.stringify({ setup: true }); localStorage.huntsAsked = 'true'; });
    await p.reload(); await p.waitForTimeout(2000);
    await p.click('#creatorLogin');
    await p.fill('dialog.ask input[name=password]', 'creador-pruebas-1234567890');
    await p.click('dialog.ask button.primary');
    await p.waitForSelector('#channels .here', { timeout: 30000 });
    await p.waitForTimeout(4000);
    const s = await p.evaluate(async () => (await (await fetch('http://127.0.0.1:7880/')).text(), document.querySelector('#channels .here').textContent));
    console.log(s.match(/Channel \d+|Lobby/)[0].toLowerCase().replace(' ', '-'));
  } else console.log('app:', await p.evaluate(() => JSON.stringify({ aqui: document.querySelector('#channels .here')?.parentElement?.innerText?.slice(0, 200), mic: [...document.querySelectorAll('.log div, .log p, #log *')].map((x) => x.textContent).filter((t) => /mic/i.test(t)).slice(0, 5), audios: document.querySelectorAll('audio').length, estado: document.querySelector('#status').textContent })));
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(1); });
