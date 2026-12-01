// Řídit parník pro agenty: tahová verze minihry rizeni_lodi (fyzika a body z doplnky/rizeni_lodi, oddíl logika). Agent je
// kapitán prvního parníku z doplňku lode a vozí cestující mezi zastávkami linky. V tahu nastaví kurz a plyn a nechá loď
// několik sekund plout (kormidelník drží kurz); tah skončí dřív, když se něco stane (břeh, mělčina, Lochneska, nástup, výstup).
// Dovednost: plout kolem mysů po trase linky, včas zpomalit a zastavit u mola a uhnout Lochnesce.
import { plavba, uMola, novyUkol, zaDojezd, lidi, odOsy, spolkne, naBrehu, VMAX, PLYN, PLYN_TXT } from './_gen/rizeni_lodi.mjs';
import { area } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'rizeni_lodi', NAZEV = 'Řídit parník';
export const POPIS = 'Jsi kapitán výletního parníku a vozíš cestující mezi zastávkami linky. V každém tahu nastavíš kurz, plyn a dobu plavby; pozor na břeh, pláže a Lochnesku.';
const DT = 0.1, TAHU = 200, SMENA = 20 * 60, GULP = 8, NEP = 26, ZONA = 30;   // s; GULP, NEP a ZONA jako v doplňku
const PLYNY = { zpet: 0, stop: 1, pomalu: 2, pul: 3, plno: 4 };
const SLOVA = Object.keys(PLYNY);
// jako TYP v doplnky/lode (parník bez "delka")
const TYP = { maly: { delka: 16, sirka: 4 }, velky: { delka: 30, sirka: 6.4 } };
// shortcut: nástup a výstup trvá pevně 2 s + 0,5 s na člověka; v prohlížeči podle chůze po lávce (podobně dlouho)
const PRESTUP = (n) => 2 + 0.5 * n;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const kurz = (h) => ((Math.round(90 - h * 180 / Math.PI) % 360) + 360) % 360;   // matematický úhel → kompas (0 sever, 90 východ)
const uhel = (k) => (90 - k) * Math.PI / 180;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const kmh = (v) => Math.round(Math.abs(v) * 3.6);

// paprsek z (x, y) směrem a: vzdálenost k prvnímu průsečíku s obrysem vody (břeh nebo ostrov), nejvýš max
function paprsek(E, x, y, a, max) {
  const dx = Math.cos(a), dy = Math.sin(a); let m = max;
  for (const [[ax, ay], [bx, by]] of E) {
    const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((ax - x) * ey - (ay - y) * ex) / den, u = ((ax - x) * dy - (ay - y) * dx) / den;
    if (t >= 0 && t < m && u >= 0 && u <= 1) m = t;
  }
  return m;
}

