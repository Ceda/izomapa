// Plavčík pro agenty: tahová verze minihry plavcik (pravidla z doplnky/plavcik, oddíl logika). Každý tah uběhnou 2 s:
// agent vidí plavce u pláže a jednomu z nich pomůže (kruh nebo člun topícímu, píšťalka na plavce za bójkami), nebo čeká.
// Topící se vydrží jen pár tahů, a když se jich topí víc naráz, rozhoduje pořadí.
import { stanoviste, novaHra, krok, zachran, HRANICE, KRUH } from './_gen/plavcik.mjs';
import { area as plocha } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'plavcik', NAZEV = 'Plavčík';
export const POPIS = 'Hlídáš pláž na jezeře. Každý tah uběhnou 2 s: zachraň topící se (kruh, dál člun) a vracej plavce zpoza bójek píšťalkou. Kdo nezachrání včas, končí.';
const TAH = 2, DT = 0.25, TAHU = 40;          // s na tah, krok simulace, nejvíc tahů v kole
const ENV = { night: 0, weather: 'clear', vitr: 0 };   // shortcut: agent hraje vždy za jasného dne, prohlížeč bere počasí ze stránky
const STRANY = ['východně', 'severovýchodně', 'severně', 'severozápadně', 'západně', 'jihozápadně', 'jižně', 'jihovýchodně'];

// plocha jako area v doplňku lode i s near (nejbližší bod obrysu), které hra potřebuje
function area(rings) {
  const A = plocha(rings);
  A.near = (x, y) => {
    let m = 1e9, out = [x, y];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)), qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(x - qx, y - qy);
      if (d < m) { m = d; out = [qx, qy]; }
    }
    return out;
  };
  return A;
}

