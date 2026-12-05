// Minihra „Rallye“: povrch a přilnavost, jízda (plyn, brzda, smyk ručkou, tráva), hledání polohy na trati v okně,
// budovy a čas závodu
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rallye/rallye_hra.js', 'utf8');
const { povrch, krok, najdi, budovy, vBudove, naraz, fmt, hladce, pokrok } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { povrch, krok, najdi, budovy, vBudove, naraz, fmt, hladce, pokrok };')();

// povrch: asfalt nejlepší, šotolina a zima horší, tráva nejhorší a pomalá
const A = povrch('a', 'summer', 'clear'), S = povrch('s', 'summer', 'clear'), T = povrch('t', 'summer', 'clear');
assert(A.grip === 1 && S.grip < A.grip && T.grip < S.grip && T.vmax < 12 && S.vmax < A.vmax);
assert(povrch('a', 'winter', 'clear').grip < povrch('a', 'summer', 'rain').grip && povrch('a', 'summer', 'rain').grip < A.grip);
assert.equal(povrch('t', 'winter', 'snow').grip, T.grip, 'tráva se nemění');

const nove = (o) => ({ x: 0, y: 0, h: 0, vx: 0, vy: 0, u: 0, w: 0, ...o });
const jed = (c, k, p, t) => { for (let i = 0; i < t * 50; i++) krok(c, { gas: false, brake: false, hb: false, steer: 0, ...k }, 0.02, p); return c; };
// plyn: rozjezd, nejvýš vmax, jede ve směru přídě
let c = jed(nove(), { gas: true }, A, 6);
assert(c.u > 20 && c.u <= A.vmax && Math.abs(c.vy) < 1e-9 && c.x > 50, `rozjezd ${c.u}`);
jed(c, { gas: true }, A, 30); assert(Math.abs(c.u - A.vmax) < 3, `vmax ${c.u}`);
// brzda: zastaví a necouvá
jed(c, { brake: true }, A, 6); assert.equal(c.u, 0); const x0 = c.x; jed(c, { brake: true }, A, 2); assert(c.x === x0 && c.vx === 0, 'couvá');
// bez plynu pomalu dojíždí
c = jed(nove({ vx: 20, u: 20 }), {}, A, 2); assert(c.u < 20 && c.u > 17, `dojíždění ${c.u}`);
// zatáčka: vlevo (−1) zatočí přídí doleva (h roste), vpravo naopak; s dobrou přilnavostí skoro nesklouzává
c = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: -1 }, A, 1); assert(c.h > 0.3, `vlevo ${c.h}`);
c = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 1 }, A, 1); assert(c.h < -0.3);
const slip = (p, hb) => { const q = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 1, hb }, p, 1); return Math.abs(q.w) / Math.hypot(q.u, q.w); };
assert(slip(A, false) < 0.12, `asfalt ${slip(A, false)}`);
assert(slip(S, false) > slip(A, false), 'šotolina klouže víc');
assert(slip(A, true) > 2 * slip(A, false) && slip(A, true) > 0.2, `ručka ${slip(A, true)}`);
// ručka v zatáčce otočí příď víc než bez ní (smyk) a zpomalí
const h1 = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 1, hb: true }, A, 0.6), h0 = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 1 }, A, 0.6);
assert(Math.abs(h1.h) > Math.abs(h0.h) && Math.hypot(h1.vx, h1.vy) < Math.hypot(h0.vx, h0.vy), 'smyk');
// tráva: rychlost spadne k vmax trávy
c = jed(nove({ vx: 30, u: 30 }), { gas: true }, T, 3); assert(c.u < T.vmax + 0.5, `tráva ${c.u}`);
// klávesové řízení se blíží k cíli rychlostí 5/s
assert.equal(hladce(0, 1, 0.1), 0.5); assert.equal(hladce(0.9, 1, 0.1), 1); assert.equal(hladce(1, -1, 0.1), 0.5);

// poloha na trati: přímka podél x po 5 m; d > 0 vlevo od směru jízdy; hledá jen v okně kolem posledního indexu
const tr = { xy: Array.from({ length: 81 }, (_, i) => [i * 5, 0]), S: Array.from({ length: 81 }, (_, i) => i * 5) };
let n = najdi(tr, 52, 3, 8); assert(n.i === 10 && Math.abs(n.s - 52) < 1e-9 && Math.abs(n.d - 3) < 1e-9 && n.tx === 1, JSON.stringify(n));
assert(najdi(tr, 52, -2, 8).d < 0, 'vpravo');
assert(najdi(tr, 300, 0, 0).i <= 40, "okno dopředu je omezené");
assert(najdi(tr, 300, 0, 0).s <= 200, "skok dál než okno se nekoná");
// smyčka vedoucí blízko sama sebe: bod u začátku s indexem u konce se nechytí na začátek
const sm = { xy: Array.from({ length: 81 }, (_, i) => (i <= 40 ? [i * 5, 0] : [(80 - i) * 5, 3])), S: Array.from({ length: 81 }, (_, i) => i * 5) };
assert(najdi(sm, 100, 1, 60).i >= 52, 'smyčka: hledá se u posledního indexu, ne u začátku');

// budovy: bod uvnitř čtverce 10×10, auto 4,1 m dlouhé narazí přídí
const B = budovy([[10, 10, 20, 10, 20, 20, 10, 20]]);
assert(vBudove(B, 15, 15) && !vBudove(B, 5, 15) && !vBudove(B, 15, 25));
assert(naraz(B, { x: 8.5, y: 15, h: 0 }) && !naraz(B, { x: 5, y: 15, h: 0 }) && !naraz(B, { x: 5, y: 15, h: Math.PI }));

// zkratka přes serpentinu: najdi() skočí o 150 m dál, postup jen o ujetou vzdálenost
let sm2 = 0; for (let i = 0; i < 60; i++) sm2 = pokrok(sm2, 150, 20, 1 / 60);
assert(sm2 < 50, 'zkratka nepřeskočí kontroly: ' + sm2);
assert.equal(pokrok(100, 100.3, 20, 1 / 60), 100.3); assert.equal(pokrok(100, 90, 20, 1 / 60), 100);
assert(pokrok(0, 100, 0, 1) > 0, 'stojící auto u cíle postoupí');

assert.equal(fmt(65.43), '1:05.4'); assert.equal(fmt(9.96), '0:10.0'); assert.equal(fmt(0), '0:00.0');
console.log('rallye OK');