export function svet(ov) {
  const L = ov?.doplnky?.lode?.data;
  if (!ov?.doplnky?.rizeni_lodi || !L?.voda?.length) return null;
  const P = (L.parniky || []).find((p) => p.trasa?.length >= 2 || p.kotviste?.length === 2);   // jako ships[0] v doplňku lode
  if (!(P?.trasa?.length >= 2) || !(P.zastavky?.length >= 2)) return null;                    // bez zastávek nejsou úkoly
  const c = ov.cam, w = ([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky];
  const rings = L.voda.map((r) => r.map(w)), V = area(rings), E = [];
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) E.push([r[j], r[i]]);
  const T = P.delka ? P : { ...(TYP[P.typ] || TYP.maly), ...P }, len = T.delka, sir = T.sirka ?? len * 0.2;
  const tr = P.trasa.map(w), kruh = Math.hypot(tr[0][0] - tr.at(-1)[0], tr[0][1] - tr.at(-1)[1]) < 30;   // uzavřená trasa jako v lode
  if (kruh && tr.length > 2) tr.pop();
  const blizko = (m) => tr.reduce((b, p, k) => (Math.hypot(p[0] - m[0], p[1] - m[1]) < Math.hypot(tr[b][0] - m[0], tr[b][1] - m[1]) ? k : b), 0);
  const cile = P.zastavky.map((q, k) => { const i = blizko(w(q)); return { nazev: P.nazvy_zastavek?.[k] || `zastávka ${k + 1}`, x: tr[i][0], y: tr[i][1], k: i }; });
  // molo u břehu: lodí se k němu dá přirazit jen bokem (přídí by najela na břeh dřív, než je střed lodi do 10 m). Agent mapu
  // nevidí, proto mu dáme stání A (kousek od břehu) a nájezdy B 35 m vedle po směru břehu a 20 m dál na vodě (k A pak šikmo).
  for (const c of cile) {
    let m = 1e9, n = null, t = null;
    for (const [[ax, ay], [bx, by]] of E) {
      const dx = bx - ax, dy = by - ay, f = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.y - ay) * dy) / (dx * dx + dy * dy || 1))), qx = ax + f * dx, qy = ay + f * dy, d = Math.hypot(c.x - qx, c.y - qy);
      if (d < m) { m = d; n = [qx, qy]; t = [dx, dy]; }
    }
    if (m >= len / 2 + 2) continue;                                  // kolem zastávky dost vody, jede se přímo
    const tl = Math.hypot(...t), tx = t[0] / tl, ty = t[1] / tl, sd = V.inside(n[0] - ty * 2, n[1] + tx * 2) ? 1 : -1, nx = -ty * sd, ny = tx * sd;
    const A = [n[0] + nx * (sir / 2 + 2.5), n[1] + ny * (sir / 2 + 2.5)];
    const ok = (p) => V.inside(p[0], p[1]) && V.dist(p[0], p[1]) > sir / 2 + 1;
    const B = [1, -1].map((s) => [A[0] + tx * s * 35 + nx * 20, A[1] + ty * s * 35 + ny * 20]).filter(ok);
    if (ok(A) && B.length) Object.assign(c, { A, B, t: [tx, ty] });
  }
  // start jako zacni() v doplňku: kotviště, jinak první zastávka po směru trasy; posunutý bokem, ať nestojí na břehu
  let x, y, h;
  if (P.kotviste?.length === 2) { const [a, b] = P.kotviste.map(w); x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; h = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  else { const k = cile[0].k, [p, q] = tr[k + 1] ? [tr[k], tr[k + 1]] : [tr[k - 1], tr[k]]; x = cile[0].x; y = cile[0].y; h = Math.atan2(q[1] - p[1], q[0] - p[0]); }
  const d0 = sir + 3; let st = null;
  for (const d of [d0, -d0, 2 * d0, -2 * d0, 0]) { const q = { x: x - Math.sin(h) * d, y: y + Math.cos(h) * d, h, len, sir }; if (!naBrehu(q, V)) { st = q; break; } }
  if (!st) return null;
  const plaze = (L.plaze || []).filter((p) => p.q?.length >= 3).map((p) => ({ nazev: p.nazev || 'pláž', A: area([p.q.map(w)]) }));
  const kolonie = (ov.doplnky.ptaci?.data?.kolonie || []).map((K) => { const [kx, ky] = w(K.q); return { x: kx, y: ky, r: K.r || 10, sezona: K.sezona || ['spring', 'summer'] }; });
  return { V, E, tr, kruh, cile, len, sir, st, plaze, kolonie, lod: P.nazev || 'parník', jm: pojmenovani(ov) };
}
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě je jezero zamrzlé, parník stojí do jara' : den(now) ? '' : 'parník jezdí jen ve dne');

export function start(seed, now, W) {
  const S = { r: seed | 0, t: 0, n: 0, body: 0, konec: null, x: W.st.x, y: W.st.y, h: W.st.h, v: 0, kor: 0, g: 1, len: W.len, sir: W.sir,
    mel: null, stoji: 0, pre: 0, u: null, nes: null, plavT: 0, racT: 0, obd: obdobi(now).season };
  S.nesT = 60 + nahoda(S) * 60;
  const a = W.cile.reduce((m, c, i) => (Math.hypot(c.x - S.x, c.y - S.y) < Math.hypot(W.cile[m].x - S.x, W.cile[m].y - S.y) ? i : m), 0);
  S.u = novyUkol(W.cile, S.x, S.y, a, nahoda(S), nahoda(S), 0);
  return S;
}

