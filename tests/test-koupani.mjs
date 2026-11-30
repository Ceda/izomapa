// Kvalita koupací vody: parser KHS a párování (nastroje/koupani.mjs) na uloženém výřezu stránky a prostředník functions/api/koupani.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { khsParse, sparuj, mzdMista, spoj, datum } from '../nastroje/koupani.mjs';

const HTML = fs.readFileSync(new URL('./vzorky/khs_koupani.html', import.meta.url), 'utf8');
const k = khsParse(HTML);
assert.equal(k['vodni-nadrz-harcov'].odber, null, 'místo bez odběru nevezme odběr souseda');
assert.deepEqual(k['machovo-jezero-doksy'], { nazev: 'Máchovo jezero – Doksy', odber: { datum: '2026-08-24', stupen: 3, teplota: 21.3, pozn: 'výskyt sinic' } });
assert.deepEqual(k['hamr-na-jezere'].odber, { datum: '2026-08-24', stupen: 5, teplota: null, pozn: 'zákaz koupání' });
assert.equal(k['vodni-nadrz-mseno-jablonec-nad-nisou'].odber.teplota, 19.7);
assert.equal(sparuj('Máchovo jezero - pláž hotelu Port', k), 'machovo-jezero-plaz-u-hotelu-port');
assert.equal(sparuj('Máchovo jezero - Borný', k), null);
assert.equal(sparuj('Máchovo jezero - Doksy', k), 'machovo-jezero-doksy');
assert.equal(sparuj('Máchovo jezero - Kluček', { 'machovo-jezero-klucek': { nazev: 'Máchovo jezero – Klůček' } }), 'machovo-jezero-klucek');
assert.equal(datum('31. 2. 2026'), null); assert.equal(datum('24.08.2026'), '2026-08-24');

const F = [{ attributes: { title: 'Máchovo jezero - Doksy', lastEvaluationDate: '17.08.2026', lastEvaluationResult: '2', province: 'Liberecký kraj' }, geometry: { x: 14.6467, y: 50.5753 } },
  { attributes: { title: 'Bez polohy' }, geometry: null }, { attributes: { title: 'Zlý stupeň', lastEvaluationResult: '12' }, geometry: { x: 14.6, y: 50.5 } }];
const m = mzdMista(F);
assert.equal(m.length, 2); assert.equal(m[0].datum, '2026-08-17'); assert.equal(m[0].stupen, 2); assert.equal(m[1].stupen, null, 'stupeň jen 1–5');
const r = spoj(m.slice(0, 1), k)[0];
assert.deepEqual([r.datum, r.stupen, r.teplota, r.zdroj], ['2026-08-24', 3, 21.3, 'khs']); assert.ok(r.url.endsWith('/machovo-jezero-doksy'));
assert.deepEqual(spoj([m[0], m[0]], k).map((x) => x.zdroj).sort(), ['khs', 'mzd'], 'jedno místo KHS nejvýš k jednomu místu MZd');
assert.equal(spoj(m.slice(0, 1), null)[0].teplota, null, 'bez KHS zůstanou data MZd');

// prostředník: mock fetch a caches.default (jako tests/test-pluhy.mjs)
const store = new Map(); let calls = [], khsDown = false;
globalThis.caches = { default: { match: async (q) => store.get(q.url)?.clone(), put: async (q, v) => { store.set(q.url, v); } } };
globalThis.fetch = async (u, o) => {
  calls.push(String(u)); assert.equal(o.headers['user-agent'], 'izomapa-koupani/1.0'); assert.ok(o.signal, 'timeout');
  if (String(u).includes('geoportal.mzcr.cz')) {
    assert.match(String(u), /geometry=14\.6%2C50\.55%2C14\.7%2C50\.6/, 'dotaz jen na výřez mapy');
    return new Response(JSON.stringify({ features: F.slice(0, 1) }));
  }
  return khsDown ? new Response('busy', { status: 503 }) : new Response(HTML);
};
const { onRequest } = await import('../functions/api/koupani.js');
const ask = (q) => onRequest({ request: new Request('http://x/api/koupani' + q) });
const Q = '?lamin=50.55&lamax=50.6&lomin=14.6&lomax=14.7';
let res = await ask(Q), d = await res.json();
assert.equal(res.status, 200); assert.match(res.headers.get('cache-control'), /max-age=10800/);
assert.equal(d.mista.length, 1); assert.equal(d.mista[0].teplota, 21.3); assert.ok(!Number.isNaN(Date.parse(d.stazeno))); assert.equal(d.chyba_khs, undefined);
assert.equal(calls.length, 2); await ask(Q); assert.equal(calls.length, 2, 'druhý dotaz z cache');
assert.equal((await ask('?lamin=x')).status, 400);
assert.equal((await ask('?lamin=49&lamax=51&lomin=14&lomax=15')).status, 400, 'příliš velký výřez');
assert.equal((await ask('?lamin=40&lamax=40.1&lomin=14&lomax=14.1')).status, 400, 'mimo Česko');
store.clear(); khsDown = true;
res = await ask(Q); d = await res.json();
assert.equal(d.chyba_khs, true); assert.equal(d.mista[0].stupen, 2, 'bez KHS data MZd'); assert.match(res.headers.get('cache-control'), /max-age=900/);
store.clear(); globalThis.fetch = async () => { throw new DOMException('timeout', 'TimeoutError'); };
res = await ask(Q); assert.deepEqual(await res.json(), { mista: [], chyba: 'mzd' }, 'výpadek MZd'); assert.match(res.headers.get('cache-control'), /max-age=300/);
const worker = (await import('../hlaseni/worker.js')).default;
assert.equal((await worker.fetch(new Request('http://x/api/koupani?lamin=x'), {})).status, 400, 'worker posílá /api/koupani na prostředníka');
console.log('OK: parser KHS, párování, MZd, prostředník (výřez, cache, výpadek KHS i MZd), worker');
