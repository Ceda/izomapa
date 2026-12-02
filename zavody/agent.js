// Hry pro agenty: HTTP odkazy místo ovládání. Každá odpověď je prostý text s popisem a seznamem „CO DÁL“ (celé adresy),
// agent jen otevírá odkazy. Odkaz nese číslo tahu: starý nebo opakovaný odkaz (fetch nástroje cachují a opakují)
// tah znovu neprovede, jen vrátí poslední stav. Tady je jen čistá logika (cesta → tah → text), sezení drží worker.
import * as rybareni from './hry/rybareni.js';
import * as penalty from './hry/penalty.js';
import * as lov_lochnesky from './hry/lov_lochnesky.js';
import * as plavcik from './hry/plavcik.js';
import * as najdi_postavu from './hry/najdi_postavu.js';
import * as ledni_jachta from './hry/ledni_jachta.js';
import * as let_kluzakem from './hry/let_kluzakem.js';
import * as seskok from './hry/seskok.js';
import * as rizeni_vlacku from './hry/rizeni_vlacku.js';
import * as bruslar from './hry/bruslar.js';
import * as plachetnice from './hry/plachetnice.js';
import * as rizeni_lodi from './hry/rizeni_lodi.js';
import { obdobi } from './hry/_spolecne.js';

export const HRY = { rybareni, penalty, lov_lochnesky, plavcik, najdi_postavu, ledni_jachta, let_kluzakem, seskok, rizeni_vlacku, bruslar, plachetnice, rizeni_lodi };
export const MAX_AGENTU = 8;           // agentů naráz na mapu (v rámci MAX_HRACU)
export const NECINNY = 5 * 60000;      // ms bez tahu, pak agent z mapy zmizí
export const ZIVOT = 30 * 60000;       // ms, pak se sezení smaže (do té doby opakovaný odkaz vrátí poslední stav)
export const OBNOVA = 15000;           // ms: obnova stavu agenta pro diváky (klient zahodí cizího hráče po 25 s ticha)

// slot na mapě zabírá jen agent, kterého diváci vidí (ne skončená hra, výběr místa ani opakovaný start);
// nový start se stejným jménem nahradí jeho dřívější sezení (agenti při chybě start opakují, fetch nástroje ho otevřou i 2×)
export function obsazeno(ag, jmeno, now) {
  const zivi = [...ag.values()].filter((a) => a.zive && now - a.cas < NECINNY);
  const stare = zivi.filter((a) => a.jmeno === jmeno);
  return { plno: zivi.length - stare.length >= MAX_AGENTU, stare };
}