export function zive(S) {
  if (S.konec || !S.u) return null;
  return { hra: ID, x: S.x, y: S.y, smer: S.v < 0 ? S.h + Math.PI : S.h, v: Math.abs(S.v), extra: { h: Math.round(S.h * 5) / 5, p: S.u.faze === 'veze' ? 1 : 0 } };
}

// volná voda mezi body pro trup (osa a dvě rovnoběžky po 1 m); konec 8 m před cílem stačí (u mola se stojí do 10 m)
function volno(W, ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay), a = Math.atan2(by - ay, bx - ax), nx = -Math.sin(a), ny = Math.cos(a), k = Math.max(0, d - 8);
  return [0, 1, -1].every((o) => paprsek(W.E, ax + nx * o, ay + ny * o, a, k + 1) >= k);
}
// kam plout: přímo k cíli, nebo k nejvzdálenějšímu bodu trasy linky směrem k cíli, který je odsud vidět přes vodu
function kudy(S, W, c) {
  if (c.A) {                                                         // molo u břehu: na nájezd B, pak podél břehu na stání A
    const [ax, ay] = c.A, rx = S.x - ax, ry = S.y - ay, podel = rx * c.t[0] + ry * c.t[1];
    if (Math.abs(rx * c.t[1] - ry * c.t[0]) < 25 && Math.abs(podel) < 45 && volno(W, S.x, S.y, ax, ay)) return { x: ax, y: ay, prima: true, bok: true, zbyva: 0 };
    const B = c.B.map((b) => ({ b, d: Math.hypot(b[0] - S.x, b[1] - S.y) })).sort((p, q) => p.d - q.d).find((p) => volno(W, S.x, S.y, p.b[0], p.b[1]));
    if (B) return { x: B.b[0], y: B.b[1], prima: false, najezd: true, zbyva: 35 };
  }
  if (volno(W, S.x, S.y, c.x, c.y)) return { x: c.x, y: c.y, prima: true, zbyva: 0 };
  const tr = W.tr, n = tr.length, d = (i) => Math.hypot(tr[i][0] - S.x, tr[i][1] - S.y);
  const i0 = [...tr.keys()].sort((p, q) => d(p) - d(q)).slice(0, 12).find((i) => volno(W, S.x, S.y, tr[i][0], tr[i][1]));
  if (i0 === undefined) return { x: c.x, y: c.y, prima: true, zbyva: 0 };
  const cesta = (krok) => { const s = [i0]; for (let i = i0; i !== c.k; ) { i = W.kruh ? (i + krok + n) % n : i + krok; if (i < 0 || i >= n) return null; s.push(i); } return s; };
  const delka = (s) => s.slice(1).reduce((a, i, j) => a + Math.hypot(tr[i][0] - tr[s[j]][0], tr[i][1] - tr[s[j]][1]), 0);
  const moz = [cesta(1), cesta(-1)].filter(Boolean).sort((p, q) => delka(p) - delka(q));
  const s = moz[0] || [i0];
  let j = 0;
  for (let k = 1; k < s.length; k++) if (volno(W, S.x, S.y, tr[s[k]][0], tr[s[k]][1])) j = k;
  return { x: tr[s[j]][0], y: tr[s[j]][1], prima: false, zbyva: Math.round(delka(s.slice(j))) };
}

