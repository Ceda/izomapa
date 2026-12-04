// doplněk svoz: nejbližší svozy části obce se počítají týmž svozDen jako mapa
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const js = fs.readFileSync(new URL('../web/js/70-animace.js', import.meta.url), 'utf8');
const svozDen = Function(js.match(/function svozDen\(z, d, wd\) \{[\s\S]*?\n  \}\n/)[0] + ' return svozDen;')();
const m = { exports: {} }; Function('module', fs.readFileSync(new URL('../doplnky/svoz/svoz.js', import.meta.url), 'utf8'))(m);
const { nejblizsi, zaDni } = m.exports;
const R = [{ casti: ['Doksy'], odpad: 'smesny', dny: [2], tydny: 2, zacatek: '2026-01-06' }, { casti: ['Doksy'], odpad: 'plast', dny: [2], tydny: 4, zacatek: '2026-01-13' },
  { casti: ['Doksy'], odpad: 'papir', dny: [2], tydny: 4, zacatek: '2026-01-27' }, { casti: ['Doksy', 'Splavy'], odpad: 'bio', dny: [5], tydny: 2, zacatek: '2026-03-13', mesice: [3, 4, 5, 6, 7, 8, 9, 10, 11] }];
const S = nejblizsi(R, 'Doksy', svozDen, 20261204).map((s) => `${s.d.toISOString().slice(5, 10)} ${s.odpad} ${s.k}`);
assert.deepEqual(S, ['12-08 smesny 4', '12-15 plast 11', '12-22 smesny 18', '12-29 papir 25', '01-05 smesny 32']);   // jako kalendář města na IV. čtvrtletí 2026
assert.equal(nejblizsi(R, 'Doksy', svozDen, 20261208)[0].k, 0);
assert.deepEqual(nejblizsi(R, 'Splavy', svozDen, 20261204).map((s) => s.d.toISOString().slice(0, 10))[0], '2027-03-12', 'bio až na jaře');
assert.deepEqual(nejblizsi(R, 'Jinde', svozDen, 20261204), []);
assert.deepEqual([0, 1, 3, 5, 24].map(zaDni), ['dnes', 'zítra', 'za 3 dny', 'za 5 dní', 'za 24 dní']);
assert.ok(/^\s*svozDen: /m.test(fs.readFileSync(new URL('../web/js/90-doplnky-api.js', import.meta.url), 'utf8')), 'Izomapa.svozDen');
console.log('ok');
