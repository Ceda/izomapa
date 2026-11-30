// Kvalita koupací vody: jeden parser a párování pro prostředníka functions/api/koupani.js (živě na Cloudflare)
// i pro nastroje/koupani_stahni.mjs (data zapečená při buildu do assets/doplnky/koupani.json pro jiný hosting).
// Zdroje: 1) celostátní přehled MZd koupaci-vody.cz, jeho ArcGIS (geoportal.mzcr.cz, KoupaciVody_View) dává polohu, datum
//            a stupeň 1–5 posledního odběru pro celé Česko; není to publikované API, jen backend té aplikace (CORS povoluje)
//         2) KHS Libereckého kraje (khslbc.cz, HTML bez CORS): k místům v Libereckém kraji teplotu vody a poznámku
//            (sinice, vodní květ, zákaz koupání); jiné KHS parser zatím nemá, tam zůstane datum a stupeň z MZd.
// Jsou to periodické odběry (v sezóně zhruba po týdnu), ne živé měření. Bez importů z Node, ať jde do Workers.
export const MZD = 'https://geoportal.mzcr.cz/server/rest/services/VerejneAplikace/KoupaciVody_View/MapServer/0/query';
export const KHS = 'https://www.khslbc.cz';
export const KHS_SEZNAM = `${KHS}/hygiena-obecna-a-komunalni/koupaci-sezona-seznam`;
export const MZD_WEB = 'https://www.koupaci-vody.cz/';
const UA = { 'user-agent': 'izomapa-koupani/1.0' };
const STUPNE = ['1', '2', '3', '4', '5'];