function popis(S, W) {
  const u = S.u, c = W.cile[u.faze === 'k_molu' ? u.a : u.b], dc = Math.hypot(c.x - S.x, c.y - S.y), zb = u.do / 1000 - S.t, r = [];
  const sm = S.v < 0 ? S.h + Math.PI : S.h;
  r.push(`Čas ${mmss(S.t)} z ${mmss(SMENA)} · body ${S.body} · tah ${S.n + 1}/${TAHU}`);
  r.push(`Parník ${W.lod}: plyn ${PLYN_TXT[S.g]}, ${kmh(S.v)} km/h${S.v < -0.05 ? ' couvá' : ''}, příď míří na kurz ${kurz(S.h)}°, ${W.jm(S.x, S.y, 'na otevřené vodě')}. Brzdná dráha asi ${Math.round(S.v * S.v / 1.2)} m.`);
  const co = u.faze === 'k_molu' ? `vyzvedni ${lidi(u.n)} na zastávce ${c.nazev}` : `dovez ${lidi(u.n)} na zastávku ${c.nazev}`;
  r.push(`Úkol: ${co}, ${Math.round(dc)} m, kurz ${kurz(Math.atan2(c.y - S.y, c.x - S.x))}°. ${zb >= 0 ? `Zbývá ${mmss(zb)} (včas ${10 + 2 * u.n} b., pozdě ${Math.max(2, u.n)} b.)` : `Jsi pozdě o ${mmss(-zb)}, dostaneš jen ${Math.max(2, u.n)} b.`}`);
  if (dc < 10) r.push(`Jsi u mola (${Math.round(dc)} m). Zastav (pod 1 km/h) a stůj 2 s, ${u.faze === 'k_molu' ? 'lidé nastoupí' : 'lidé vystoupí'}.`);
  else {
    const k = kudy(S, W, c), kk = kurz(Math.atan2(k.y - S.y, k.x - S.x)), dk = Math.round(Math.hypot(k.x - S.x, k.y - S.y));
    r.push(k.bok ? `Kudy: podél břehu k molu, kurz ${kk}°, ${dk} m ke stání u mola (přirážíš bokem).`
      : k.najezd ? `Kudy: molo je u břehu, přirazit jde jen bokem. Kurz ${kk}° na nájezd za ${dk} m, odtud podél břehu kurzem ${kurz(Math.atan2(c.A[1] - k.y, c.A[0] - k.x))}° k molu.`
        : k.prima ? `Kudy: přímo k molu, kurz ${kk}°, cesta je volná.` : `Kudy: přímo to nejde (mys nebo ostrov). Po trase linky: kurz ${kk}° k bodu trasy za ${dk} m, odtud ještě asi ${k.zbyva} m.`);
  }
  const bx = S.x + Math.cos(sm) * S.len / 2, by = S.y + Math.sin(sm) * S.len / 2;
  r.push(`Volná voda ${S.v < -0.05 ? 'za zádí' : 'před přídí'} ${Math.round(paprsek(W.E, bx, by, sm, 500))} m${paprsek(W.E, bx, by, sm, 500) >= 500 ? '+' : ''}, vlevo ${Math.round(paprsek(W.E, S.x, S.y, S.h + Math.PI / 2, 300))} m, vpravo ${Math.round(paprsek(W.E, S.x, S.y, S.h - Math.PI / 2, 300))} m.`);
  if (S.mel) r.push(`Uvízl jsi na mělčině. Pustí tě jen plyn ${S.mel.dir > 0 ? 'zpět' : 'dopředu'} držený aspoň 1 s.`);
  const pl = W.plaze.map((P) => ({ P, d: P.A.dist(S.x, S.y) - S.len / 2 })).filter((q) => q.d < ZONA + 60).sort((a, b) => a.d - b.d)[0];
  if (pl) r.push(`${pl.d < ZONA ? 'Jsi u pláže' : 'Blízko pláže'} ${pl.P.nazev} (${Math.max(0, Math.round(pl.d))} m): do ${ZONA} m od ní jen pomalu (do 6 km/h), jinak plavčík píská (−5).`);
  if (S.nes) {
    const N = S.nes, nt = S.t - N.t0, d = Math.round(Math.hypot(N.mx - S.x, N.my - S.y)), kn = kurz(Math.atan2(N.my - S.y, N.mx - S.x));
    r.push(N.vypad ? `Lochneska žvýká naprázdno ${d} m od tebe (kurz ${kn}°), za chvíli se ponoří; nenajížděj do ní.` : `POZOR, LOCHNESKA! Hlava ${d} m od tebe na kurzu ${kn}°, nejbližší část trupu ${Math.round(odOsy(S, N.mx, N.my))} m. Za ${Math.max(0, GULP - nt).toFixed(0)} s chňapne do ${6} m kolem hlavy: uhni, nebo tě spolkne.`);
  }
  return r;
}

