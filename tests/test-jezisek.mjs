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