/** '24. 8. 2026' i '24.08.2026' -> '2026-08-24', jinak null */
export function datum(s) {
  const m = /^\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*$/.exec(s || '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 ? d.toISOString().slice(0, 10) : null;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–' };
const znak = (n) => (n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd');   // &#99999999; by jinak hodil RangeError
const unescape = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (c, e) => e[0] === '#'
  ? znak(parseInt(e.slice(1).replace(/^x/i, ''), /^#x/i.test(e) ? 16 : 10)) : ENT[e.toLowerCase()] ?? c);

/** prvky z ArcGIS (f=json, outSR=4326) -> [{nazev, lat, lon, datum, stupen, kraj}] */
export function mzdMista(features) {
  const out = [];
  for (const f of features || []) {
    const a = f?.attributes || {}, g = f?.geometry || {}, lat = Number(g.y), lon = Number(g.x);
    const nazev = String(a.title || '').trim().slice(0, 80), st = String(a.lastEvaluationResult ?? '');
    if (!nazev || !Number.isFinite(lat) || !Number.isFinite(lon) || g.y == null || g.x == null) continue;
    out.push({ nazev, lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, datum: datum(a.lastEvaluationDate),
      stupen: STUPNE.includes(st) ? +st : null, kraj: String(a.province || '') });
  }
  return out;
}

/** HTML seznamu KHS Liberec -> {slug: {nazev, odber}}; odber = nejnovější {datum, stupen, teplota, pozn} nebo null */
export function khsParse(t) {
  const out = {};
  for (const blok0 of String(t).split(/(?=<li><a href="\/koupaci-sezona\/)/)) {   // po <li>: místo bez odběru (Harcov) nesmí vzít cizí
    const m = /^<li><a href="\/koupaci-sezona\/([a-z0-9-]+)">([^<]+)<\/a>/.exec(blok0);
    if (!m) continue;
    const blok = blok0.split('</li>')[0], odbery = [];
    for (const [, ico, dat, txt0] of blok.matchAll(/water-(\d)\.webp"[^>]*>[\s\S]*?<div class="dat">([^<]*)<\/div><div class="txt">([^<]*)<\/div>/g)) {
      const d = datum(dat), txt = unescape(txt0).trim();
      if (!d) continue;
      const tm = /teplota vody\s*(\d+(?:,\d+)?)\s*°C/.exec(txt);
      const pozn = txt.replace(/^\s*teplota vody\s*\d+(?:,\d+)?\s*°C\s*,?\s*/, '').trim();
      odbery.push({ datum: d, stupen: STUPNE.includes(ico) ? +ico : null, teplota: tm ? +tm[1].replace(',', '.') : null, pozn: pozn.slice(0, 120) || null });
    }
    out[m[1]] = { nazev: unescape(m[2]).trim(), odber: odbery.reduce((a, o) => (!a || o.datum > a.datum ? o : a), null) };
  }
  return out;
}

const slova = (s) => new Set((s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) || []).filter((w) => w.length > 1));

/** podobnost názvů: Jaccard slov bez diakritiky; „Kluček“ × „Klůček“, „pláž hotelu Port“ × „pláž u hotelu Port“ nad 0,6, „Borný“ × „Doksy“ ne */
export function podobnost(x, y) {
  const a = slova(x), b = slova(y), spol = [...a].filter((w) => b.has(w)).length, vse = new Set([...a, ...b]).size;
  return vse ? spol / vse : 0;
}

/** místa MZd doplněná o teplotu a poznámku z KHS, když je odběr KHS aspoň tak čerstvý jako ten v MZd.
 *  Párování od nejpodobnější dvojice (ne v pořadí míst), každé místo KHS nejvýš k jednomu místu MZd, jen v Libereckém kraji. */
export function spoj(mista, khs) {
  const dvojice = [];
  mista.forEach((m, i) => {
    if (m.kraj && !m.kraj.includes('Libereck')) return;     // KHS Liberec jen pro svůj kraj
    for (const [slug, k] of Object.entries(khs || {})) { const s = podobnost(m.nazev, k.nazev); if (s >= 0.6) dvojice.push([s, i, slug]); }
  });
  const prirazeno = new Map(), pouzite = new Set();
  for (const [, i, slug] of dvojice.sort((a, b) => b[0] - a[0])) {
    if (prirazeno.has(i) || pouzite.has(slug)) continue;
    prirazeno.set(i, slug); pouzite.add(slug);
  }
  return mista.map((m, i) => {
    const r = { nazev: m.nazev, lat: m.lat, lon: m.lon, datum: m.datum, stupen: m.stupen, teplota: null, pozn: null, zdroj: 'mzd', url: MZD_WEB };
    const slug = prirazeno.get(i);
    if (!slug) return r;
    const o = khs[slug].odber;
    Object.assign(r, { url: `${KHS}/koupaci-sezona/${slug}`, zdroj: 'khs', nazev: khs[slug].nazev });
    if (o && (!m.datum || o.datum >= m.datum)) Object.assign(r, { datum: o.datum, stupen: o.stupen, teplota: o.teplota, pozn: o.pozn });
    return r;
  }).sort((a, b) => (a.nazev < b.nazev ? -1 : a.nazev > b.nazev ? 1 : 0));
}

export const mzdUrl = ([la0, la1, lo0, lo1]) => `${MZD}?${new URLSearchParams({ geometry: `${lo0},${la0},${lo1},${la1}`, geometryType: 'esriGeometryEnvelope',
  inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'title,lastEvaluationDate,lastEvaluationResult,province', f: 'json' })}`;

/** obě stažení a spojení; bbox = [lamin, lamax, lomin, lomax]. Výpadek KHS nevadí (zůstanou data MZd),
 *  výpadek MZd vrátí null. -> {stazeno (ISO čas), mista, chyba_khs: true, když KHS byla potřeba a nešla} */
export async function nacti(bbox, { fetchFn = fetch, timeout = 8000 } = {}) {
  const get = async (url, json) => {
    const r = await fetchFn(url, { headers: UA, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return json ? r.json() : r.text();
  };
  let mista;
  try {
    const d = await get(mzdUrl(bbox), true);
    if (d.error) throw new Error(JSON.stringify(d.error));
    mista = mzdMista(d.features);
  } catch { return null; }
  let khs = null, chyba = false;
  if (mista.some((m) => m.kraj.includes('Libereck'))) {
    try { khs = khsParse(await get(KHS_SEZNAM, false)); } catch { khs = null; }
    if (!khs || !Object.values(khs).some((k) => k.odber)) { khs = null; chyba = true; }   // žádný odběr = změněná stránka, jako výpadek
  }
  return { stazeno: new Date().toISOString(), mista: spoj(mista, khs), ...(chyba ? { chyba_khs: true } : {}) };
}
