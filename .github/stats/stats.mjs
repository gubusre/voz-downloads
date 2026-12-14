// Estadísticas para leaders (tipo GuildStats): cada hora mira en TibiaData los highscores de experiencia y de boss
// points de los mundos de worlds.txt y calcula cuánto ha subido cada jugador hoy, en 7 días y en 30 días.
// La app lo lee de https://raw.githubusercontent.com/gubusre/voz-downloads/stats/worlds/<Mundo>.json y se queda
// con los miembros de la guild (no pasa por el servidor de voz). Las kills de la war ya las cuenta el servidor.
// Solo salen los que están en el top 1000 de su vocación en el mundo (lo que enseña Tibia).
// Uso: node stats.mjs <carpeta de la rama stats>
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://api.tibiadata.com/v4';
const CATS = ['experience', 'bosspoints'];
const VOCS = ['knights', 'paladins', 'sorcerers', 'druids', 'monks']; // top 1000 de cada una (con 'all' solo llega a ~nivel 600)
const KEEP = 31; // días guardados

const dir = process.argv[2];
const worlds = fs.readFileSync(new URL('worlds.txt', import.meta.url), 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
// Día de Tibia: cambia con el server save (10:00 de Alemania)
const tibiaDay = (ms) => new Date(Date.parse(new Date(ms).toLocaleString('en-US', { timeZone: 'Europe/Berlin' })) - 10 * 36e5).toLocaleDateString('sv-SE');
const today = tibiaDay(Date.now());
const dayMinus = (n) => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);

async function get(route) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${API}/${route}`, { signal: AbortSignal.timeout(20e3) });
      if (r.ok) return await r.json();
      throw new Error(`TibiaData ${r.status} ${(await r.text()).slice(0, 200)}`);
    } catch (e) { if (i >= 2) throw e; await new Promise((ok) => setTimeout(ok, 5e3)); }
  }
}

// Las 20 páginas (1000 jugadores) de una categoría, por vocación
async function highscores(world, cat) {
  const list = []; let age = null;
  const bad = [];
  await Promise.all(VOCS.map(async (voc) => {
    try {
      for (let page = 1, pages = 1; page <= pages; page++) {
        const h = (await get(`highscores/${encodeURIComponent(world)}/${cat}/${voc}/${page}`)).highscores;
        pages = Math.min(20, h.highscore_page?.total_pages || 1); age = h.highscore_age;
        list.push(...(h.highscore_list || []));
      }
    } catch (e) { bad.push(`${voc} ${e.message}`); }
  }));
  if (bad.length === VOCS.length) throw new Error(`no data for ${cat}: ${bad[0]}`);
  if (bad.length) failed.push(`${world} ${cat}: ${bad.join(' ')}`);
  return { list, age };
}

const failed = [];
fs.mkdirSync(path.join(dir, 'days'), { recursive: true });
fs.mkdirSync(path.join(dir, 'worlds'), { recursive: true });
for (const w of worlds) {
  let exp, bp;
  try { [exp, bp] = await Promise.all(CATS.map((c) => highscores(w, c))); } catch (e) { failed.push(`${w} (${e.message})`); continue; }
  // now: nombre -> [nivel, vocación, exp, boss points] (boss points solo si está en su top 1000)
  const now = new Map(exp.list.map((p) => [p.name, [p.level, p.vocation, p.value, null]]));
  for (const p of bp.list) {
    const x = now.get(p.name);
    if (x) x[3] = p.value; else now.set(p.name, [p.level, p.vocation, null, p.value]);
  }
  // days: día -> nombre -> [exp, boss points] la primera vez que se le vio ese día (punto de partida)
  const file = path.join(dir, 'days', `${w}.json`);
  const days = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const base = (days[today] ||= {});
  for (const [n, [, , e, b]] of now) {
    const x = (base[n] ||= [e, b]);
    if (x[0] == null) x[0] = e; if (x[1] == null) x[1] = b; // entró hoy en uno de los dos tops
  }
  for (const d of Object.keys(days)) if (d < dayMinus(KEEP - 1)) delete days[d];
  fs.writeFileSync(file, JSON.stringify(days));
  // Subida desde el primer día guardado dentro de los últimos n días en que se le vio
  const sorted = Object.keys(days).sort();
  const since = (name, k, n) => {
    const v = now.get(name)[k === 0 ? 2 : 3];
    if (v == null) return null;
    for (const d of sorted) if (d >= dayMinus(n - 1) && days[d][name]?.[k] != null) return v - days[d][name][k];
    return null;
  };
  // players: [nombre, nivel, vocación, exp, exp hoy, exp 7 días, exp 30 días, boss points, hoy, 7 días, 30 días]
  const players = [...now].map(([n, [lvl, voc, e, b]]) => [n, lvl, voc, e, since(n, 0, 1), since(n, 0, 7), since(n, 0, 30), b, since(n, 1, 1), since(n, 1, 7), since(n, 1, 30)]);
  fs.writeFileSync(path.join(dir, 'worlds', `${w}.json`), JSON.stringify({ updated: new Date().toISOString(), day: today, since: sorted[0], age: { experience: exp.age, bosspoints: bp.age }, players }));
}
console.log(`${worlds.length} worlds (${today}). Failed: ${failed.join(', ') || 'none'}`);
if (failed.length === worlds.length) process.exit(1);
