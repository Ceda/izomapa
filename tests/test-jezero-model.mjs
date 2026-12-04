import assert from 'node:assert/strict';
import fs from 'node:fs';
// odhad stavu hladiny z počasí (nastroje/jezero_model.mjs) a prostředník functions/api/jezero.js; bez sítě
import { odhad, nacti, zDenni, zdrojUrl, PRAHY } from '../nastroje/jezero_model.mjs';
import { onRequest } from '../functions/api/jezero.js';

let n = 0;
const den = () => new Date(Date.UTC(2025, 9, 1) + 864e5 * n++).toISOString().slice(0, 10);
const rada = (...useky) => { n = 0; return useky.flatMap(([dni, t, snih = 0, dest = 0]) => Array.from({ length: dni }, () => ({ den: den(), t, snih, dest }))); };
const S = (...u) => odhad(rada(...u));

// voda: teplý podzim; krátký mráz na teplou vodu nestačí (průměr za 30 dní je vysoko)
assert.equal(S([60, 8]).stav, 'voda');
assert.equal(S([40, 8], [7, -4]).stav, 'voda', 'mrazivý týden po teplém měsíci');
// led: voda vychladla a mráz se nasčítal; bez sněžení holý led
const led = S([30, 6], [30, 1], [10, -3]); assert.equal(led.stav, 'led'); assert.equal(led.zdroj, 'odhad-pocasi'); assert.equal(led.estimatedAt, rada([70, 0]).at(-1).den);
assert.equal(led.observedAt, null, 'odhad se netváří jako družicové pozorování');
// sníh jen ze sněžení po zamrznutí: sníh napadlý před ním se nepočítá
assert.equal(S([30, 6], [30, 1], [10, -3], [2, -2, 3]).stav, 'snih');
assert.equal(S([30, 6], [28, 1], [2, 1, 10], [10, -3]).stav, 'led', 'sníh před zamrznutím na ledu neleží');
// obleva: sníh roztaje dřív než led (hystereze), delší obleva vrátí vodu
const zima = [[30, 6], [30, 1], [10, -3], [2, -2, 3]];
assert.equal(S(...zima, [3, 2]).stav, 'tani', 'krátká obleva: sníh pryč, led drží a taje');
assert.equal(S(...zima, [3, 2], [2, -3]).stav, 'led', 'po oblevě znovu mrzne: holý led');
assert.equal(S(...zima, [12, 4]).stav, 'voda', 'dlouhá obleva');
assert.equal(S(...zima, [1, 0.5]).stav, 'snih', 'den těsně nad nulou stav nepřeklopí');
// vzhled ledu: první dny tenký, trocha sněhu je poprašek, souvislý sníh až od 4 cm
assert.equal(S([30, 6], [30, 1], [7, -3]).stav, 'tenky');
assert.equal(S([30, 6], [30, 1], [10, -3], [1, -2, 1.5]).stav, 'poprasek');
assert.equal(S([30, 6], [30, 1], [7, -3], [1, -2, 5]).stav, 'snih', 'sníh má přednost před tenkým ledem');
// déšť sníh ubírá
assert.equal(S([30, 6], [30, 1], [10, -3], [1, -1, 2.5], [1, -0.5, 0, 8]).stav, 'led');
// výpadek vstupů: bez čerstvých dnů ani s děravou řadou se nehádá
const d = rada(...zima); d[d.length - 1] = { ...d.at(-1), t: null };
assert.deepEqual([odhad(d).stav, odhad(d).zdroj, odhad(d).estimatedAt], ['nezname', 'vypadek', null]);
const d2 = rada(...zima); for (let i = 5; i < 20; i++) d2[i].t = null; assert.equal(odhad(d2).zdroj, 'vypadek');
const d3 = rada(...zima); d3[10].t = null; assert.equal(odhad(d3).stav, 'snih', 'jeden chybějící den nevadí');
const d4 = [...Array.from({ length: 25 }, (_, i) => ({ den: `2025-09-${i + 1}`, t: null })), ...rada(...zima)]; assert.equal(odhad(d4).stav, 'snih', 'chybějící začátek řady není výpadek');
assert.equal(odhad(rada([10, -5])).zdroj, 'malo-dat'); assert.equal(odhad(null).stav, 'nezname');
// prahy jdou nastavit
assert.equal(odhad(rada([30, 6], [30, 1], [10, -3]), { ...PRAHY, zamrz: 60 }).stav, 'voda');

