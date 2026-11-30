// Kvalita koupací vody: parser KHS a párování (nastroje/koupani.mjs) na uloženém výřezu stránky a prostředník functions/api/koupani.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { khsParse, podobnost, mzdMista, spoj, datum } from '../nastroje/koupani.mjs';

const HTML = fs.readFileSync(new URL('./vzorky/khs_koupani.html', import.meta.url), 'utf8');
const k = khsParse(HTML);
assert.equal(k['vodni-nadrz-harcov'].odber, null, 'místo bez odběru nevezme odběr souseda');
assert.deepEqual(k['machovo-jezero-doksy'], { nazev: 'Máchovo jezero – Doksy', odber: { datum: '2026-08-24', stupen: 3, teplota: 21.3, pozn: 'výskyt sinic' } });
assert.deepEqual(k['hamr-na-jezere'].odber, { datum: '2026-08-24', stupen: 5, teplota: null, pozn: 'zákaz koupání' });
assert.equal(k['vodni-nadrz-mseno-jablonec-nad-nisou'].odber.teplota, 19.7);
const LK = 'Liberecký kraj', M = (nazev, kraj = LK) => ({ nazev, lat: 50, lon: 14, datum: null, stupen: null, kraj });
const url = (mm, kk = k) => spoj(mm, kk).map((x) => x.url.replace(/.*\//, ''));
assert.deepEqual(url([M('Máchovo jezero - pláž hotelu Port')]), ['machovo-jezero-plaz-u-hotelu-port']);
assert.deepEqual(url([M('Máchovo jezero - Borný')]), [''], 'Borný se Doksy nespáruje');
assert.deepEqual(url([M('Máchovo jezero - Doksy')]), ['machovo-jezero-doksy']);
assert.ok(podobnost('Máchovo jezero - Kluček', 'Máchovo jezero – Klůček') >= 0.6);
assert.deepEqual(url([M('Máchovo jezero - Doksy', 'Ústecký kraj')]), [''], 'KHS Liberec jen pro Liberecký kraj');
// párování od nejlepší dvojice: „pláž“ sama by po řadě vzala „pláž sever“ a pro „pláž sever“ by nic nezbylo
const K2 = { sever: { nazev: 'Jezero Doksy pláž sever', odber: null }, velka: { nazev: 'Jezero Doksy pláž velká jih', odber: null } };
assert.deepEqual(url([M('Jezero Doksy pláž'), M('Jezero Doksy pláž sever')], K2).sort(), ['sever', 'velka']);
assert.equal(khsParse('<li><a href="/koupaci-sezona/x">A &#99999999; B</a></li>').x.nazev, 'A \ufffd B', 'neplatná entita nespadne');
assert.equal(datum('31. 2. 2026'), null); assert.equal(datum('24.08.2026'), '2026-08-24');

const R = mzdMista(JSON.parse(fs.readFileSync(new URL('./vzorky/mzd_koupani.json', import.meta.url), 'utf8')).features);   // skutečná odpověď ArcGIS 30. 11. 2026
assert.equal(R.length, 5); assert.ok(R.every((x) => x.datum === '2026-08-24' && x.stupen === 3 && x.kraj === LK && x.lat > 50.5 && x.lon > 14.6));
assert.equal(spoj(R, k).filter((x) => x.zdroj === 'khs').length, 2, 've výřezu KHS jsou jen Doksy a Port');
const F = [{ attributes: { title: 'Máchovo jezero - Doksy', lastEvaluationDate: '17.08.2026', lastEvaluationResult: '2', province: 'Liberecký kraj' }, geometry: { x: 14.6467, y: 50.5753 } },
  { attributes: { title: 'Bez polohy' }, geometry: null }, { attributes: { title: 'Zlý stupeň', lastEvaluationResult: '12' }, geometry: { x: 14.6, y: 50.5 } }];
const m = mzdMista(F);
assert.equal(m.length, 2); assert.equal(m[0].datum, '2026-08-17'); assert.equal(m[0].stupen, 2); assert.equal(m[1].stupen, null, 'stupeň jen 1–5');
const r = spoj(m.slice(0, 1), k)[0];
assert.deepEqual([r.datum, r.stupen, r.teplota, r.zdroj], ['2026-08-24', 3, 21.3, 'khs']); assert.ok(r.url.endsWith('/machovo-jezero-doksy'));
assert.deepEqual(spoj([m[0], m[0]], k).map((x) => x.zdroj).sort(), ['khs', 'mzd'], 'jedno místo KHS nejvýš k jednomu místu MZd');
assert.equal(spoj(m.slice(0, 1), null)[0].teplota, null, 'bez KHS zůstanou data MZd');

// prostředník: mock fetch a caches.default (jako tests/test-pluhy.mjs)
const store = new Map(); let calls = [], khsDown = false, khsPrazdna = false;
globalThis.caches = { default: { match: async (q) => store.get(q.url)?.clone(), put: async (q, v) => { store.set(q.url, v); } } };
globalThis.fetch = async (u, o) => {
  calls.push(String(u)); assert.equal(o.headers['user-agent'], 'izomapa-koupani/1.0'); assert.ok(o.signal, 'timeout');
  if (String(u).includes('geoportal.mzcr.cz')) {
    assert.match(String(u), /geometry=14\.6%2C50\.(55|45)%2C14\.7%2C50\.6&/, 'dotaz jen na výřez mapy zaokrouhlený ven na 0,01°');
    return new Response(JSON.stringify({ features: F.slice(0, 1) }));
  }
  return khsDown ? new Response('busy', { status: 503 }) : new Response(khsPrazdna ? '<li><a href="/koupaci-sezona/x">X</a></li>' : HTML);
};
const { onRequest } = await import('../functions/api/koupani.js');
const ask = (q) => onRequest({ request: new Request('http://x/api/koupani' + q) });
const Q = '?lamin=50.55&lamax=50.6&lomin=14.6&lomax=14.7';
let res = await ask(Q), d = await res.json();
assert.equal(res.status, 200); assert.match(res.headers.get('cache-control'), /max-age=10800/);
assert.equal(d.mista.length, 1); assert.equal(d.mista[0].teplota, 21.3); assert.ok(!Number.isNaN(Date.parse(d.stazeno))); assert.equal(d.chyba_khs, undefined);
assert.equal(calls.length, 2); await ask(Q); assert.equal(calls.length, 2, 'druhý dotaz z cache');
await ask('?lamin=50.5500001&lamax=50.6&lomin=14.6&lomax=14.7'); assert.equal(calls.length, 2, 'drobná změna výřezu jde do téže cache');
await ask('?lamin=50.45&lamax=50.6&lomin=14.6&lomax=14.7'); assert.equal(calls.length, 3, 'jiný výřez: jen MZd, stránka KHS z vlastní cache');
assert.equal((await ask('?lamin=x')).status, 400);
assert.equal((await ask('?lamin=49&lamax=51&lomin=14&lomax=15')).status, 400, 'příliš velký výřez');
assert.equal((await ask('?lamin=40&lamax=40.1&lomin=14&lomax=14.1')).status, 400, 'mimo Česko');
store.clear(); khsDown = true;
res = await ask(Q); d = await res.json();
assert.equal(d.chyba_khs, true); assert.equal(d.mista[0].stupen, 2, 'bez KHS data MZd'); assert.match(res.headers.get('cache-control'), /max-age=900/);
store.clear(); khsDown = false; khsPrazdna = true;
assert.equal((await (await ask(Q)).json()).chyba_khs, true, 'stránka KHS bez jediného odběru = chyba, ne prázdná data');
store.clear(); globalThis.fetch = async () => { throw new DOMException('timeout', 'TimeoutError'); };
res = await ask(Q); assert.deepEqual(await res.json(), { mista: [], chyba: 'mzd' }, 'výpadek MZd'); assert.match(res.headers.get('cache-control'), /max-age=300/);
const worker = (await import('../hlaseni/worker.js')).default;
assert.equal((await worker.fetch(new Request('http://x/api/koupani?lamin=x'), {})).status, 400, 'worker posílá /api/koupani na prostředníka');
console.log('OK: parser KHS, párování, MZd, prostředník (výřez, cache, výpadek KHS i MZd), worker');
