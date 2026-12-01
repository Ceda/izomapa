// Hra pro agenty „Řídit parník“ (zavody/hry/rizeni_lodi.js): tahy na umělém čtvercovém jezeře, bez Cloudflare a bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const R = await import('../zavody/hry/rizeni_lodi.js');

// jezero 600 × 600 m (souřadnice [lat, lon] = [y, x] v metrech), okružní linka, jedna zastávka u břehu (molo jen bokem)
const ll = ([x, y]) => [y, x];
const lode = { voda: [[[-300, -300], [300, -300], [300, 300], [-300, 300]].map(ll)],
  parniky: [{ nazev: 'Test', delka: 16, sirka: 3, trasa: [[-150, -150], [150, -150], [296, 0], [150, 150], [-150, 150], [-150, -150]].map(ll),
    zastavky: [[-150, -150], [296, 0], [-150, 150]].map(ll), nazvy_zastavek: ['Jih', 'Východ', 'Sever'] }], plaze: [] };
const ov = { cam: { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] },
  places: [{ name: 'Přístav (test)', xy: [2500, 2500] }], districts: [], doplnky: { rizeni_lodi: { data: {} }, lode: { data: lode } } };
const W = R.svet(ov);
assert(W && W.cile.length === 3 && W.kruh, 'svět: 3 zastávky, uzavřená trasa');
assert.strictEqual(R.svet({ doplnky: { lode: { data: lode } } }), null, 'bez doplňku rizeni_lodi není');
assert.strictEqual(R.svet({ ...ov, doplnky: { rizeni_lodi: {} } }), null, 'bez vody není');
const vy = W.cile[1];
assert(vy.A && W.V.inside(...vy.A) && W.V.dist(...vy.A) > W.sir / 2 + 1 && vy.B.length, 'molo u břehu: stání a nájezd ve vodě');
assert(!W.cile[0].A, 'zastávka na volné vodě bez nájezdu');

const DEN = Date.UTC(2026, 6, 15, 10, 0), NOC = Date.UTC(2026, 6, 15, 23, 0), ZIMA = Date.UTC(2026, 0, 15, 12, 0);
assert.strictEqual(R.dostupna(DEN), ''); assert(R.dostupna(NOC) && R.dostupna(ZIMA), 'v noci a v zimě nejezdí');
for (const t of [NOC, ZIMA]) { const S = R.start(1, t, W), o = R.tah(S, W, 'start', [], t); assert(o.konec && /Teď se nepluje/.test(o.text), `nedostupnost = konec hned: ${o.text}`); }

// kompas: jed/90 = na východ (x roste), jed/0 = na sever (y roste); start stojí u první zastávky
let S = R.start(1, DEN, W), o = R.tah(S, W, 'start', [], DEN);
assert(o.volby.length >= 3 && o.volby.length <= 5 && o.vzor && /Lochneska/.test(o.text) && /mělčina/.test(o.text), 'úvod s pravidly a volbami');
assert(Math.hypot(S.x - W.cile[0].x, S.y - W.cile[0].y) < 12, 'start u první zastávky');
let x0 = S.x, y0 = S.y; R.tah(S, W, 'jed', ['90', 'plno', '25'], DEN);
assert(S.x - x0 > 20 && S.x - x0 > Math.abs(S.y - y0), `kurz 90 na východ ${S.x - x0} ${S.y - y0}`);
R.tah(S, W, 'stuj', ['30'], DEN); x0 = S.x; y0 = S.y; R.tah(S, W, 'jed', ['0', 'plno', '30'], DEN);
assert(S.y - y0 > 20 && S.y - y0 > Math.abs(S.x - x0), `kurz 0 na sever ${S.x - x0} ${S.y - y0}`);
const z = R.zive(S, W); assert(z && z.hra === 'rizeni_lodi' && Number.isFinite(z.x) && z.v >= 0, 'živý hráč');
for (const a of [['jed', ['400', 'plno', '5']], ['jed', ['90', 'turbo', '5']], ['jed', ['90', 'plno', '99']], ['stuj', ['0']], ['letet', []]]) {
  o = R.tah(S, W, a[0], a[1], DEN); assert(!o.konec && o.volby.length && o.text, `špatný příkaz ${a[0]}/${a[1]} vrátí nabídku`);
}
for (const t of [o, R.tah(S, W, 'stuj', ['1'], DEN)]) for (const [, l] of t.volby) for (const arg of l.split('/').slice(1)) assert(/^[a-z0-9_-]{1,40}$/.test(arg), `argument odkazu ${l}`);