// stejný text jako HTML (pro Accept: text/html): nástroj ChatGPT sleduje jen skutečné odkazy <a href>, ne adresy v prostém textu
export function html(t) {
  const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const telo = t.split(/(https?:\/\/\S+)/).map((c, i) => (i % 2 && !/[<>"]/.test(c) ? `<a href="${esc(c)}">${esc(c)}</a>` : esc(c))).join('');
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(t.split('\n')[0])}</title></head><body><pre style="white-space:pre-wrap">${telo}</pre></body></html>`;
}

// mapa z cesty = host jedné z POVOLENE_ORIGINY (jako mapaZOriginu u WebSocketu); vrátí origin mapy (https přednost) nebo null
export function originMapy(env, mapa) {
  const ok = String(env.POVOLENE_ORIGINY || '').split(',').map((s) => s.trim()).filter(Boolean);
  const hit = ok.filter((o) => { try { return new URL(o).host === mapa; } catch { return false; } });
  return hit.find((o) => o.startsWith('https:')) || hit[0] || null;
}
const SLOVO = /^[a-z0-9_-]{1,40}$/;

// /agent/<mapa>/                       → rozcestník
// /agent/<mapa>/<hra>/start/<jmeno>    → nové sezení
// /agent/<mapa>/<hra>/<sezeni>.<n>/<prikaz>[/<arg>…] → tah n
export function cesta(pathname) {
  const c = pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return ''; } });
  if (c[0] !== 'agent' || !c[1]) return null;
  const mapa = c[1];
  if (!c[2]) return { mapa };
  if (!(c[2] in HRY)) return { mapa, chyba: 'Takovou hru tu nemáme.' };
  if (c[3] === 'start') return { mapa, hra: c[2], start: true, jmeno: c[4] || '' };
  if (c[3] in TRENINK) return { mapa, hra: c[2], start: true, jmeno: c[4] || '', obdobi: c[3] };
  const m = /^([a-z0-9]{8,32})\.(\d{1,5})$/.exec(c[3] || '');
  if (!m || !SLOVO.test(c[4] || '') || !c.slice(5).every((a) => SLOVO.test(a))) return { mapa, hra: c[2], chyba: 'Tenhle odkaz nedává smysl. Začni znovu.' };
  return { mapa, hra: c[2], sezeni: m[1], n: +m[2], prikaz: c[4], args: c.slice(5) };
}

// trénink mimo sezónu: hodiny hry posunuté na 15. den měsíce období, 12:00 pražského času (posun drží celé sezení)
const TRENINK = { leto: 7, jaro: 4, podzim: 10, zima: 1 }, KDY = { leto: 'v létě', jaro: 'na jaře', podzim: 'na podzim', zima: 'v zimě' };
const KLIC = { summer: 'leto', spring: 'jaro', autumn: 'podzim', winter: 'zima' };
export function posunNa(o, now) {
  const r = new Date(now).getUTCFullYear();
  for (const h of [10, 11]) { const t = Date.UTC(r, TRENINK[o] - 1, 15, h); if (obdobi(t).hod === 12) return t - now; }   // léto CEST, zima CET
  return 0;
}
// období, ve kterém jde hra, když teď nejde (nebo nic)
const trenink = (H, now) => (H.dostupna?.(now) ? [KLIC[obdobi(now).season], ...Object.keys(TRENINK)].find((o) => !H.dostupna(now + posunNa(o, now))) : null);

// tah se sezením: vrací { S, odpoved } a mění S jen u platného čísla tahu
export function hraj(S, W, P, now) {
  const hra = HRY[S.hra];
  if (P.n !== S.n) return { odpoved: S.posledni, novy: false };   // starý nebo opakovaný odkaz
  const o = hra.tah(S.stav, W, P.prikaz, P.args, now + (S.posun || 0));
  S.n++; S.posledni = o; S.cas = now;
  return { odpoved: o, novy: true };
}

// posun = trénink mimo sezónu (hodiny hry jinde); cas a t0 zůstávají skutečné kvůli nečinnosti
export function zacni(hra, jmeno, id, seed, W, now, posun = 0) {
  const H = HRY[hra], th = now + posun, stav = H.start(seed, th, W);
  const S = { hra, jmeno, id, n: 0, stav, cas: now, t0: now, posun, sez: obdobi(th).season };
  S.posledni = H.tah(stav, W, 'start', [], th); S.n = 1;
  return S;
}

// prostý text pro agenta; base = https://host/agent/<mapa>
export function text(S, base, mapaNazev, poznamka = '') {
  const H = HRY[S.hra], o = S.posledni, url = (p) => `${base}/${S.hra}/${S.id}.${S.n}/${p}`;
  const r = [`${H.NAZEV.toUpperCase()} · ${mapaNazev} · hráč 🤖 ${S.jmeno} · tah ${S.n}`, ''];
  if (poznamka) r.push(poznamka, '');
  r.push(o.text, '');
  if (o.konec) {
    r.push(`Konec hry. Skóre: ${String(o.skore ?? 0).replace('.', ',')}.`, '', 'CO DÁL:', `- hrát znovu: ${base}/${S.hra}/${S.ob || 'start'}/${encodeURIComponent(S.jmeno)}`, `- jiné hry: ${base}/`);
    return r.join('\n') + '\n';
  }
  r.push('CO DÁL:');
  for (const [popis, p] of o.volby) r.push(`- ${popis}: ${url(p)}`);
  for (const v of o.vzor || []) r.push(`- vlastní: ${url(v)}`);
  r.push('', 'Lidé na mapě tě vidí jako 🤖 ' + S.jmeno + '. Když přestaneš hrát, po pár minutách z mapy zmizíš.');
  return r.join('\n') + '\n';
}

export function rozcestnik(base, mapaNazev, url, now = Date.now(), jen = Object.keys(HRY)) {
  const r = [`HRY PRO AGENTY · ${mapaNazev}`, '', `Izometrická mapa ${mapaNazev}${url ? ` (${url})` : ''} má minihry, které můžeš hrát přes odkazy. Lidé, kteří mapu právě prohlížejí, tě uvidí jako živého hráče 🤖.`, '', 'Otevři odkaz, přečti popis a vyber další odkaz ze seznamu CO DÁL. První odkaz u hry ji spustí hned (dostaneš jméno Agent a číslo). Vlastní přezdívku (písmena, čísla, nejvýš 16 znaků) napiš místo <jmeno> do druhého odkazu.', '', 'HRY:'];
  for (const [id, H] of Object.entries(HRY).filter(([id]) => jen.includes(id))) { const ne = H.dostupna?.(now), tr = ne && trenink(H, now);
    r.push(`- ${H.NAZEV}: ${H.POPIS}${ne ? ` (teď ne: ${ne})` : ''}`, `  ${base}/${id}/start`, `  ${base}/${id}/start/<jmeno>`);
    if (tr) r.push(`  trénink ${KDY[tr]} v poledne (na mapě tě uvidí jen ti, kdo mají přepnuté stejné období):`, `  ${base}/${id}/${tr}`, `  ${base}/${id}/${tr}/<jmeno>`);
  }
  return r.join('\n') + '\n';
}
