// Estadísticas para leaders (tipo GuildStats): cada hora mira en TibiaData los highscores de experiencia y de boss
// points de los mundos de worlds.txt y calcula cuánto ha subido cada jugador hoy, en 7 días y en 30 días.
// TibiaData solo da el top 1000 del mundo (sin filtrar por vocación: llega a nivel ~450-750), así que una vez al
// día también mira los niveles de todos los miembros de todas las guilds del mundo: a los que no salen en el top
// la exp se les calcula por la subida de nivel (aproximada, marcada como tal).
// La app lo lee de https://raw.githubusercontent.com/gubusre/voz-downloads/stats/worlds/<Mundo>/<Guild>.json
// (no pasa por el servidor de voz). Las kills de la war ya las cuenta el servidor.
// Uso: node stats.mjs <carpeta de la rama stats>
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://api.tibiadata.com/v4';
const CATS = ['experience', 'bosspoints'];
const KEEP = 31; // días guardados

const dir = process.argv[2];
const worlds = fs.readFileSync(new URL('worlds.txt', import.meta.url), 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
// Día de Tibia: cambia con el server save (10:00 de Alemania)
const tibiaDay = (ms) => new Date(Date.parse(new Date(ms).toLocaleString('en-US', { timeZone: 'Europe/Berlin' })) - 10 * 36e5).toLocaleDateString('sv-SE');
const today = tibiaDay(Date.now());
const dayMinus = (n) => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);
const sinceMonday = (new Date(today).getUTCDay() + 6) % 7; // días desde el lunes de esta semana
const week = dayMinus(sinceMonday + 7); // lunes de la última semana entera (para el resumen semanal)