// strategie čtou jen text a volby, jako agent
const num = (t, re) => { const m = re.exec(t); return m ? +m[1] : null; };
function chytra(o) {
  const t = o.text, vol = (s) => o.volby.find((v) => v[0].startsWith(s))?.[1].split('/');
  const v = num(t, /, (\d+) km\/h/) / 3.6, b = v * v / 1.2, pred = num(t, /před přídí (\d+) m/) ?? 999;
  if (/POZOR, LOCHNESKA/.test(t)) return v < 3 ? vol('couvnout') : num(t, /vlevo (\d+) m/) > num(t, /vpravo (\d+) m/) ? vol('uhnout vlevo') : vol('uhnout vpravo');
  if (/Uvízl/.test(t)) return vol('vycouvat');
  if (/Jsi u mola/.test(t)) return ['stuj', '3'];
  const k = num(t, /Kudy: .*?kurz (\d+)°/i), cil = /Kudy: (přímo k molu|podél břehu)/.test(t);
  const dk = /podél břehu k molu/.test(t) ? num(t, /(\d+) m ke stání/) : /Kudy: přímo k molu/.test(t) ? num(t, /Úkol: .*?, (\d+) m, kurz/) : num(t, /za (\d+) m/);
  const h = num(t, /příď míří na kurz (\d+)°/), odboc = Math.abs(((k - h + 540) % 360) - 180);
  if (pred < b + 15 && odboc > 40) return ['jed', String(k), 'pomalu', '6'];   // otočit se jde jen za jízdy
  if (pred < b + 15 && v > 1) return ['stuj', '2'];
  if (cil && dk < 30) return v > 1.7 ? ['stuj', '2'] : dk < 6 ? ['stuj', '6'] : ['jed', String(k), 'pomalu', String(Math.max(1, Math.min(8, Math.round((dk - 3) / 1.5))))];
  return ['jed', String(k), cil || dk > 60 ? 'plno' : 'pul', String(Math.max(1, Math.min(cil ? 30 : 10, Math.round((dk - (cil ? 35 : 5)) / 5))))];
}
const naivni = (o) => ['jed', String(num(o.text, /Úkol: .*?kurz (\d+)°/) ?? 0), 'plno', '10'];   // rovnou k molu plným plynem
const necinna = () => ['stuj', '30'];
function partie(seed, strategie, { W: w = W, nyni = () => DEN, S: s0, o: o0, tahu = 1e9 } = {}) {
  const S = s0 || R.start(seed, DEN, w), log = [];
  let o = o0 || R.tah(S, w, 'start', [], DEN);
  for (let g = 0; !o.konec && g < tahu; g++) {
    if (g >= 250) { console.log(log.slice(-4).join("\n")); assert.fail("hra neskončila do 250 tahů"); }
    assert(o.volby.length >= 1 && o.volby.length <= 5 && o.vzor, 'každý tah má volby a vzor');
    const [p, ...a] = strategie(o); o = R.tah(S, w, p, a, nyni(g)); log.push(`> ${[p, ...a].join('/')}\n${o.text}`);
    structuredClone(S);
  }
  return { S, o, log };
}
// determinismus: stejný seed = stejná partie, i když se `now` mezi tahy mění (hra jede na svém čase)
const a = partie(3, chytra), b = partie(3, chytra, { nyni: (g) => DEN + g * 7000 });
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed, jiná partie');
assert(a.o.konec && a.S.n <= 200 && Number.isFinite(a.o.skore) && a.o.skore >= 0, 'konec nejvýš po 200 tazích');
assert.strictEqual(R.zive(a.S, W), null, 'po konci není živý hráč');
// klon stavu uprostřed partie + nově postavený svět = stejné pokračování (S přežije structuredClone, W jde postavit znovu)
const p1 = partie(5, chytra, { tahu: 12 }), S2 = structuredClone(p1.S), o2 = { ...p1.o };
const dal1 = partie(5, chytra, { S: p1.S, o: p1.o }), dal2 = partie(5, chytra, { S: S2, o: o2, W: R.svet(ov) });
assert.strictEqual(dal1.log.join('\n'), dal2.log.join('\n'), 'klon stavu pokračuje jinak');
// vzdání
o = R.tah(R.start(1, DEN, W), W, 'konec', [], DEN); assert(o.konec, 'konec ukončí hru');

let ch = 0, na = 0, ne = 0;
for (let s = 1; s <= 10; s++) { ch += partie(s, chytra).o.skore; na += partie(s, naivni).o.skore; ne += partie(s, necinna).o.skore; }
console.log(`body za 10 partií: chytrá ${ch} / naivní ${na} / nečinná ${ne}`);
assert(ch > na && ch > ne, 'chytrá strategie nevyhrála');
console.log('agent rizeni_lodi OK');
