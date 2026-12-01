// Živí hráči: čistá logika serveru (zavody/logika.js) a klienta (knihovny/zivi_hraci, výřez mezi značkami).
import fs from 'fs'; import assert from 'assert';
import { nick, zprava, stav, skok, token, zapocti, rezim, limity, mapaZOriginu, VMAX, MAX_EXTRA } from '../zavody/logika.js';

// přezdívka
assert.strictEqual(nick('  Pepa   z\nDoks  ', 3), 'Pepa z Doks');
assert.strictEqual(nick('', 3), 'Hráč 3'); assert.strictEqual(nick(null, 4), 'Hráč 4'); assert.strictEqual(nick('x', 5), 'Hráč 5');
assert.strictEqual(nick('kurva', 6), 'Hráč 6', 'sprostá přezdívka');
assert(nick('a'.repeat(40), 1).length === 16);
assert(!nick('<script>', 1).includes('<'));
console.log('nick OK');

// zprávy a stav
assert.strictEqual(zprava('{"t":"hack"}'), null); assert.strictEqual(zprava('nejson'), null); assert.strictEqual(zprava('x'.repeat(600)), null);
assert.strictEqual(zprava('{"t":"konec"}').t, 'konec');
assert.strictEqual(stav({ hra: 'Ledni Jachta', x: 0, y: 0 }, 0), null, 'neplatné id hry');
assert.strictEqual(stav({ hra: 'ledni_jachta', x: 'a', y: 0 }, 0), null);
const s0 = stav({ hra: 'ledni_jachta', x: 1e9, y: -3.14159, smer: 7, v: 999, extra: { h: 1 } }, 1000);
assert.strictEqual(s0.x, 100000); assert.strictEqual(s0.y, -3.1); assert.strictEqual(s0.v, VMAX);
assert(Math.abs(s0.smer - Math.atan2(Math.sin(7), Math.cos(7))) < 1e-3, 'kurz do −π…π');
assert.deepStrictEqual(stav({ hra: 'a', x: 0, y: 0, extra: { s: 'x'.repeat(MAX_EXTRA) } }, 0).extra, {}, 'velké extra zahozeno');
assert.deepStrictEqual(stav({ hra: 'a', x: 0, y: 0, extra: [1] }, 0).extra, {});
console.log('stav OK');

// skok: 1 s a 50 m projde, 1 s a 200 m ne; po konci (pred = null) start kdekoli
const a = stav({ hra: 'h', x: 0, y: 0 }, 0);
assert(!skok(a, stav({ hra: 'h', x: 50, y: 0 }, 1000)));
assert(skok(a, stav({ hra: 'h', x: 200, y: 0 }, 1000)));
assert(!skok(null, stav({ hra: 'h', x: 5000, y: 0 }, 1000)));
assert(!skok(a, stav({ hra: 'jina', x: 5000, y: 0 }, 1000)), 'jiná hra = nový start');
console.log('skok OK');

// limit zpráv: dávka 5, pak 1 za s
let b = null, ok = 0;
for (let i = 0; i < 20; i++) { const r = token(b, 0); b = r.b; ok += r.ok; }
assert.strictEqual(ok, 5);
assert(!token(b, 500).ok); assert(token(b, 1000).ok);
console.log('token OK');

// denní rozpočet: prahy 70 a 90 %, reset o půlnoci UTC
const lim = limity({ DENNI_POZADAVKY: '100', DENNI_GBS: '1000000' });
assert.deepStrictEqual(limity({}), { poz: 50000, gbs: 10000 });
const t0 = Date.UTC(2026, 11, 1, 10);
let r = zapocti(null, t0, { spojeni: 69 });
assert.strictEqual(rezim(r, lim), '');
r = zapocti(r, t0 + 1, { zpravy: 20 });           // 20 zpráv = 1 požadavek
assert.strictEqual(r.poz, 70); assert.strictEqual(rezim(r, lim), 'pomaleji');
r = zapocti(r, t0 + 2, { spojeni: 20 });
assert.strictEqual(rezim(r, lim), 'jen_solo');
r = zapocti(r, Date.UTC(2026, 11, 2, 0, 0, 1), {});
assert.strictEqual(r.poz, 0); assert.strictEqual(rezim(r, lim), '', 'nový den');
// doba běhu: mezera mezi událostmi nejvýš 10 s (pak by objekt spal)
let q = zapocti(null, t0, {}); q = zapocti(q, t0 + 3000, {}); q = zapocti(q, t0 + 3600000, {});
assert.strictEqual(q.bdi, 13);
assert.strictEqual(rezim({ poz: 0, bdi: 0.9 * 8 * 100 }, { poz: 1e9, gbs: 100 }), 'jen_solo', 'GB-s = s × 0,125');
console.log('rozpocet OK');