function volby(S, W) {
  const u = S.u, c = W.cile[u.faze === 'k_molu' ? u.a : u.b], k = kurz(S.h), v = [];
  if (S.mel) v.push(['vycouvat z mělčiny', `jed/${k}/${S.mel.dir > 0 ? 'zpet' : 'pomalu'}/4`]);
  if (S.nes && !S.nes.vypad) {
    const p = SLOVA[Math.max(2, S.g)], s = Math.max(1, Math.ceil(GULP - (S.t - S.nes.t0)) + 1);
    v.push(['uhnout vlevo', `jed/${(k + 270) % 360}/${p}/${s}`], ['uhnout vpravo', `jed/${(k + 90) % 360}/${p}/${s}`], ['couvnout', `jed/${k}/zpet/${s}`]);
  }
  const ck = kudy(S, W, c), kk = kurz(Math.atan2(ck.y - S.y, ck.x - S.x));
  v.push([`plout ${ck.prima ? 'k molu' : 'po trase'} plnou rychlostí 15 s`, `jed/${kk}/plno/15`], [`plout ${ck.prima ? 'k molu' : 'po trase'} pomalu 5 s`, `jed/${kk}/pomalu/5`], ['zastavit a stát 5 s', 'stuj/5'], ['skončit', 'konec']);
  return v.slice(0, 5);
}
const VZOR = ['jed/<kurz 0-359>/<zpet|stop|pomalu|pul|plno>/<sekund 1-30>', 'stuj/<sekund 1-30>'];

// kormidelník: točí kormidlem ke kurzu a pustí ho včas, aby loď kurz nepřetočila (kormidlo se vrací 1,5 za s)
function kormidlo(S, H) {
  const f = S.v / (18 + 3 * Math.abs(S.v)), e = wrap(H - S.h) - S.kor * Math.abs(S.kor) / 3 * f;
  const r = Math.abs(f) < 1e-3 || Math.abs(e) < 0.01 ? 0 : Math.sign(e) * Math.sign(f);
  return { left: r > 0, right: r < 0 };
}

