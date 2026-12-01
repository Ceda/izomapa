// Bruslař pro agenty: tahová verze minihry bruslar (jízda, figury a praskání ledu z doplnky/bruslar, oddíl logika). Agent
// v tahu zvolí manévr (jízda směrem, kruh, piruety, skok, brzda), modul ho odsimuluje po 0,05 s a popíše, kde bruslař je.
// Body: 1 za metr, kruh 15, osmička (kruh na druhou stranu do 10 s) 40, piruet 10, skok 5. Hlouček (aspoň 4 lidé do 8 m)
// prolomí led za 2 s; když začne praskat, tah se přeruší, ať agent stihne odjet. Propadnutí = konec.
import { DAV_N, PROPAD_T, KRUH, lidi, praska, propad, startBod, krok } from './_gen/bruslar.mjs';
import { area as plocha } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'bruslar', NAZEV = 'Bruslař';
export const POPIS = 'Bruslíš po zamrzlém jezeře: body za ujetou dráhu a figury (kruh, osmička, piruet), ale v hloučku lidí led praskne.';
const BOD = { 'kruh+': 15, 'kruh-': 15, osmicka: 40, piruet: 10, skok: 5 };   // jako v doplňku
const DT = 0.05, TAHU = 40, JED_MAX = 6, PIR_MAX = 3;
const STRANY = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
const SLOVA = ['severně', 'severovýchodně', 'východně', 'jihovýchodně', 'jižně', 'jihozápadně', 'západně', 'severozápadně'];
// kompas (0 = sever, 90 = východ) ↔ úhel ve světě (x východ, y sever)
const kompas = (h) => ((Math.round(90 - h * 180 / Math.PI) % 360) + 360) % 360;
const uhel = (st) => (90 - st) * Math.PI / 180;
const strana = (dx, dy) => SLOVA[Math.round(kompas(Math.atan2(dy, dx)) / 45) % 8];

// plocha s near (nejbližší bod obrysu), krok() ji potřebuje pro odraz od břehu (jako plavcik.js)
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

// svět: led = voda z doplňku lode, skupiny bruslařů z lode.zima.bruslari (domov, poloměr, počet)
export function svet(ov) {
  const L = ov?.doplnky?.lode?.data;
  if (!ov?.doplnky?.bruslar || !L?.voda?.length) return null;
  const c = ov.cam, w = ([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky];
  const V = area(L.voda.map((r) => r.map(w)));
  const sk = (L.zima?.bruslari || []).filter((P) => P.q).map((P) => ({ h: w(P.q), R: P.radius ?? 140, n: P.pocet ?? 12, nazev: P.nazev || '' }));
  return { V, sk, jm: pojmenovani(ov) };
}
export const dostupna = (now) => (obdobi(now).season !== 'winter' ? 'bruslí se jen v zimě na zamrzlém jezeře' : den(now) ? '' : 'na led se chodí jen ve dne');

// bruslaři z doplňku lode jezdí od bodu k bodu kolem domova skupiny a chvíli stojí; prohlížeč je losuje přes Math.random,
// tady ze seedu sezení, ať je partie opakovatelná
function bod(S, W, g, x, y) {
  const G = W.sk[g];
  for (let k = 0; k < 20; k++) {
    const a = nahoda(S) * KRUH, r = G.R * Math.sqrt(nahoda(S)), px = G.h[0] + Math.cos(a) * r, py = G.h[1] + Math.sin(a) * r;
    if (W.V.inside(px, py) && W.V.dist(px, py) >= 8) return [px, py];
  }
  return [x, y];
}
// shortcut: přímo k cíli bez kontroly břehu mezi body (prohlížeč ji má); u členitého břehu by bruslař přejel kus pevniny
function pohni(S, W, dt) {
  for (const b of S.br) {
    if (b.wait > 0) { b.wait -= dt; continue; }
    const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy), s = b.v * dt;
    if (d <= s) { b.x = b.tx; b.y = b.ty; b.wait = 1 + nahoda(S) * 6; [b.tx, b.ty] = bod(S, W, b.g, b.x, b.y); } else { b.x += dx / d * s; b.y += dy / d * s; }
  }
}

