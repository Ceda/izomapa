import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// doplněk najdi_to, režim postavy: týdenní výběr místa (pražské datum, mění se v pondělí), zásah kliknutím a lišta s nápovědou
const libs = {}, plugins = {}, store = {};
const el = () => ({ style: {}, dataset: {}, hidden: false, textContent: '', setAttribute() {}, addEventListener() {}, appendChild() {}, remove() {},
  getContext: () => ({ fillRect() {}, drawImage() {} }) });
const ctx = vm.createContext({ Intl, Date, Math, JSON, document: { createElement: el, body: { appendChild() {} } },
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
  window: { Izomapa: { registerLib: (id, api) => { libs[id] = api; }, registerPlugin: (id, p) => { plugins[id] = p; } } } });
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
assert.equal(vyberMisto(mista, t('2026-12-02T10:00Z')), vyberMisto(mista, t('2026-12-06T20:00Z')), 'celý týden stejné místo');
assert.notEqual(vyberMisto(mista, t('2026-12-02T10:00Z')), vyberMisto(mista, t('2026-12-09T10:00Z')), 'další týden jiné místo');
assert.equal(vyberMisto([], 5), null);

// hpx 4 px mapy na metr: bod postavy 0,4 px mapy; zblízka sx 2 (bod 0,8 px obrazovky), oddáleně sx 0,5 (0,2 px, nekreslí se)
const xy = [1000, 1000];
assert.ok(zasah(1000, 997, xy, 4, 2), 'klik na tělo');
assert.ok(!zasah(1000, 980, xy, 4, 2), 'klik vedle');
assert.ok(!zasah(1000, 997, xy, 4, 0.5), 'oddálená mapa: postava se nekreslí, klik se nepočítá');

// celý doplněk s maketou API: všechna místa na [1000, 1000], ať nezáleží na dnešním týdnu
let frame, click, bar;
ctx.document.createElement = (tag) => { const e = el(); if (tag === 'div') bar = e; return e; };
plugins.najdi_to_postava.onInit({
  getPluginData: () => ({ postava: { nazev: 'Máchu', sprite: ['K'], barvy: { K: '#000' }, mista: [{ xy, napoveda: 'U jezera.' }, { xy, napoveda: 'U jezera.' }] } }),
  getUiSlot: () => null, toImg: (x, y, h) => [x, y - 4 * h],
  onFrame: (fn) => { frame = fn; return () => {}; }, onMapClick: (fn) => { click = fn; return () => {}; },
});
const view = (sx) => ({ sx, cw: 800, ch: 600, vis: () => true, toScreen: (x, y) => [x * sx, y * sx] });
const c2d = { fillRect() {}, drawImage() {} };
frame(c2d, view(0.5));
assert.ok(bar.hidden, 'oddáleno: lišta skrytá');
frame(c2d, view(2));
assert.ok(bar.hidden, 'zblízka, ale hledání vypnuté: lišta skrytá');
store['izo-najdito-postava-hledam'] = '1'; plugins.najdi_to_postava.onDestroy();
plugins.najdi_to_postava.onInit({
  getPluginData: () => ({ postava: { nazev: 'Máchu', sprite: ['K'], barvy: { K: '#000' }, mista: [{ xy, napoveda: 'U jezera.' }, { xy, napoveda: 'U jezera.' }] } }),
  getUiSlot: () => null, toImg: (x, y, h) => [x, y - 4 * h],
  onFrame: (fn) => { frame = fn; return () => {}; }, onMapClick: (fn) => { click = fn; return () => {}; },
});
frame(c2d, view(2));
assert.ok(!bar.hidden && /blízko! U jezera\./.test(bar.textContent), 'zblízka u postavy: nápověda');
assert.equal(click({ x: 1000, y: 980 }), false, 'klik vedle propadne mapě');
assert.equal(click({ x: 1000, y: 997 }), true, 'klik na postavu');
assert.ok(JSON.parse(store['izo-najdito-postava'])[tyden(new Date())], 'nález týdne uložený');
console.log('OK: týden od pondělí (pražské datum, přelom roku), výběr místa, zásah jen zblízka, lišta a nález');