export function tah(S, W, prikaz, args, now) {
  const dal = (t) => ({ text: [...t, '', ...popis(S, W)].join('\n'), volby: volby(S, W), vzor: VZOR });
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se nepluje: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    return dal([`Jsi kapitán parníku ${W.lod} (${Math.round(W.len)} m) a vozíš cestující mezi zastávkami linky. Směna trvá ${SMENA / 60} min nebo ${TAHU} tahů.`,
      `Příkaz jed/<kurz>/<plyn>/<sekund>: kurz ve stupních jako kompas (0 sever, 90 východ, 180 jih, 270 západ), plyn zpet, stop, pomalu (5 km/h), pul (11 km/h) nebo plno (${VMAX * 3.6} km/h), plavba 1–30 s; stuj/<sekund> = plyn stop. Kormidelník drží kurz, ale loď zatáčí jen za jízdy (oblouk 20–35 m) a má setrvačnost: z plné rychlosti brzdí asi 20 m.`,
      `U mola zastav do 10 m od zastávky (pod 1 km/h) a 2 s stůj: lidé nastoupí nebo vystoupí. Za dovezení včas 10 + 2 b. za člověka, pozdě méně. Náraz do břehu −5 (s cestujícími −8), pomalu ke břehu = mělčina −2 (s cestujícími −4) a musíš vycouvat; u pláží jen pomalu (−5). Po minutě či dvou se před přídí vynoří Lochneska: kdo jí do 8 s neuhne, toho spolkne a hra končí; kdo uhne, +5.`,
      'Tah skončí dřív, když se něco stane.']);
  }
  if (prikaz === 'konec') { S.konec = 'konec'; return { text: `Předáváš kormidlo. Body: ${S.body}.`, konec: true, skore: S.body }; }
  if (S.konec) return { text: 'Hra už skončila.', konec: true, skore: S.body };
  let H = S.h, g = S.g, sek;
  const cele = (a, lo, hi) => (/^\d+$/.test(a ?? '') && +a >= lo && +a <= hi ? +a : null);
  if (prikaz === 'jed') {
    const k = cele(args[0], 0, 360); sek = cele(args[2], 1, 30);
    if (k === null || !(args[1] in PLYNY) || sek === null) return { ...dal(['Takový příkaz nejde. Kurz 0–359, plyn zpet/stop/pomalu/pul/plno, 1–30 s.']) };
    H = uhel(k); g = PLYNY[args[1]];
  } else if (prikaz === 'stuj') {
    sek = cele(args[0], 1, 30); g = 1;
    if (sek === null) return dal(['Stát jde 1–30 s.']);
  } else return dal(['To teď nejde.']);

  S.n++;
  const txt = [], t0 = S.t, sez = obdobi(now).season;
  const udalost = (b, t) => { S.body = Math.max(0, S.body + b); txt.push(t + (b ? ` ${b > 0 ? '+' : '−'}${Math.abs(b)}` : '')); };
  const naPalube = () => S.u.faze === 'veze';
  let stop = false;
  // nástup a výstup se dotáhne i po konci tahu (loď mezitím stojí), nejvýš o 10 s
  while (!stop && !S.konec && (S.t - t0 < sek - 1e-9 || (S.pre > 0 && S.t - t0 < sek + 10))) {
    const u = S.u, drzi = u.faze === 'nastup' || u.faze === 'vystup';
    S.g = drzi ? 1 : g;
    const br = plavba(S, drzi ? {} : kormidlo(S, H), DT, W.V);
    if (br === 'naraz') { udalost(-5, 'Bum! Náraz do břehu, loď stojí.'); if (naPalube()) udalost(-3, 'Cestující se lekli!'); stop = true; }
    else if (br === 'melcina') { udalost(-2, 'Mělčina! Uvízl jsi, musíš vycouvat.'); if (naPalube()) udalost(-2, 'Cestující se lekli!'); stop = true; }
    // ohleduplnost jako kolize() v doplňku; shortcut: lodičky, kajaky a rybáři jezdí jen v prohlížeči (živý stav lode), agent je nepotká
    const pl = W.plaze.find((P) => [-0.5, 0, 0.5].some((f) => P.A.dist(S.x + Math.cos(S.h) * S.len * f, S.y + Math.sin(S.h) * S.len * f) < ZONA));
    if (pl && Math.abs(S.v) > 1.8 && S.t > S.plavT) { S.plavT = S.t + 8; udalost(-5, `Píííp! Plavčík na pláži ${pl.nazev}: u pláže pomalu!`); }
    for (const K of W.kolonie) {
      if (S.t < S.racT || Math.abs(S.v) < 3 || !K.sezona.includes(sez) || Math.hypot(K.x - S.x, K.y - S.y) > K.r + 35) continue;
      S.racT = S.t + 40; udalost(-2, 'Splašil jsi racky z kolonie!');
    }
    if ((u.faze === 'k_molu' || u.faze === 'veze') && S.t > 4 && uMola(S, W.cile[u.faze === 'k_molu' ? u.a : u.b], DT)) {
      u.faze = u.faze === 'k_molu' ? 'nastup' : 'vystup'; S.stoji = 0; S.pre = PRESTUP(u.n);
      txt.push(u.faze === 'nastup' ? 'Stojíš u mola, lidé nastupují.' : 'Stojíš u mola, lidé vystupují.');
    }
    if (S.pre > 0 && (S.pre -= DT) <= 1e-9) {
      S.pre = 0;
      if (u.faze === 'nastup') { u.faze = 'veze'; txt.push(`Nastoupili. Dovez ${lidi(u.n)} na zastávku ${W.cile[u.b].nazev}.`); }
      else {
        const vcas = S.t * 1000 <= u.do, c = W.cile[u.b];
        udalost(zaDojezd(u, S.t * 1000), `${c.nazev}: dovezl jsi ${lidi(u.n)} ${vcas ? 'včas' : 'pozdě'}.`);
        const bl = W.cile.map((q, i) => [Math.hypot(q.x - c.x, q.y - c.y), i]).filter(([, i]) => i !== u.b).sort((p, q) => p[0] - q[0]);
        const a = bl[Math.floor(nahoda(S) * Math.min(3, bl.length))][1];
        S.u = novyUkol(W.cile, S.x, S.y, a, nahoda(S), nahoda(S), S.t * 1000);
        txt.push(`Nový úkol: na zastávce ${W.cile[a].nazev} čeká ${lidi(S.u.n)}.`);
      }
      stop = true;
    }
    // Lochneska jako lochneska() v doplňku; místo před přídí bez kontroly zákrytu (agent mapu nevidí)
    // shortcut: vynoří se jen u jedoucí lodi; stojící je mimo dosah a v prohlížeči by za to dostala +5 zadarmo (agent by sbíral body stáním)
    if (!S.nes && S.t > S.nesT && Math.abs(S.v) > 0.5) {
      const sm = S.v < 0 ? S.h + Math.PI : S.h, d0 = S.len / 2 + 12 + Math.abs(S.v) * 2;
      let m = null;
      for (const da of [0, 0.25, -0.25, 0.5, -0.5]) { for (const d of [d0, d0 - 5, d0 + 5]) { const x = S.x + Math.cos(sm + da) * d, y = S.y + Math.sin(sm + da) * d; if (W.V.inside(x, y) && W.V.dist(x, y) > 5) { m = [x, y]; break; } } if (m) break; }
      if (m) { S.nes = { t0: S.t, mx: m[0], my: m[1], vypad: false }; txt.push('Z vody se vynořila Lochneska!'); stop = true; } else S.nesT = S.t + 5;
    } else if (S.nes) {
      const N = S.nes; let nt = S.t - N.t0;
      if (!N.vypad && nt > 1 && nt < GULP && odOsy(S, N.mx, N.my) < 3) { N.t0 = S.t - GULP; nt = GULP; }   // najel do ní: chňapne hned
      if (nt >= GULP && !N.vypad) {
        N.vypad = true; stop = true;
        if (spolkne(S, N.mx, N.my)) { S.konec = 'spolknut'; S.v = 0; txt.push(`Lochneska chňapla a spolkla parník${naPalube() ? ' i s cestujícími' : ''}! Loď se potápí.`); }
        else udalost(5, 'Lochneska chňapla vedle, uf!');
      }
      if (nt > NEP) { S.nes = null; S.nesT = S.t + 90 + nahoda(S) * 60; }
    }
    S.t = Math.round((S.t + DT) * 10) / 10;   // bez sčítání chyb, ať je čas v textu čistý
    if (S.t >= SMENA) { S.konec = 'smena'; break; }
  }
  txt.unshift(`Plul jsi ${(S.t - t0).toFixed(1).replace('.', ',')} s.`);
  if (S.konec === 'spolknut') return { text: `${txt.join('\n')}\n\nLochneska děkuje za oběd. Body: ${S.body}.`, konec: true, skore: S.body };
  if (S.konec === 'smena' || S.n >= TAHU) { S.konec = S.konec || 'tahy'; return { text: `${txt.join('\n')}\n\nSměna končí, parník kotví. Body: ${S.body}.`, konec: true, skore: S.body }; }
  return dal(txt);
}
