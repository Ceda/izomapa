import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/jezisek/jezisek.js', 'utf8');
new Function(src);
const { faze, rokAdventu } = new Function(src.slice(src.indexOf('const min ='), src.indexOf('// ---- spouštěč')) + 'return { faze, rokAdventu };')();
const D = (r, m, d, h = 12, min = 0) => ({ r, m, d, h, min });
assert.deepStrictEqual([D(2026, 11, 30), D(2026, 12, 1, 10), D(2026, 12, 24, 10), D(2026, 12, 24, 17), D(2026, 12, 24, 21), D(2027, 1, 6, 23, 59), D(2027, 1, 7, 0, 0)].map((d) => faze(d)),
  ['', 'advent', 'vecer-pred', 'vecer', 'advent', 'advent', ''], 'fáze adventu a Štědrého večera');
assert.strictEqual(faze(D(2026, 12, 24, 15, 59)), 'vecer-pred'); assert.strictEqual(faze(D(2026, 12, 24, 16, 0)), 'vecer'); assert.strictEqual(faze(D(2026, 12, 24, 20, 0)), 'advent');
assert.strictEqual(faze(D(2026, 12, 24, 18, 0), '17:00', '18:00'), 'advent', 'vlastní okno');
assert.strictEqual(rokAdventu(D(2027, 1, 2)), 2026); assert.strictEqual(rokAdventu(D(2026, 12, 5)), 2026);
console.log('jezisek OK');
// Štědrý večer: jiskra letí rovně 8 m/s mezi domy, u každého 20 s; dva domy 80 m od sebe = okruh 60 s
const kr = fs.readFileSync('doplnky/jezisek/jezisek_vecer.js', 'utf8'); new Function(kr);
const { poloha, priprav } = new Function(kr.slice(kr.indexOf('const V ='), kr.indexOf('// ---- kreslení')) + 'return { poloha, priprav };')();
const g = priprav({ n: 'Doksy', d: [[0, 0], [80, 0]] });
assert.strictEqual(g.T, 60);
const a = poloha(g, 0, 0), b = poloha(g, 0, 19.9);
assert(a.dum === 0 && b.dum === 0 && a.x === b.x && a.y === b.y && a.tw === 0, 'u domu stojí 20 s');
const c = poloha(g, 0, 25);
assert(c.dum === -1 && Math.abs(c.x - 40) < 1e-9 && c.y === 0, `v půli cesty: ${JSON.stringify(c)}`);
assert(poloha(g, 0, 30).dum === 1 && poloha(g, 0, 30).x === 80, 'druhý dům');
assert.deepStrictEqual(poloha(g, 0, 60 * 9 + 25), c, 'stejný čas = stejná poloha');
assert.notDeepStrictEqual(poloha(g, 1, 25), c, 'druhá část je posunutá');
console.log('jezisek vecer OK');
// hra: dopis ze skutečné ulice, herní hodiny, kdo kouká z okna (deterministicky)
const hr = fs.readFileSync('doplnky/jezisek/jezisek_hra.js', 'utf8'); new Function(hr);
const H = new Function(hr.slice(hr.indexOf('const rng ='), hr.indexOf('// ---- hra')) + 'return { dopis, cas, kouka, body };')();
const U = [{ n: 'Jarní', c: 'Staré Splavy', a: [[0, 0], [10, 0], [20, 0]] }, { n: 'Lesní', c: 'Doksy', a: [[100, 100], [110, 100]] }];
for (let s = 1; s < 40; s++) {
  const d = H.dopis(U, s), u = U.find((q) => q.n === d.ulice);
  assert(u && u.c === d.cast && u.a.some((p) => p[0] === d.dum[0] && p[1] === d.dum[1]), `dům je adresa té ulice: ${JSON.stringify(d)}`);
  assert(d.jmeno && d.darek && d.stred.length === 2);
}
assert.deepStrictEqual(H.dopis(U, 7), H.dopis(U, 7), 'stejný seed = stejný dopis');
{ // další dopis blízko jiskry: z 6 ulic (2 blízko, 4 za 3–5 km) jen ty do 700 m, nebo jedna ze 4 nejbližších
  const U2 = [0, 300, 3000, 3500, 4000, 5000].map((x, i) => ({ n: `U${i}`, c: 'X', a: [[x, 0], [x + 10, 0]] }));
  const vidim = new Set();
  for (let s = 0; s < 200; s++) vidim.add(H.dopis(U2, s, [0, 0]).ulice);
  assert.ok(!vidim.has('U4') && !vidim.has('U5'), `daleké ulice: ${[...vidim]}`);
  assert.ok(vidim.has('U0') && vidim.has('U1'), 'blízké ulice se losují');
  assert.ok(new Set(Array.from({ length: 200 }, (_, s) => H.dopis(U2, s).ulice)).has('U5'), 'bez polohy celá mapa');
}
assert.deepStrictEqual([0, 90, 180, 59.9].map(H.cas), ['15:00', '16:30', '18:00', '15:59']);
let kouka = 0, zmen = 0, pred = false;
for (let t = 0; t < 120; t += 0.1) { const k = H.kouka(3, t); kouka += k; zmen += k !== pred; pred = k; }
assert(kouka > 150 && kouka < 700 && zmen >= 16, `silueta 2–5 s, pauzy 3–8 s: ${kouka} ${zmen}`);
assert(!H.kouka(3, 0) && !H.kouka(3, 2.9), 'na začátku nikdo nekouká aspoň 3 s');
assert.deepStrictEqual([0, 4, 20, 40].map(H.body), [15, 14, 10, 10], 'dárek 10 b + bonus za rychlost');
console.log('jezisek hra OK');