async function get(route) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${API}/${route}`, { signal: AbortSignal.timeout(20e3) });
      if (r.ok) return await r.json();
      throw new Error(`TibiaData ${r.status} ${(await r.text()).slice(0, 200)}`);
    } catch (e) { if (i >= 2) throw e; await new Promise((ok) => setTimeout(ok, 5e3)); }
  }
}

// Las 20 páginas (1000 jugadores) de una categoría
async function highscores(world, cat) {
  const list = []; let age = null;
  for (let page = 1, pages = 1; page <= pages; page++) {
    const h = (await get(`highscores/${encodeURIComponent(world)}/${cat}/all/${page}`)).highscores;
    pages = Math.min(20, h.highscore_page?.total_pages || 1); age = h.highscore_age;
    list.push(...(h.highscore_list || []));
  }
  return { list, age };
}

// Miembros de todas las guilds del mundo: nombre -> [nivel, vocación, guild]. Una vez por día de Tibia.
async function guildMembers(world) {
  const file = path.join(dir, 'guilds', `${world}.json`);
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (old?.day === today) return old.members;
  const g = (await get(`guilds/${encodeURIComponent(world)}`)).guilds;
  const names = [...(g.active || []), ...(g.formation || [])].map((x) => x.name);
  const members = {}; let fails = 0;
  for (let i = 0; i < names.length; i += 5) {
    await Promise.all(names.slice(i, i + 5).map(async (n) => {
      try {
        const guild = (await get(`guild/${encodeURIComponent(n)}`)).guild;
        for (const m of guild.members || []) members[m.name] = [m.level, m.vocation, guild.name];
      } catch { fails++; }
    }));
  }
  if (fails > names.length / 10) throw new Error(`${fails} of ${names.length} guilds failed`);
  fs.writeFileSync(file, JSON.stringify({ day: today, members }));
  return members;
}

// Exp que hace falta para llegar a un nivel (fórmula de Tibia)
const expAt = (l) => Math.round((50 / 3) * (l ** 3 - 6 * l ** 2 + 17 * l - 12));

const failed = [];
for (const d of ['days', 'guilds', 'worlds']) fs.mkdirSync(path.join(dir, d), { recursive: true });
for (const w of worlds) {
  let exp, bp, members;
  try { [exp, bp] = await Promise.all(CATS.map((c) => highscores(w, c))); } catch (e) { failed.push(`${w} (${e.message})`); continue; }
  try { members = await guildMembers(w); } catch (e) { failed.push(`${w} guilds (${e.message})`); members = {}; }
  // now: nombre -> [nivel, vocación, guild, exp (si está en el top), boss points (si está en su top)]
  const now = new Map(Object.entries(members).map(([n, [l, v, g]]) => [n, [l, v, g, null, null]]));
  const top = (p) => now.get(p.name) || now.set(p.name, [p.level, p.vocation, null, null, null]).get(p.name);
  for (const p of exp.list) { const x = top(p); x[0] = p.level; x[1] = p.vocation; x[3] = p.value; }
  for (const p of bp.list) top(p)[4] = p.value;
  // days: día -> nombre -> [exp, boss points, nivel] la última vez que se le vio ese día (cómo acabó el día)
  const file = path.join(dir, 'days', `${w}.json`);
  const days = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const base = (days[today] ||= {});
  for (const [n, [l, , , e, b]] of now) {
    const x = base[n];
    base[n] = [e ?? x?.[0] ?? null, b ?? x?.[1] ?? null, l ?? x?.[2] ?? null]; // si sale del top, se queda lo último visto
  }
  for (const d of Object.keys(days)) if (d < dayMinus(KEEP - 1)) delete days[d];
  fs.writeFileSync(file, JSON.stringify(days));
  // Subida desde cómo acabó el día de hace n días (o el siguiente guardado, sin contar hoy): [cuánto, aproximada].
  // "Hoy" se compara con el final de ayer: GitHub solo lo lanza unas pocas veces al día y, comparando con la
  // primera vez de hoy, salía siempre 0.
  const sorted = Object.keys(days).sort();
  const since = (name, k, n) => {
    const [l, , , e, b] = now.get(name); const v = k === 0 ? e : b;
    for (const d of sorted) {
      const x = d >= dayMinus(n) && d < today && days[d][name];
      if (!x) continue;
      if (v != null && x[k] != null) return [v - x[k], 0];
      if (k === 0 && x[2] != null) return [n === 1 ? null : expAt(l) - expAt(x[2]), 1]; // fuera del top: por nivel (del día anterior)
    }
    return [null, 0];
  };
  // Última semana entera, de lunes a domingo: de cómo acabó el domingo de antes a cómo acabó el último: [exp, boss points, aproximada]
  const weekDays = sorted.filter((d) => d >= dayMinus(sinceMonday + 8) && d < dayMinus(sinceMonday));
  const inWeek = (name) => {
    const seen = weekDays.filter((d) => days[d][name]).map((d) => days[d][name]);
    if (seen.length < 2) return [null, null, 0];
    const up = (k) => { const v = seen.filter((x) => x[k] != null); return v.length > 1 ? v.at(-1)[k] - v[0][k] : null; };
    const exp = seen[0][0] != null && seen.at(-1)[0] != null ? up(0) : null;
    const a = seen[0][2], b = seen.at(-1)[2];
    return [exp ?? (a != null && b != null ? expAt(b) - expAt(a) : null), up(1), exp == null ? 1 : 0];
  };
  // Un archivo por guild (la app solo baja el de la suya): worlds/<Mundo>/<Guild>.json con players:
  // [nombre, nivel, vocación, exp, exp hoy, 7 días, 30 días, boss points, hoy, 7 días, 30 días, 1 si la exp es aproximada,
  //  exp de la última semana entera, boss points de esa semana, 1 si esa exp es aproximada]
  const byGuild = {};
  for (const [n, [l, v, g, e, b]] of now) {
    if (!g) continue; // sin guild no le busca nadie
    const ex = [1, 7, 30].map((d) => since(n, 0, d)); const bs = [1, 7, 30].map((d) => since(n, 1, d)[0]);
    (byGuild[g] ||= []).push([n, l, v, e, ...ex.map((x) => x[0]), b, ...bs, ex.some((x) => x[1]) ? 1 : 0, ...inWeek(n)]);
  }
  const out = path.join(dir, 'worlds', w);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const info = { updated: new Date().toISOString(), day: today, week, since: sorted[0], age: { experience: exp.age, bosspoints: bp.age } };
  for (const [g, players] of Object.entries(byGuild)) fs.writeFileSync(path.join(out, `${g}.json`), JSON.stringify({ ...info, guild: g, players }));
}
console.log(`${worlds.length} worlds (${today}). Failed: ${failed.join(', ') || 'none'}`);
if (failed.length === worlds.length) process.exit(1);