export function start(seed, now, W) {
  const S = { r: seed | 0, br: [], t: 0, n: 0, bonus: 0, posl: null, fig: {}, konec: false };
  W.sk.forEach((G, g) => {
    for (let k = 0; k < G.n; k++) {
      const [x, y] = bod(S, W, g, G.h[0], G.h[1]);
      if (!W.V.inside(x, y)) continue;
      const [tx, ty] = bod(S, W, g, x, y);
      S.br.push({ kind: 'br', g, x, y, tx, ty, v: 2 + nahoda(S) * 2.5, wait: nahoda(S) * 8 });
    }
  });
  // start jako v prohlížeči: u domova první skupiny (jinak uprostřed jezera), aspoň 20 m od břehu, ne v hloučku
  const c = W.sk[0]?.h || [(W.V.box[0] + W.V.box[2]) / 2, (W.V.box[1] + W.V.box[3]) / 2];
  const p = startBod(W.V, c[0], c[1], 20, (x, y) => lidi(S.br, x, y) < DAV_N - 1);
  S.b = p ? { x: p[0], y: p[1], h: Math.PI / 2, v: 0, oto: 0, rovne: 0, drah: 0, skok: 0, tl: 0 } : null;
  return S;
}

export function zive(S) {
  if (!S.b || S.konec) return null;
  return { hra: ID, x: S.b.x, y: S.b.y, smer: S.b.h, v: S.b.v };
}

const pridej = (S, f) => { S.fig[f] = (S.fig[f] || 0) + 1; };
const body = (S) => Math.round(S.b.drah) + S.bonus;
// volný led v 8 směrech: kolik metrů do břehu (po 2 m, nejvýš 100)
function volno(W, b) {
  return STRANY.map((_, i) => {
    const a = uhel(i * 45); let d = 0;
    while (d < 100 && W.V.inside(b.x + Math.cos(a) * (d + 2), b.y + Math.sin(a) * (d + 2)) && W.V.dist(b.x + Math.cos(a) * (d + 2), b.y + Math.sin(a) * (d + 2)) >= 2) d += 2;
    return d;
  });
}