// origin
const env = { POVOLENE_ORIGINY: 'https://mapa.cz, http://localhost:8000' };
assert.strictEqual(mapaZOriginu(env, 'https://mapa.cz'), 'mapa.cz');
assert.strictEqual(mapaZOriginu(env, 'http://localhost:8000'), 'localhost:8000');
assert.strictEqual(mapaZOriginu(env, 'https://zla.cz'), null); assert.strictEqual(mapaZOriginu(env, null), null);
assert.strictEqual(mapaZOriginu({}, 'https://mapa.cz'), null);
console.log('origin OK');

// klient: kdy poslat, dopočet polohy
const src = fs.readFileSync('knihovny/zivi_hraci/zivi_hraci.js', 'utf8');
const K = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- klient')) + 'return { maPoslat, poloha, MIN, KEEP };')();
const p = { t: 0, smer: 0, v: 10, ex: '{}' };
assert(K.maPoslat(null, { smer: 0, v: 0 }, 0), 'první hned');
assert(!K.maPoslat(p, { smer: 2, v: 10 }, 500), 'nejdřív po MIN');
assert(K.maPoslat(p, { smer: 0.3, v: 10 }, 1000), 'zatáčka');
assert(!K.maPoslat(p, { smer: 0.1, v: 11 }, 1000), 'malá změna ne');
assert(K.maPoslat(p, { smer: 0, v: 13 }, 1000), 'zrychlení');
assert(K.maPoslat(p, { smer: 0, v: 10, extra: { o: 1 } }, 1000), 'jiné extra');
assert(!K.maPoslat(p, { smer: 0, v: 10 }, 4999)); assert(K.maPoslat(p, { smer: 0, v: 10 }, 5000), 'keepalive');
assert(!K.maPoslat(p, { smer: 1, v: 10 }, 1500, 2), 'pomaleji = 2× delší rozestup');
assert(K.maPoslat(p, { smer: 2 * Math.PI - 0.3, v: 10 }, 1000), 'úhel přes 0');
assert(!K.maPoslat(p, { smer: 2 * Math.PI - 0.05, v: 10 }, 1000));
// trvalé zatáčení 90°/s při 60 fps: server (dávka 5, 1/s) nezahodí žádnou zprávu
let pp = null, tb = null, poslano = 0;
for (let ms = 0; ms < 60000; ms += 16) {
  const s = { smer: ms / 1000 * Math.PI / 2, v: 10 };
  if (K.maPoslat(pp, s, ms)) { const tk = token(tb, ms); tb = tk.b; assert(tk.ok, `zahozená zpráva v ${ms} ms`); poslano++; pp = { t: ms, smer: s.smer, v: s.v, ex: '{}' }; }
}
assert(poslano > 50 && poslano <= 61, `poslano ${poslano}`);
// dopočet: rovně po kurzu, nejvýš 12 s; skok při nové zprávě dozní
const h = { x: 0, y: 0, smer: Math.PI / 2, v: 10, t: 0, ox: 0, oy: 0 };
let [x, y] = K.poloha(h, 2000); assert(Math.abs(x) < 1e-9 && Math.abs(y - 20) < 1e-9);
[x, y] = K.poloha(h, 60000); assert(Math.abs(y - 120) < 1e-9, 'strop 12 s');
[x, y] = K.poloha({ ...h, v: 0, ox: 5, oy: 0 }, 0); assert.strictEqual(x, 5);
[x, y] = K.poloha({ ...h, v: 0, ox: 5, oy: 0 }, 3000); assert(x < 0.02);
console.log('klient OK');
