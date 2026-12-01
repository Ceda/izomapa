// Plachetnice pro agenty: tahová verze minihry plachetnice (pravidla z doplnky/plachetnice, oddíl logika). Regata kolem
// bójek se třemi soupeři na stejné lodi. Agent v tahu nastaví kurz (kompas), otěž 0–10 a dobu plavby; modul plave logikou
// doplňku po 0,1 s. Proti větru se musí křižovat a otěž držet podle úhlu k větru, kdo jede přímo, zůstane stát.
import { uhel, optOtez, LODE, naklon, pluj, lod, aiKrok, skore, uhelR, NOGO, trat } from './_gen/plachetnice.mjs';
import { area } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'plachetnice', NAZEV = 'Plachetnice';
export const POPIS = 'Regata plachetnic kolem čtyř bójek na jezeře proti třem soupeřům: v každém tahu nastavíš kurz, otěž a dobu plavby, proti větru musíš křižovat.';
const DT = 0.1, TAHU = 60, MAXS = 30;
// shortcut: soupeři jako v doplňku (dovednost d a fáze chyby f, plugin je má mimo oddíl logika); parníky agent nepotká
// (jejich polohu počítá doplněk lode v prohlížeči), srážky se soupeři taky ne
const SOUPERI = [{ d: 0.03, f: 0 }, { d: 0.07, f: 2.1 }, { d: 0.12, f: 4.2 }];
const TYPY = Object.keys(LODE);
const ODKUD = ['severu', 'severovýchodu', 'východu', 'jihovýchodu', 'jihu', 'jihozápadu', 'západu', 'severozápadu'];
const kompas = (h) => ((Math.round(90 - h * 180 / Math.PI) % 360) + 360) % 360;   // směr ve světě (rad, x na východ) → kompas °
const zKompasu = (c) => (90 - c) * Math.PI / 180;
const odkud = (c) => ODKUD[Math.round(c / 45) % 8];
const st = (c) => String(c).padStart(3, '0') + '°';
const m1 = (v) => v.toFixed(1).replace('.', ',');

