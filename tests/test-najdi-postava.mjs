import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// doplněk najdi_to, režim postavy: týdenní výběr místa (pražské datum, mění se v pondělí) a zásah kliknutím
const libs = {};
const ctx = vm.createContext({ Intl, Date, Math, window: { Izomapa: { registerLib: (id, api) => { libs[id] = api; }, registerPlugin() {} } } });
vm.runInContext(fs.readFileSync('doplnky/najdi_to/postava.js', 'utf8'), ctx);
const { tyden, vyberMisto, zasah } = libs.najdi_to_postava;
const t = (s) => tyden(new Date(s));

assert.equal(t('1970-01-04T12:00Z') + 1, t('1970-01-05T12:00Z'), 'týden začíná pondělím');
assert.notEqual(t('2026-12-27T12:00Z'), t('2026-12-28T12:00Z'), 'neděle a pondělí jsou různé týdny');
for (const d of ['2026-12-29', '2026-12-31', '2027-01-01', '2027-01-03']) assert.equal(t(d + 'T12:00Z'), t('2026-12-28T12:00Z'), 'přes Nový rok (ISO týden 53) stejný týden');
assert.equal(t('2027-01-04T12:00Z'), t('2026-12-28T12:00Z') + 1);
assert.equal(t('2026-12-27T23:30Z'), t('2026-12-28T12:00Z'), 'v Praze už je pondělí');
assert.equal(t('2026-07-05T22:30Z'), t('2026-07-06T12:00Z'), 'letní čas: v Praze už je pondělí');

const mista = ['a', 'b', 'c'];
const w = new Date('2026-12-02T10:00Z'), w2 = new Date('2026-12-09T10:00Z');
assert.equal(vyberMisto(mista, w), vyberMisto(mista, new Date('2026-12-06T20:00Z')), 'celý týden stejné místo');
assert.notEqual(vyberMisto(mista, w), vyberMisto(mista, w2), 'další týden jiné místo');
assert.equal(vyberMisto([], w), null);

// hpx 4 px mapy na metr: bod postavy 0,4 px mapy; zblízka sx 2 (bod 0,8 px obrazovky), oddáleně sx 0,5 (0,2 px, nekreslí se)
const xy = [1000, 1000];
assert.ok(zasah(1000, 997, xy, 4, 2), 'klik na tělo');
assert.ok(!zasah(1000, 980, xy, 4, 2), 'klik vedle');
assert.ok(!zasah(1000, 997, xy, 4, 0.5), 'oddálená mapa: postava se nekreslí, klik se nepočítá');
console.log('OK: týden od pondělí (pražské datum, přelom roku), výběr místa, zásah jen zblízka');