// skutečná data: 32 družicových rozhodnutí voda/led z devíti zim (tests/vzorky), model na okně 68 dní do včerejška jako v provozu
const F = JSON.parse(fs.readFileSync(new URL('./vzorky/jezero_zimy.json', import.meta.url))), T0 = Date.parse(F.od);
const Z = F.dny.map(([t, snih, dest], i) => ({ den: new Date(T0 + i * 864e5).toISOString().slice(0, 10), t, snih, dest }));
const k = (den, okno = 68) => { const i = Z.findIndex((x) => x.den === den); return odhad(Z.slice(i - okno, i)).stav; };
assert.equal(F.body.length, 32); assert.equal(F.body.filter((b) => b[1] === 'led').length, 3);
for (const [den, druzice] of F.body) assert.equal(k(den) === 'voda' ? 'voda' : 'led', druzice, den);
assert.equal(k('2023-02-09'), 'voda', 'čtyři ostré mrazivé dny po teplém týdnu jezero nezamrazí');
assert.notEqual(k('2025-01-24'), 'voda', 'dlouhý mírný mráz ano');
assert.equal(k('2026-02-08'), 'tani', 'obleva vzala sníh, led drží'); assert.equal(k('2026-01-10'), 'snih'); assert.equal(k('2025-01-24'), 'tenky');
for (const zima of ['2019', '2021']) for (const md of ['-12-15', '-01-15', '-02-15']) assert.equal(k(`${+zima + (md < '-06' ? 1 : 0)}${md}`), 'voda', 'mírná zima bez ledu');
let zmen = 0; for (let i = Z.findIndex((x) => x.den === '2025-11-15'); Z[i].den < '2026-03-31'; i++) if ((odhad(Z.slice(i - 68, i)).stav === 'voda') !== (odhad(Z.slice(i - 67, i + 1)).stav === 'voda')) zmen++;
assert.equal(zmen, 2, 'zima 2025/26: jedno zamrznutí a jedno rozmrznutí, žádné kmitání');

// čtení odpovědi Open-Meteo, dnešní neúplný den se nebere; výpadek zdroje = nezname, ne voda
const om = (r) => ({ daily: { time: r.map((x) => x.den), temperature_2m_mean: r.map((x) => x.t), snowfall_sum: r.map((x) => x.snih), rain_sum: r.map((x) => x.dest) } });
assert.equal(zDenni(om(rada([3, 1])))[2].t, 1); assert.equal(zDenni({}), null);
const ok = async () => ({ ok: true, json: async () => om([...rada(...zima), { den: '2099-01-01', t: null, snih: 0, dest: 0 }]) });
assert.equal((await nacti(50.58, 14.65, { fetchFn: ok })).stav, 'snih');
for (const f of [async () => ({ ok: false, status: 503 }), async () => { throw new Error('síť'); }, async () => ({ ok: true, json: async () => ({}) })])
  assert.deepEqual([(await nacti(50.58, 14.65, { fetchFn: f })).stav], ['nezname']);
assert.ok(!zdrojUrl(50.58, 14.65).includes('snow_depth'), 'výška sněhu na souši se nepoužívá');

// prostředník: jen Česko, odpověď se cachuje pod adresou zdroje, výpadek jen krátce
const store = new Map(); let dotazu = 0;
globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, r) => { store.set(k.url, r); } } };
const puvodni = globalThis.fetch; globalThis.fetch = async () => { dotazu++; return ok(); };
const R = (q) => onRequest({ request: new Request('https://x.test/api/jezero' + q) });
assert.equal((await R('?lat=0&lon=0')).status, 400); assert.equal((await R('')).status, 400); assert.equal(dotazu, 0);
const r1 = await R('?lat=50.5812&lon=14.6501'), j1 = await r1.json();
assert.deepEqual([j1.stav, j1.zdroj, j1.verze], ['snih', 'odhad-pocasi', 1]); assert.match(r1.headers.get('cache-control'), /max-age=10800/);
await R('?lat=50.5849&lon=14.6549'); assert.equal(dotazu, 1, 'zaokrouhlení na 0,01° a cache');
globalThis.fetch = async () => { throw new Error('výpadek'); };
const r2 = await R('?lat=49.2&lon=16.6'); assert.equal((await r2.json()).stav, 'nezname'); assert.match(r2.headers.get('cache-control'), /max-age=300/);
globalThis.fetch = puvodni;
console.log('ok');
