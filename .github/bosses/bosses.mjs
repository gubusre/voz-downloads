// Bosses de Tibia: cada día, después del server save, mira en TibiaData (kill statistics) qué bosses murieron
// ayer en cada mundo y lo apunta en history.json. Con lo apuntado en TODOS los mundos calcula cada cuántos días
// suele salir cada boss y, para cada mundo, la probabilidad de que salga hoy y entre qué días se espera.
// Lo lee la pestaña Bosses de la app (no pasa por el servidor de voz).
// Uso: node bosses.mjs <carpeta de la rama bosses>
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://api.tibiadata.com/v4';
// Bosses que salen solos en el mundo (los que siguen las webs de boss tracking). Los de quest no hacen falta.
const BOSSES = ['Arachir the Ancient One', 'Arthom the Hunter', 'Barbaria', 'Battlemaster Zunzu', 'Big Boss Trolliver',
  'Burster', 'Captain Jones', 'Chizzoron the Distorter', 'Chopper', 'Countess Sorrow', 'Crustacea Gigantica',
  'Cublarc the Plunderer', 'Dharalion', 'Diblis the Fair', 'Dracola', 'Dreadmaw', 'Ferumbras', 'Fleabringer',
  'Foreman Kneebiter', 'Furyosa', 'General Murius', 'Ghazbaran', 'Grandfather Tridian', 'Gravelord Oshuran', 'Groam',
  'Grorlam', 'Hairman the Huge', 'Hatebreeder', 'High Templar Cobrass', 'Hirintror', 'Mahatheb', 'Man in the Cave',
  'Massacre', 'Morgaroth', 'Mr. Punish', 'Ocyakao', 'Omrafir', 'Oodok Witchmaster', 'Orshabaal', 'Rotworm Queen',
  'Rukor Zad', 'Shlorg', 'Sir Valorcrest', 'Smuggler Baron Silvertoe', 'The Abomination', 'The Big Bad One',
  'The Blightfather', 'The Evil Eye', 'The Frog Prince', 'The Handmaiden', 'The Hungerer', 'The Imperor',
  'The Manhunter', 'The Mean Masher', 'The Old Whopper', 'The Pale Count', 'The Plasmother', 'The Voice of Ruin',
  'The Welter', 'Tyrn', 'Tzumrah the Dazzler', 'Warlord Ruzad', 'White Pale', 'Willi Wasp', 'Xenia', 'Yaga the Crone',
  'Yeti', 'Zarabustor', 'Zevelon Duskbringer', 'Zomba', 'Zulazza the Corruptor', 'Zushuka',
  "Gaz'haragoth", 'Midnight Panther', 'Undead Cavebear', 'Draptor', 'Crystal Wolf', 'Dryad', 'Wild Horse',
  'Feroxa', 'Mawhawk', 'Deathbine', 'Lizard Gate Guardian', 'Apprentice Sheng', 'Ron the Ripper', 'Deadeye Devious',
  'Brutus Bloodbeard', 'Lethal Lissy'];
const key = (s) => s.toLowerCase();
const known = new Map(BOSSES.map((b) => [key(b), b]));

const dir = process.argv[2];
const histFile = path.join(dir, 'history.json');
// kills: mundo -> boss -> ['2026-12-08', ...] días (de Tibia) en que murió. done: mundo -> día ya apuntado. sig: firma
// de la última foto de cada mundo (si TibiaData aún da la de ayer, la firma es igual y no se apunta nada).
const hist = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, 'utf8')) : { kills: {}, done: {}, sig: {} };
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const today = dayOf(Date.now());
const yesterday = dayOf(Date.now() - 864e5); // las kill statistics de hoy son las del día de Tibia de ayer
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

