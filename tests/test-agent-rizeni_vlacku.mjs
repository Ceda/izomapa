// Hra pro agenty rizeni_vlacku: tahy na umělém rovném okruhu, bez Cloudflare a bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const V = await import('../zavody/hry/rizeni_vlacku.js');

// okruh 3 km na sever (trasa ve světových metrech [x, y]), zastávky po 500–700 m, jízda ~4 m/s, stání 40 s
const zs = [0, 500, 1100, 1800, 2400, 3000], kf = [[0, 0]];
for (let k = 1; k < zs.length; k++) { const t = kf[kf.length - 1][0] + (zs[k] - zs[k - 1]) / 4; kf.push([t, zs[k]], [t + 40, zs[k]]); }
const ov = { cam: { lon0: 0, lat0: 0, kx: 1, ky: 1 }, doplnky: { rizeni_vlacku: { data: {} }, vlacek: { data: {
  trasa: [[0, 0], [0, 3000]], L: 3000, t0: 36000, vmax: 6.94, stani: 40, vagony: 3, obdobi: ['summer'],
  okruh: zs.map((s, i) => [i, s]), kf, zastavky: zs.map((_, i) => ({ nazev: `Zastávka ${i}` })) } } } };
const W = V.svet(ov);
assert(W && W.rad.length === 6 && W.rad[1].s === 500 && W.rad[1].prij === 125, 'svět a jízdní řád');
assert.strictEqual(V.svet({ cam: ov.cam, doplnky: { vlacek: ov.doplnky.vlacek } }), null, 'bez doplňku rizeni_vlacku není');
assert.strictEqual(V.svet({ cam: ov.cam, doplnky: { rizeni_vlacku: {} } }), null, 'bez vláčku není');

const DEN = Date.UTC(2026, 6, 15, 10), ZIMA = Date.UTC(2026, 0, 15, 12), NOC = Date.UTC(2026, 6, 15, 21);
assert(V.dostupna(DEN) === '' && V.dostupna(ZIMA) && V.dostupna(NOC), 'léto ve dne ano, zima a noc ne');
for (const t of [ZIMA, NOC]) { const o = V.tah(V.start(1, t, W), W, 'start', [], t); assert(o.konec && o.skore === 0, 'nedostupná hra končí hned'); }

// chytrý: rychlost na příjezd podle řádu, brzdí na brzdnou dráhu, napřed čeká; naivní: plný plyn
const cislo = (re, txt) => +re.exec(txt)[1];
function partie(seed, chytry) {
  const S = V.start(seed, DEN, W), log = [];
  const hraj = (p, ...a) => { const o = V.tah(S, W, p, a.map(String), DEN); structuredClone(S); log.push(`> ${[p, ...a].join('/')}\n${o.text}`); return o; };
  let o = hraj('start');
  assert(o.volby.length >= 3 && o.vzor.length, 'volby a vzor');
  for (let n = 0; n < 60 && !o.konec; n++) {
    if (!chytry) { o = hraj('jed', 25, 3000); continue; }
    const z = W.rad[S.i], a = W.rad[S.i - 1], d = z.s - S.s;
    if (S.v === 0 && S.t < a.odj - 1) { o = hraj('cekej', Math.ceil(a.odj - S.t)); continue; }
    if (S.v > 0 && d < 30) { o = hraj('brzdi'); continue; }
    if (d <= 8) { o = hraj('jed', 3, Math.max(1, Math.round(d))); continue; }
    const v = Math.min(W.vmax, Math.max(1.5, d / Math.max(1, z.prij - S.t)));
    o = hraj('jed', Math.floor(v * 3.6), Math.max(1, Math.round(d - v * v / 2.8 - 2)));
  }
  assert(o.konec, 'hra skončí');
  return { S, log, o };
}
const a = partie(7, true), b = partie(7, true);
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed, jiná partie');
const n = partie(7, false);
console.log(a.log.slice(0, 4).join('\n\n'));
console.log('body: chytrý', a.o.skore, '/ plný plyn', n.o.skore, '; tahů', a.log.length, n.log.length);
assert(a.o.skore >= 40 && a.o.skore > n.o.skore, 'jízda podle řádu má porazit plný plyn');
assert(/Projel/.test(n.log.join('\n')), 'plný plyn projíždí zastávky');
// živá poloha na okruhu (x = lon, y = lat), po konci nic
const S = V.start(1, DEN, W); V.tah(S, W, 'start', [], DEN); V.tah(S, W, 'jed', ['20', '100'], DEN);
const z = V.zive(S, W); assert(z && Math.abs(z.y - S.s) < 0.01 && z.x === 0 && Math.abs(z.smer - Math.PI / 2) < 1e-6, 'zive po okruhu');
assert.strictEqual(V.zive(a.S, W), null, 'po konci hry není na mapě');
// neplatné tahy nic nerozbijí
for (const [p, ...x] of [['jed'], ['jed', 'x', '5'], ['cekej', '0'], ['letej'], ['brzdi']]) { const o = V.tah(S, W, p, x, DEN); assert(typeof o.text === 'string' && o.text.length, `${p}: prázdný text`); }
console.log('agent rizeni_vlacku OK');