function popis(S, W) {
  const b = S.b, r = [], q = W.V.near(b.x, b.y), db = Math.hypot(q[0] - b.x, q[1] - b.y);
  r.push(`Jsi na ledu ${W.jm(b.x, b.y, 'na otevřeném jezeře')}. Jedeš ${Math.round(b.v * 3.6)} km/h směrem ${kompas(b.h)}°.`);
  r.push(`Břeh: ${Math.round(db)} m ${strana(q[0] - b.x, q[1] - b.y)}${db < 10 ? ' – POZOR, blízko!' : ''}. Volný led (m): ${volno(W, b).map((d, i) => `${STRANY[i]} ${d}${d >= 100 ? '+' : ''}`).join(', ')}.`);
  const kolem = S.br.map((o) => [Math.hypot(o.x - b.x, o.y - b.y), o]).filter(([d]) => d <= 25).sort((x, y) => x[0] - y[0]);
  const n = lidi(S.br, b.x, b.y);
  r.push(kolem.length ? `Bruslaři do 25 m: ${kolem.length}, do 8 m: ${n - 1}. Nejbližší: ${kolem.slice(0, 3).map(([d, o]) => `${Math.round(d)} m ${strana(o.x - b.x, o.y - b.y)}`).join(', ')}.` : 'Do 25 m kolem tebe nikdo není.');
  if (n >= DAV_N) r.push(`LED PRASKÁ! Do 8 m je vás ${n}. Za ${Math.max(0, PROPAD_T - b.tl).toFixed(1).replace('.', ',')} s se propadneš – odjeď od lidí.`);
  else if (b.tl > 0) r.push('Led ještě dosedá, chvíli se nezdržuj u lidí.');
  r.push(`Body ${body(S)} (ujeto ${Math.round(b.drah)} m${Object.keys(S.fig).length ? `, figury: ${Object.entries(S.fig).map(([f, k]) => `${k}× ${f}`).join(', ')}` : ''}). Tah ${S.n}/${TAHU}.`);
  return r.join('\n');
}
// nejlepší směr útěku: nejvíc volného ledu, za každého bruslaře do 25 m v tom směru (±45°) 30 m méně
function nejSmer(S, W) {
  const b = S.b, v = volno(W, b).map((d, i) => d - 30 * S.br.filter((o) => {
    const d0 = Math.hypot(o.x - b.x, o.y - b.y), u = Math.abs(((kompas(Math.atan2(o.y - b.y, o.x - b.x)) - i * 45) % 360 + 540) % 360 - 180);
    return d0 <= 25 && u <= 45;
  }).length);
  return v.indexOf(Math.max(...v)) * 45;
}
function volby(S, W) {
  const nej = nejSmer(S, W);
  return [[`rozjet se ${nej}° (nejvíc volného ledu a nejméně lidí) na 4 s`, `jed/${nej}/4`], ['kruh doleva (15 b.; pak kruh doprava do 10 s = osmička +40 b.)', 'kruh/vlevo'],
    ['kruh doprava', 'kruh/vpravo'], ['zastavit a 3 piruety (po 10 b.)', 'piruet/3'], ['skok (5 b., jen v jízdě)', 'skok'], ['skončit', 'konec']];
}
const VZOR = ['jed/<směr 0–359, 0 = sever, 90 = východ>/<sekundy 1–6>', 'piruet/<1–3>', 'brzdi'];