async function get(route) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${API}/${route}`, { signal: AbortSignal.timeout(20e3) });
      if (r.ok) return await r.json();
      throw new Error(`TibiaData ${r.status}`);
    } catch (e) { if (i >= 2) throw e; await new Promise((ok) => setTimeout(ok, 5e3)); }
  }
}

const worlds = (await get('worlds')).worlds.regular_worlds.map((w) => w.name);
let added = 0; const failed = []; const unknownBossy = new Set();
for (let i = 0; i < worlds.length; i += 5) {
  await Promise.all(worlds.slice(i, i + 5).map(async (w) => {
    if (hist.done[w] === yesterday) return;
    let entries;
    try { entries = (await get(`killstatistics/${encodeURIComponent(w)}`)).killstatistics.entries || []; } catch { failed.push(w); return; }
    const sig = entries.map((e) => `${e.race}:${e.last_day_killed}`).join('|');
    if (sig === hist.sig[w]) { failed.push(`${w} (old data)`); return; }
    hist.sig[w] = sig; hist.done[w] = yesterday;
    for (const e of entries) {
      const b = known.get(key(e.race));
      if (!b) { if (e.last_week_killed > 0 && e.last_week_killed <= 2 && /^[A-Z]/.test(e.race) && /\b(the|of)\b|^[A-Z][a-z]+ [A-Z][a-z]+$/.test(e.race)) unknownBossy.add(e.race); continue; }
      if (!(e.last_day_killed > 0)) continue;
      const list = ((hist.kills[w] ||= {})[b] ||= []);
      if (!list.includes(yesterday)) { list.push(yesterday); added++; }
    }
  }));
}
// Se guarda poco más de un año
const cut = dayOf(Date.now() - 400 * 864e5);
for (const w of Object.keys(hist.kills)) for (const b of Object.keys(hist.kills[w])) hist.kills[w][b] = hist.kills[w][b].filter((d) => d >= cut);
fs.writeFileSync(histFile, JSON.stringify(hist));

// Cada cuántos días sale cada boss: días entre dos muertes seguidas en el mismo mundo, de todos los mundos.
const gaps = {};
for (const w of Object.keys(hist.kills)) for (const [b, days] of Object.entries(hist.kills[w])) {
  const d = [...days].sort();
  for (let i = 1; i < d.length; i++) (gaps[b] ||= []).push(daysBetween(d[i - 1], d[i]));
}
const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
fs.mkdirSync(path.join(dir, 'worlds'), { recursive: true });
for (const w of worlds) {
  const bosses = BOSSES.map((b) => {
    const last = (hist.kills[w]?.[b] || []).at(-1) || null;
    const g = (gaps[b] || []).sort((x, y) => x - y);
    const out = { name: b, last, samples: g.length };
    if (g.length >= 5) {
      out.min = pct(g, 0.1); out.max = pct(g, 0.9);
      if (last) {
        const n = daysBetween(last, today); // hoy sería el día n después de la última muerte
        const left = g.filter((x) => x >= n).length;
        // Probabilidad de que muera hoy si no ha muerto desde entonces: de las veces que tardó n días o más, cuántas fueron justo n
        out.chance = left >= 3 ? Math.round((100 * g.filter((x) => x === n).length) / left) : null;
        out.from = dayOf(Date.parse(last) + out.min * 864e5); out.to = dayOf(Date.parse(last) + out.max * 864e5);
      }
    }
    out.daily = g.length >= 5 && pct(g, 0.5) <= 1; // muere casi cada día (de quest o siempre está): no interesa
    return out;
  }).filter((x) => (x.last || x.samples) && !x.daily).map(({ daily, ...x }) => x);
  fs.writeFileSync(path.join(dir, 'worlds', `${w}.json`), JSON.stringify({ updated: today, killedDay: yesterday, since: hist.start ||= today, bosses }));
}
fs.writeFileSync(histFile, JSON.stringify(hist));
console.log(`${worlds.length} worlds, ${added} boss kills added for ${yesterday}. Failed: ${failed.join(', ') || 'none'}`);
if (unknownBossy.size) console.log(`Rare creatures not in the list (check if they are bosses): ${[...unknownBossy].join(', ')}`);