export function svet(ov) {
  const voda = ov?.doplnky?.lode?.data?.voda;
  if (!ov?.doplnky?.plachetnice || !voda?.length) return null;
  const c = ov.cam, V = area(voda.map((r) => r.map(([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky])));
  const T = trat(V, 4, 40, 220, 20);   // stejná trať jako v prohlížeči
  return T?.boje.length ? { V, T, jm: pojmenovani(ov) } : null;
}
// shortcut: prohlížeč hlídá i déšť, sníh a mlhu; agent má vždy jasno
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě je jezero zamrzlé, plachetnice jezdí od jara do podzimu' : den(now) ? '' : 'závodí se jen ve dne');

export function start(seed, now, W) {
  const S = { r: seed | 0, typ: null, n: 0, konec: false };
  // vítr agent nemá skutečný: směr a síla ze seedu (síla 1 ≈ 3 m/s jako v doplňku), uložené v sezení
  S.od = Math.round(nahoda(S) * 36) * 10 % 360; S.ws = 0.8 + Math.round(nahoda(S) * 6) / 10;
  const up = zKompasu(S.od); S.WD = [-Math.cos(up), -Math.sin(up)];
  return S;
}

function novy(S, W, typ) {
  const T = W.T, WD = S.WD, h = Math.atan2(WD[1], WD[0]) + Math.PI / 2, p = [-WD[1], WD[0]];
  Object.assign(S, { typ, x: T.start[0], y: T.start[1], h, vx: 0, vy: 0, otez: 0.5, i: 0, t: 0, nak: 0, prev: null, cas: null, ai: [] });
  for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {   // soupeři na startovní čáře kolmo na vítr po 8 m (jako souperi() v doplňku)
    const x = T.start[0] + p[0] * 8 * k, y = T.start[1] + p[1] * 8 * k, c = SOUPERI[S.ai.length];
    if (W.V.inside(x, y) && W.V.dist(x, y) >= 8) S.ai.push(lod(x, y, h, c.d, c.f));
    if (S.ai.length === SOUPERI.length) break;
  }
}

export function zive(S) {
  if (!S.typ || S.cas != null || S.konec) return null;
  return { hra: ID, x: S.x, y: S.y, smer: S.h, v: 0, extra: { t: S.typ, h: Math.round(S.h * 5) / 5, o: Math.round(S.otez * 4) / 4, p: S.prev ? 1 : 0 } };
}

// jeden krok hráče (port funkce krok z doplňku bez kreslení a parníků): kormidlo na kurz k jako aiKrok, otěž 0,6/s k cíli;
// vrátí událost, která tah ukončí ('' = plave dál)
function krok(S, W, k, ot) {
  const B = LODE[S.typ];
  S.otez += Math.max(-0.6 * DT, Math.min(0.6 * DT, ot - S.otez)); S.t += DT;
  if (S.prev) {                                       // převržená: stojí; otěž pod 0,3 a 2 s vydržet = narovná se
    S.vx *= Math.exp(-2 * DT); S.vy *= Math.exp(-2 * DT);
    S.prev.t = S.otez < 0.3 ? S.prev.t + DT : 0;
    if (S.prev.t > 2) { S.prev = null; S.nak = 0; return 'Loď je zase na kýlu, pluj dál.'; }
    return '';
  }
  const sp = Math.hypot(S.vx, S.vy);
  const [a] = pluj(S, B, S.WD, S.ws, Math.max(-1, Math.min(1, uhelR(k - S.h) * 2)), DT);
  S.nak = naklon(S.ws, a, S.otez) > B.prevrh ? S.nak + DT : Math.max(0, S.nak - DT);
  if (S.nak > 1.2) { S.prev = { t: 0 }; S.vx = S.vy = 0; return 'PŘEVRHL ses! Moc přitažená plachta v silném větru. Povol plachtu pod 3 a chvíli vydrž, loď se narovná.'; }
  const nx = S.x + S.vx * DT, ny = S.y + S.vy * DT;
  if (!W.V.inside(nx, ny) || W.V.dist(nx, ny) < 3) { S.vx = S.vy = 0; if (sp > 0.3) return 'Najel jsi na břeh a stojíš. Otoč se na volnou vodu.'; }
  else { S.x = nx; S.y = ny; }
  const T = W.T, tg = S.i < T.boje.length ? T.boje[S.i] : T.start;
  if (Math.hypot(tg[0] - S.x, tg[1] - S.y) < 10) {
    if (S.i < T.boje.length) { S.i++; return `Bójka ${S.i} objetá ✓`; }
    S.cas = S.t; return 'CÍL!';
  }
  return '';
}

const volna = (W, x, y, h) => { let d = 0; while (d < 300 && W.V.inside(x + Math.cos(h) * (d + 5), y + Math.sin(h) * (d + 5)) && W.V.dist(x + Math.cos(h) * (d + 5), y + Math.sin(h) * (d + 5)) >= 3) d += 5; return d; };
const poradi = (S, W) => 1 + S.ai.filter((o) => skore(o, W.T) > skore(S, W.T)).length;
// skóre: dojetý závod 2000 − čas v s (nejméně 100, víc než nedojetý), jinak 20 za bójku a podíl úseku k další (nejvýš 99)
function body(S, W) {
  if (S.cas != null) return Math.max(100, Math.round(2000 - S.cas));
  const T = W.T, tg = S.i < T.boje.length ? T.boje[S.i] : T.start, z = S.i ? T.boje[S.i - 1] : T.start;
  const L = Math.hypot(tg[0] - z[0], tg[1] - z[1]) || 1, d = Math.hypot(tg[0] - S.x, tg[1] - S.y);
  return Math.min(99, Math.round(20 * S.i + 20 * Math.max(0, 1 - d / L)));
}

function stav(S, W) {
  const T = W.T, tg = S.i < T.boje.length ? T.boje[S.i] : T.start, a = uhel(S.h, S.WD), sp = Math.hypot(S.vx, S.vy), opt = optOtez(a);
  const bt = Math.atan2(tg[1] - S.y, tg[0] - S.x), up = zKompasu(S.od), ab = Math.abs(uhelR(bt - up)) * 180 / Math.PI;
  const pl = S.prev ? 'převržená' : a < NOGO ? 'třepotá, jsi v mrtvém úhlu' : S.otez < opt - 0.1 ? 'přitáhni' : S.otez > opt + 0.1 ? 'povol' : 'dobře';
  const cil = S.i < T.boje.length ? `Bójka ${S.i + 1}/${T.boje.length}` : 'Cíl (start)';
  return [`Čas ${Math.round(S.t)} s, tah ${S.n}/${TAHU}. ${poradi(S, W)}. místo z ${S.ai.length + 1}.`,
    `Loď: kurz ${st(kompas(S.h))}, rychlost ${m1(sp)} m/s, otěž ${Math.round(S.otez * 10)}/10, úhel k větru ${Math.round(a * 180 / Math.PI)}°, plachta: ${pl}.`,
    `${cil}: kurz ${st(kompas(bt))}, ${Math.round(Math.hypot(tg[0] - S.x, tg[1] - S.y))} m, ${Math.round(ab)}° od větru${ab < 46 ? ' (v mrtvém úhlu, přímo to nepojede, křižuj)' : ''}.`,
    `Volná voda ve směru kurzu ${volna(W, S.x, S.y, S.h)}${volna(W, S.x, S.y, S.h) >= 300 ? '+' : ''} m.`].join('\n');
}

function volby(S, W) {
  const T = W.T, tg = S.i < T.boje.length ? T.boje[S.i] : T.start, bt = kompas(Math.atan2(tg[1] - S.y, tg[0] - S.x));
  return { volby: [[`přímo na ${S.i < T.boje.length ? `bójku ${S.i + 1}` : 'cíl'} (kurz ${bt}°, otěž 5, 15 s)`, `jed/${bt}/5/15`],
    [`křižovat vpravo od větru (kurz ${(S.od + 70) % 360}°, otěž 5, 15 s)`, `jed/${(S.od + 70) % 360}/5/15`],
    [`křižovat vlevo od větru (kurz ${(S.od + 290) % 360}°, otěž 5, 15 s)`, `jed/${(S.od + 290) % 360}/5/15`], ['vzdát', 'konec']],
  vzor: ['jed/<kurz 0–359°>/<otěž 0–10>/<sekund 2–30>'] };
}
const lodVolby = () => TYPY.map((t) => [`${LODE[t].nazev}: ${LODE[t].popis}`, `lod/${t}`]);

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se nezávodí: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    return { text: `Regata plachetnic na jezeře (start ${W.jm(W.T.start[0], W.T.start[1], 'uprostřed jezera')}). Objeď ${W.T.boje.length} bójky v pořadí (projet do 10 m) a vrať se na start. Se stejnou lodí jedou tři soupeři.
Vítr fouká od ${odkud(S.od)} (${st(S.od)}), ${m1(S.ws * 3)} m/s. Kurzy jsou kompasové: 0° sever, 90° východ.
Pravidla: do 46° od směru, odkud fouká vítr, loď nepluje (mrtvý úhel), proti větru se křižuje cikcak kurzem asi 60–75° od větru. Nejrychlejší je napříč větru až mírně po větru. Otěž 0 = plachta povolená, 10 = přitažená; nejlepší je asi 9 na ostro (45°), 6 napříč (90°), 2 po větru (150° a víc). Otěž se přestavuje rychlostí 6 dílků za sekundu. Loď nebrzdí. Laser se v silném větru s přitaženou plachtou převrhne. Tah skončí dřív, když objedeš bójku, najedeš na břeh nebo se převrhneš.
Skóre: v cíli 2000 minus čas v sekundách, jinak 20 za každou bójku. Nejvýš ${TAHU} tahů.

Vyber loď:`, volby: lodVolby() };
  }
  if (prikaz === 'konec') { S.konec = true; return { text: `Stahuješ plachtu a vzdáváš.${S.typ ? ` Objeto bójek: ${S.i}.` : ''}`, konec: true, skore: S.typ ? body(S, W) : 0 }; }
  if (!S.typ) {
    if (prikaz !== 'lod' || !TYPY.includes(args[0])) return { text: 'Taková loď tu není. Vyber si:', volby: lodVolby() };
    novy(S, W, args[0]);
    return { text: `Sedíš v lodi ${LODE[args[0]].nazev} na startu, soupeři vedle tebe. Vítr od ${odkud(S.od)} (${st(S.od)}).\n\n${stav(S, W)}`, ...volby(S, W) };
  }
  const ok = (a, lo, hi) => /^\d{1,3}$/.test(a || '') && +a >= lo && +a <= hi;
  if (prikaz !== 'jed' || !ok(args[0], 0, 359) || !ok(args[1], 0, 10) || !ok(args[2], 2, MAXS)) {
    return { text: `To teď nejde. Tah je jed/<kurz 0–359>/<otěž 0–10>/<sekund 2–${MAXS}>, celá čísla.\n\n${stav(S, W)}`, ...volby(S, W) };
  }
  const k = zKompasu(+args[0]), ot = +args[1] / 10, x0 = S.x, y0 = S.y, t0 = S.t;
  let ev = '';
  for (let j = 0; j < Math.round(+args[2] / DT) && !ev; j++) {
    ev = krok(S, W, k, ot);
    // shortcut: liché o.zs = uvízlý soupeř jede přes start, ne objizdka() (mřížka přes celé jezero, ~0,5 s CPU na volání ve workeru)
    for (const o of S.ai) { o.zs |= 1; aiKrok(o, LODE[S.typ], S.WD, S.ws, W.V, W.T, DT); }
  }
  S.n++;
  const txt = [`Pluješ ${m1(S.t - t0)} s, ujeto ${Math.round(Math.hypot(S.x - x0, S.y - y0))} m vzdušnou čarou.${ev ? ` ${ev}` : ''}`];
  if (S.cas != null) {
    const m = 1 + S.ai.filter((o) => o.cas != null && o.cas < S.cas).length;
    txt.push(`Dojel jsi za ${Math.round(S.cas)} s, ${m}. místo z ${S.ai.length + 1}.`);
    return { text: txt.join('\n'), konec: true, skore: body(S, W) };
  }
  if (S.n >= TAHU) { S.konec = true; txt.push(`Došly tahy, závod končí bez cíle. Objeto bójek: ${S.i}.`); return { text: txt.join('\n'), konec: true, skore: body(S, W) }; }
  return { text: `${txt.join('\n')}\n\n${stav(S, W)}`, ...volby(S, W) };
}