// svět: pláže z doplňku lode se stanovištěm plavčíka (místo na pláži u vody nejblíž středu pláže)
export function svet(ov) {
  const L = ov?.doplnky?.lode?.data;
  if (!ov?.doplnky?.plavcik || !L?.voda?.length || !L.plaze?.length) return null;
  const c = ov.cam, w = (r) => r.map(([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky]);
  const V = area(L.voda.map(w)), jm = pojmenovani(ov), plaze = [];
  for (const P of L.plaze.filter((p) => p.q?.length >= 3)) {
    const q = w(P.q), A = area([q]), cx = q.reduce((a, p) => a + p[0], 0) / q.length, cy = q.reduce((a, p) => a + p[1], 0) / q.length;
    const st = stanoviste(A, V, cx, cy);
    if (st) plaze.push({ A, st, n: P.nazev || jm(cx, cy, 'pláž') });
  }
  return plaze.length ? { V, plaze } : null;
}
export const dostupna = (now) => (obdobi(now).season !== 'summer' ? 'plavčík hlídá jen v létě' : den(now) ? '' : 'pláž hlídá jen ve dne');

export function start(seed, now, W) {
  return { r: seed | 0, seed: seed | 0, p: W.plaze.length === 1 ? 0 : null, G: null, n: 0 };
}
// G.r je v doplňku uzavřená náhoda; sezení se ukládá jako data, proto ji před výpočtem napojíme na S.r a pak zase odpojíme
const sNahodou = (S, f) => { S.G.r = () => nahoda(S); try { return f(); } finally { delete S.G.r; } };
function kolo(S, W) {
  const P = W.plaze[S.p];
  S.G = novaHra(S.seed, P.A, W.V, P.st[0], P.st[1]); delete S.G.r;
}

export function zive(S, W) {
  if (S.p === null || !S.G || S.G.konec) return null;
  const [x, y] = W.plaze[S.p].st;
  return { hra: ID, x, y, smer: 0, v: 0 };
}

function popis(S, W) {
  const P = W.plaze[S.p], A = P.A, [px, py] = P.st, r = [], v = [];
  for (const [i, s] of S.G.plavci.entries()) {
    const d = Math.hypot(s.x - px, s.y - py), b = A.dist(s.x, s.y), kde = `${Math.round(d)} m od tebe ${STRANY[(Math.round(Math.atan2(s.y - py, s.x - px) / (Math.PI / 4)) + 8) % 8]}, ${Math.round(b)} m od břehu`;
    if (s.st === 'topi') {
      const zbyva = Math.max(0, s.lim - s.t);
      r.push(`${i + 1}: TOPÍ SE! ${kde}. Vydrží asi ${zbyva.toFixed(0)} s.`);
      v.push([`zachránit plavce ${i + 1} (${d > KRUH ? `člun, dál než ${KRUH} m` : 'hodit kruh'})`, `zachran/${i + 1}`]);
    } else if (s.st === 'ven') {
      r.push(`${i + 1}: ${s.za ? `je za bójkami už ${Math.round(s.t)} s, brzy mu dojdou síly` : 'plave od břehu k bójkám'}, ${kde}.`);
      v.push([`píšťalkou vrátit plavce ${i + 1}`, `zachran/${i + 1}`]);
    } else r.push(`${i + 1}: ${{ plave: 'plave v klidu', zachrana: 'záchrana na cestě', zpet: 'plave zpátky ke břehu' }[s.st]}, ${kde}.`);
  }
  v.push(['čekat a dívat se (2 s)', 'cekej'], ['skončit', 'konec']);
  return { r, v };
}
const souhrn = (G) => `Body ${G.body}, zachráněno ${G.zachr}, vráceno ${G.vrac}.`;

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se nehlídá: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    const uvod = `Jsi plavčík. Bójky jsou ${HRANICE} m od břehu. Každý tah uběhnou 2 s. Topícímu do ${KRUH} m hodíš kruh, dál pošleš člun (ten jede déle); rychlá záchrana dá víc bodů (100–150). Plavce za bójkami vrátíš píšťalkou (30 b., dokud k nim teprve plave, 10 b.), za bójkami mu po 12 s dojdou síly. Za tah stihneš jen jeden zásah. Hra končí, když někoho nezachráníš, nebo po ${TAHU} tazích.`;
    if (S.p === null) return { text: `${uvod}\n\nVyber si pláž:`, volby: W.plaze.slice(0, 8).map((p, k) => [`pláž ${p.n}`, `plaz/${k + 1}`]) };
    kolo(S, W);
    const o = popis(S, W);
    return { text: `${uvod}\n\nStojíš na pláži ${W.plaze[0].n}. Ve vodě:\n${o.r.join('\n')}`, volby: o.v };
  }
  if (prikaz === 'konec') return { text: `Předáváš službu. ${S.G ? souhrn(S.G) : ''}`, konec: true, skore: S.G?.body || 0 };
  if (S.p === null) {
    const k = +args[0] - 1;
    if (prikaz !== 'plaz' || !(k >= 0 && k < Math.min(8, W.plaze.length))) return { text: 'Taková pláž tu není.', volby: W.plaze.slice(0, 8).map((p, i) => [`pláž ${p.n}`, `plaz/${i + 1}`]) };
    S.p = k; kolo(S, W);
    const o = popis(S, W);
    return { text: `Stojíš na pláži ${W.plaze[k].n}. Ve vodě:\n${o.r.join('\n')}`, volby: o.v };
  }
  const G = S.G, txt = [], P = W.plaze[S.p];
  if (prikaz === 'zachran') {
    const z = zachran(G, +args[0] - 1, P.st[0], P.st[1]);
    txt.push(!z ? 'Tenhle plavec pomoc nepotřebuje, ztratil jsi chvilku.' : z.typ === 'pistalka' ? `Písk! Plavec ${args[0]} se otáčí ke břehu. +${z.body} b.` : z.typ === 'kruh' ? `Kruh letí ${Math.round(z.d)} m a plavec ${args[0]} se ho chytá. +${z.body} b.` : `Člun vyráží k plavci ${args[0]} (${Math.round(z.d)} m). +${z.body} b.`);
  } else if (prikaz === 'cekej') txt.push('Díváš se na vodu.');
  else { const o = popis(S, W); return { text: `To teď nejde.\n\n${o.r.join('\n')}`, volby: o.v }; }
  sNahodou(S, () => { for (let t = 0; t < TAH / DT && !G.konec; t++) krok(G, DT, ENV, P.A, W.V); });
  S.n++;
  if (G.konec) return { text: `${txt.join('\n')}\n\nNěkdo se topil a nikdo mu nepomohl. ${G.konec}\n${souhrn(G)}`, konec: true, skore: G.body };
  if (S.n >= TAHU) return { text: `${txt.join('\n')}\n\nSměna končí, všichni jsou v pořádku. ${souhrn(G)}`, konec: true, skore: G.body };
  const o = popis(S, W);
  return { text: `${txt.join('\n')}\nČas ${Math.round(G.t)} s. ${souhrn(G)}\n\nVe vodě:\n${o.r.join('\n')}`, volby: o.v };
}
