// Řídit vláček pro agenty: tahová verze minihry rizeni_vlacku (pravidla z doplnky/rizeni_vlacku, oddíl logika). Agent v tahu
// nastaví cílovou rychlost a kolik metrů ujet (jed), zabrzdí do zastavení (brzdi) nebo stojí (cekej); modul to odsimuluje
// po 0,1 s stejnou fyzikou jako prohlížeč. Hraje se jen kus okruhu (ZASTAVEK zastávek), body za příjezd podle jízdního řádu.
import { jizdniRad, krok, zastavky, zpozdeni, cestujici, zpTxt, hodiny, mss, BRZDA, OKNO } from './_gen/rizeni_vlacku.mjs';
import { obdobi, den, nahoda, OBDOBI } from './_spolecne.js';

export const ID = 'rizeni_vlacku', NAZEV = 'Řídit vláček';
export const POPIS = 'Řídíš silniční výletní vláček po zastávkách podle jízdního řádu: včas zabrzdit u zastávky a nepřijet moc brzo ani pozdě.';
const DT = 0.1, ZASTAVEK = 5, TAHU = 60, MAX_M = 3000, MAX_S = 1200;   // s krok, zastávek v jedné hře, tahů, nejvíc m a s na tah

// svět: okruh z doplňku vlacek ve světových souřadnicích (jako latLonToWorld v prohlížeči) a jízdní řád hry
export function svet(ov) {
  const D = ov?.doplnky?.vlacek?.data;
  if (!ov?.doplnky?.rizeni_vlacku || !D?.okruh?.length || !D.kf?.length || !(D.trasa?.length >= 2)) return null;
  const P = D.trasa;                                         // okruh ve světových metrech [x, y] (doplněk vlacek)
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = cum[cum.length - 1], rad = jizdniRad(D.okruh, D.kf, L / (D.L || L));
  if (!rad) return null;
  const at = (s) => {                                   // bod na okruhu ve vzdálenosti s (jako lib.at doplňku vlacek)
    s = ((s % L) + L) % L;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const f = (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    return [P[lo][0] + (P[hi][0] - P[lo][0]) * f, P[lo][1] + (P[hi][1] - P[lo][1]) * f];
  };
  return { at, rad, t0: D.t0 || 0, vmax: D.vmax || 25 / 3.6, stani: D.stani ?? 30, kap: 12 * Math.max(1, D.vagony ?? 3),
    obdobi: D.obdobi || ['summer'], jmena: (D.zastavky || []).map((z) => z.nazev || 'zastávka') };
}
// shortcut: dostupna nedostane svět, bere výchozí období vláčku (léto); období z dat hlídá až start. Počasí agent nemá (vždy jasno).
export const dostupna = (now) => (obdobi(now).season !== 'summer' ? 'vláček jezdí jen v létě' : den(now) ? '' : 'vláček jezdí jen ve dne');

export function start(seed, now, W) {
  const S = { r: seed | 0, s: W.rad[0].s, v: 0, t: W.rad[0].odj, i: 1, faze: 'jede', cek: 0, body: 0, kolo: 1, vys: 0, nas: 0, hotovo: 0, n: 0 };
  S.ve = 3 + Math.floor(nahoda(S) * 6);
  return S;
}

export function zive(S, W) {
  if (S.hotovo >= ZASTAVEK) return null;
  const [x, y] = W.at(S.s), [x2, y2] = W.at(S.s + 1);
  // v = 0: tah proběhne naráz, mezi tahy vláček stojí; extra.s jako v prohlížeči (cizí vláček se kreslí po okruhu)
  return { hra: ID, x, y, smer: Math.atan2(y2 - y, x2 - x), v: 0, extra: { s: Math.round(S.s / 50) * 50 } };
}

const kmh = (v) => Math.round(v * 3.6);
const nazev = (W, z) => W.jmena[z.i] || 'zastávka';
const hod = (W, t) => { t = Math.round(W.t0 + t); return `${hodiny(t)}:${String(((t % 60) + 60) % 60).padStart(2, '0')}`; };

function stav(S, W) {
  const z = W.rad[S.i], a = W.rad[S.i - 1], d = Math.round(z.s - S.s), r = [];
  r.push(`Hodiny ${hod(W, S.t)}. Rychlost ${kmh(S.v)} km/h (nejvýš ${kmh(W.vmax)}), brzdná dráha ${String((S.v * S.v / (2 * BRZDA)).toFixed(1)).replace('.', ',')} m. Cestujících ${S.ve}.`);
  r.push(`Další zastávka ${S.hotovo + 1}/${ZASTAVEK}: ${nazev(W, z)}, za ${d} m. Příjezd podle řádu ${hod(W, z.prij)} (${z.prij >= S.t ? `za ${mss(z.prij - S.t)}` : `už před ${mss(S.t - z.prij)}`}).`);
  if (S.v < 0.05 && S.t < a.odj) r.push(`Odjezd z ${nazev(W, a)} podle řádu je až v ${hod(W, a.odj)} (za ${mss(a.odj - S.t)}).`);
  r.push(`Jízdní řád: ${zpTxt(zpozdeni(S, W.rad))}. Body ${S.body}.`);
  return r.join('\n');
}
function volby(S, W) {
  const z = W.rad[S.i], d = Math.max(1, Math.round(z.s - S.s)), vm = kmh(W.vmax), v = [];
  if (d > 40) v.push([`jet ${vm} km/h, ujet ${Math.min(MAX_M, d - 20)} m`, `jed/${vm}/${Math.min(MAX_M, d - 20)}`]);
  v.push([`jet 10 km/h, ujet ${Math.min(MAX_M, d)} m`, `jed/10/${Math.min(MAX_M, d)}`]);
  if (S.v > 0) v.push(['brzdit do zastavení', 'brzdi']);
  v.push(['stát 30 s', 'cekej/30'], ['skončit', 'konec']);
  return v;
}
const konec = (S, txt) => ({ text: `${txt}\n\nVozil jsi výletníky po ${S.hotovo} zastávkách. Body ${S.body}.`, konec: true, skore: S.body });

// jeden krok simulace s událostí; příjezd i stání na zastávce odsimuluje do odjezdu
function udalost(S, W, e, txt) {
  const n = nazev(W, e.z);
  if (e.typ === 'prijezd') {
    S.hotovo++;
    const c = cestujici(S.ve, nahoda(S), nahoda(S), W.kap, S.i === W.rad.length - 1);
    S.vys = c.vys; S.nas = c.nas; S.ve += c.nas - c.vys;
    txt.push(`Zastavil jsi na zastávce ${n} v ${hod(W, S.t)}, plán ${hod(W, e.z.prij)}: ${zpTxt(e.zp)}, +${e.b} b. Vystupuje ${c.vys}, nastupuje ${c.nas}.`);
    if (S.hotovo >= ZASTAVEK) return;
    while (S.faze === 'stoji') { krok(S, {}, DT, W.vmax); const o = zastavky(S, W.rad, DT, W.stani); if (o) udalost(S, W, o, txt); }
  } else if (e.typ === 'projel') { S.hotovo++; txt.push(`Projel jsi zastávku ${n} bez zastavení! ${e.b} b, cestující nadávají.`); }
  else txt.push(`Po ${W.stani} s stání odjíždíš v ${hod(W, S.t)} z: ${n}.`);
}

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now) || (W.obdobi.includes(obdobi(now).season) ? '' : `vláček jezdí jen v období ${W.obdobi.map((o) => OBDOBI[o]).join(', ')}`);
    if (ne) return { text: `Teď to nejde: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    const uvod = `Řídíš výletní vláček (ilustrační hra). Stojíš na zastávce ${nazev(W, W.rad[0])}, hra trvá ${ZASTAVEK} zastávek (nejvýš ${TAHU} tahů). `
      + `Vláček zrychluje ${String(0.5).replace('.', ',')} m/s², brzdí ${String(BRZDA).replace('.', ',')} m/s² (brzdná dráha = v² / ${String(2 * BRZDA).replace('.', ',')}, v v m/s), bez plynu jen pomalu dojíždí. `
      + `Na zastávce musíš zastavit do ${OKNO} m od ní, pak ${W.stani} s stojíš a jedeš dál. Příjezd do ±1 min od jízdního řádu = 10 b., za každých dalších 30 s o bod méně, projetí zastávky −5 b. Do zastavení nikdo nevystoupí.\n\n`
      + `Příkazy: jed/<km/h>/<m> drží rychlost, dokud neujede tolik metrů (nejvýš ${MAX_M}); brzdi zabrzdí do zastavení; cekej/<s> stojí. Tah skončí i dřív, když zastavíš na zastávce, projedeš ji nebo odjedeš. `
      + `Rada: jeď tak rychle, abys přijel podle řádu, rozjezd naplánuj tak, aby zbyla brzdná dráha, a když jsi napřed, počkej.`;
    return { text: `${uvod}\n\n${stav(S, W)}`, volby: volby(S, W), vzor: ['jed/<kmh>/<m>', 'cekej/<s>'] };
  }
  if (prikaz === 'konec') return konec(S, 'Předáváš vláček kolegovi.');
  const x = Math.floor(+args[0]), y = Math.floor(+args[1]), txt = [];
  let keys, hotovo;
  if (prikaz === 'jed' && x >= 0 && y >= 1) {
    const cil = Math.min(x / 3.6, W.vmax), s0 = S.s, dalka = Math.min(y, MAX_M);
    keys = () => ({ up: S.v < cil - 0.05, down: S.v > cil + 0.3 });
    hotovo = () => S.s - s0 >= dalka || (cil === 0 && S.v === 0);
    txt.push(`Jedeš ${kmh(cil)} km/h${cil ? `, ${dalka} m` : ' (dojíždíš)'}.`);
  } else if (prikaz === 'brzdi') { keys = () => ({ down: true }); hotovo = () => S.v === 0; txt.push('Brzdíš.'); }
  else if (prikaz === 'cekej' && x >= 1) { const t1 = S.t + Math.min(x, 600); keys = () => ({ down: S.v > 0 }); hotovo = () => S.t >= t1; txt.push(`Stojíš ${Math.min(x, 600)} s.`); }
  else return { text: `Tomu nerozumím. Použij jed/<km/h>/<m>, brzdi nebo cekej/<s>.\n\n${stav(S, W)}`, volby: volby(S, W), vzor: ['jed/<kmh>/<m>', 'cekej/<s>'] };
  const t0 = S.t, h0 = S.hotovo;
  while (!hotovo() && S.t - t0 < MAX_S) {
    krok(S, keys(), DT, W.vmax);
    const e = zastavky(S, W.rad, DT, W.stani);
    if (e) { udalost(S, W, e, txt); break; }   // tah končí na události (příjezd, projetí, odjezd)
  }
  if (prikaz !== 'cekej' && S.v === 0 && S.hotovo === h0 && Math.abs(W.rad[S.i].s - S.s) > OKNO) txt.push(`Stojíš ${Math.round(W.rad[S.i].s - S.s)} m před zastávkou, to není zastávka.`);
  S.n++;
  if (S.hotovo >= ZASTAVEK) return konec(S, txt.join('\n'));
  if (S.n >= TAHU) return konec(S, `${txt.join('\n')}\nDošly tahy, směna končí.`);
  return { text: `${txt.join('\n')}\n\n${stav(S, W)}`, volby: volby(S, W), vzor: ['jed/<kmh>/<m>', 'cekej/<s>'] };
}