// simulace jednoho manévru: k(b, t) = klávesy v čase t, hotovo(fig, t) = konec manévru
function jizda(S, W, k, hotovo, tmax, txt) {
  const b = S.b, praskalo = lidi(S.br, b.x, b.y) >= DAV_N;
  let narazy = 0;
  for (let t = 0; t < tmax; t += DT) {
    pohni(S, W, DT);
    if (b.skok) b.skok = Math.max(0, b.skok - DT);
    const fig = krok(b, k(b, t), DT, W.V);
    S.t += DT;
    if (fig === 'breh') narazy++;
    else if (fig === 'piruet') { S.bonus += BOD.piruet; pridej(S, 'piruet'); }
    else if (fig) {   // kruh; po kruhu na druhou stranu do 10 s je to osmička
      if (S.posl && S.posl.f !== fig && S.t - S.posl.t < 10) { S.bonus += BOD.osmicka; pridej(S, 'osmička'); txt.push(`Osmička! +${BOD.osmicka} b.`); S.posl = null; } else { S.bonus += BOD[fig]; pridej(S, 'kruh'); txt.push(`Kruh 360° +${BOD[fig]} b.`); S.posl = { f: fig, t: S.t }; }
    }
    const n = lidi(S.br, b.x, b.y);
    b.tl = praska(b.tl, n, DT);
    if (propad(b.tl)) { S.konec = true; break; }
    if (hotovo(fig, t)) break;
    if (n >= DAV_N && !praskalo) { txt.push('Pod bruslemi to zapraskalo, zastavuješ manévr!'); break; }   // agent nereaguje v reálném čase, dostane slovo
  }
  if (narazy) txt.push(`Narazil jsi na břeh${narazy > 1 ? ` (${narazy}×)` : ''}, odrazil ses zpátky a ztratil rychlost.`);
}

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se bruslit nedá: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    if (!S.b) return { text: 'Na jezeře této mapy není kde bruslit.', konec: true, skore: 0 };
    return { text: `Stojíš na zamrzlém jezeře v bruslích. Body: 1 za každý ujetý metr, kruh 360° 15 b., kruh na druhou stranu do 10 s po prvním = osmička 40 b., piruet na místě 10 b., skok 5 b. Pozor: když je do 8 m od tebe aspoň ${DAV_N} lidí (i s tebou), led praská a za ${PROPAD_T} s se propadneš (konec hry). Když začne praskat, manévr se přeruší, ať stihneš odjet. U břehu se odrazíš a ztratíš rychlost. Hra má ${TAHU} tahů.\n\nPříkazy: jed/<směr>/<s> (odrážíš se a zatáčíš na směr ve stupních, 0 = sever, 90 = východ, 1–6 s), kruh/vlevo nebo kruh/vpravo (jeden kruh, asi 4 s), piruet/<1–3> (zastavíš a točíš se), skok, brzdi (zastavíš).\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  }
  const b = S.b;
  if (prikaz === 'konec') return { text: `Sundáváš brusle. Body ${b ? body(S) : 0}.`, konec: true, skore: b ? body(S) : 0 };
  if (!b || S.konec) return { text: 'Hra už skončila.', konec: true, skore: b ? body(S) : 0 };
  const txt = [], cislo = (i, a, z) => { const x = +args[i]; return Number.isInteger(x) && x >= a && x <= z ? x : null; };
  if (prikaz === 'jed' && cislo(0, 0, 359) !== null && cislo(1, 1, JED_MAX) !== null) {
    const cil = uhel(+args[0]);
    jizda(S, W, (s) => { const d = Math.atan2(Math.sin(cil - s.h), Math.cos(cil - s.h)); return { up: true, left: d > 0.08, right: d < -0.08 }; }, () => false, +args[1], txt);
    txt.unshift(`Odrážíš se směrem ${args[0]}°.`);
  } else if (prikaz === 'kruh' && (args[0] === 'vlevo' || args[0] === 'vpravo')) {
    const l = args[0] === 'vlevo';
    jizda(S, W, (s) => ({ up: s.v < 4, left: l, right: !l }), (f) => f === 'kruh+' || f === 'kruh-', 12, txt);
    txt.unshift(`Kroužíš ${l ? 'doleva' : 'doprava'}.`);
  } else if (prikaz === 'piruet' && cislo(0, 1, PIR_MAX) !== null) {
    const chci = +args[0], pred = S.fig.piruet || 0;
    jizda(S, W, (s) => ({ down: s.v >= 1.5, action: s.v < 1.5 }), () => S.fig.piruet - pred >= chci, 8, txt);
    const n = (S.fig.piruet || 0) - pred;
    txt.unshift(n ? `Brzdíš a točíš ${n === 1 ? 'piruet' : `${n} piruety`}: +${n * BOD.piruet} b.` : 'Piruet nestihneš.');
  } else if (prikaz === 'skok') {
    if (b.v < 1.5) txt.push('Na skok se musíš rozjet.');
    else { b.skok = 0.6; S.bonus += BOD.skok; pridej(S, 'skok'); txt.push(`Skok! +${BOD.skok} b.`); jizda(S, W, () => ({}), () => false, 1, txt); }
  } else if (prikaz === 'brzdi') {
    jizda(S, W, () => ({ down: true }), (f, t) => t >= 0.5 && S.b.v === 0, 3, txt);
    txt.unshift('Brzdíš bruslemi napříč.');
  } else return { text: `Takový příkaz neznám.\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  S.n++;
  if (S.konec) return { text: `${txt.join('\n')}\n\nKřup! Led se pod hloučkem prolomil a propadl ses do ledové vody. Na ledu se nedrž v hloučku. Body ${body(S)}.`, konec: true, skore: body(S) };
  if (S.n >= TAHU) { S.konec = true; return { text: `${txt.join('\n')}\n\nČas vypršel, sundáváš brusle. Ujeto ${Math.round(b.drah)} m, body ${body(S)}.`, konec: true, skore: body(S) }; }
  return { text: `${txt.join('\n')}\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
}
