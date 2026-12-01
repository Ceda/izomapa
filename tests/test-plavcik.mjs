import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/plavcik/plavcik.js', 'utf8');
const L = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { rng, HRANICE, KRUH, stanoviste, bojky, novaHra, interval, limit, krok, zachran, nalehavy };')();
const { HRANICE, KRUH, stanoviste, bojky, novaHra, interval, limit, krok, zachran, nalehavy } = L;
// pláž: pás x −100…100, y −10…0; jezero y 0…200 (x −200…200)
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const A = { inside: (x, y) => x > -100 && x < 100 && y > -10 && y < 0, near: (x, y) => [cl(x, -100, 100), y > -5 ? 0 : -10], dist: (x, y) => Math.hypot(x - cl(x, -100, 100), y - cl(y, -10, 0)) };
const V = { inside: (x, y) => x > -200 && x < 200 && y > 0 && y < 200, dist: (x, y) => Math.min(x + 200, 200 - x, y, 200 - y) };
const den = { night: 0, weather: 'clear', vitr: 1 };
// stanoviště na kraji pláže u vody, bójky na vodě HRANICE m od pláže
const st = stanoviste(A, V, 30, -50);
assert(st && Math.abs(st[1]) < 1e-9 && Math.abs(st[0] - 30) < 5, `stanoviště ${st}`);
assert.strictEqual(stanoviste(A, { ...V, inside: () => false }, 30, -50), null, 'bez vody není kde hlídat');
const B = bojky(A, V, ...st);
assert(B.length >= 8, `málo bójek ${B.length}`);
for (const b of B) assert(V.inside(...b) && Math.abs(A.dist(...b) - HRANICE) <= 0.5);
console.log('bojky OK');
// stejný seed = stejné kolo; plavci ve vodě v koupališti
const G1 = novaHra(42, A, V, ...st), G2 = novaHra(42, A, V, ...st);
assert.deepStrictEqual(G1.plavci, G2.plavci); assert.strictEqual(G1.plavci.length, 6);
for (const s of G1.plavci) assert(V.inside(s.x, s.y) && A.dist(s.x, s.y) >= 4 && A.dist(s.x, s.y) <= HRANICE - 8 && Math.hypot(s.x - st[0], s.y - st[1]) <= 50);
const prubeh = (seed) => { const G = novaHra(seed, A, V, ...st), ev = []; for (let k = 0; k < 600; k++) { krok(G, 0.05, den, A, V); for (const s of G.plavci) if (s.st !== 'plave') ev.push(`${k}:${s.k}:${s.st}`); } return ev.join(); };
assert.strictEqual(prubeh(7), prubeh(7), 'stejný seed, jiné příhody');
assert.notStrictEqual(prubeh(7), prubeh(8));
console.log('novaHra OK');
// limit ~8 s za jasného dne, s časem a za tmy, v dešti a v bouřce kratší; příhody s časem častěji
assert.strictEqual(limit(0, den), 8);
assert(limit(300, den) < limit(0, den) && limit(1e4, den) >= 5);
assert(limit(0, { ...den, night: 0.6 }) < 8 && limit(0, { ...den, weather: 'rain' }) < 8 && limit(0, { ...den, weather: 'rain', vitr: 3 }) < limit(0, { ...den, weather: 'rain' }));
assert(interval(300, 0.5) < interval(0, 0.5) && interval(1e4, 0) >= 1.8);
console.log('limit OK');
// topící: nikdo ho nezachrání do limitu = konec kola; záchrana kruhem do KRUH m, dál člunem; víc bodů než píšťalka
const topi = (G, i) => { const s = G.plavci[i]; s.st = 'topi'; s.t = 0; s.lim = limit(G.t, den); G.dalsi = 1e9; return s; };
let G = novaHra(1, A, V, ...st); topi(G, 0);
for (let k = 0; k < 200 && !G.konec; k++) krok(G, 0.05, den, A, V);
assert(G.konec && G.t > 7.9 && G.t < 8.2, `konec po ${G.t} s`);
assert.strictEqual(zachran(G, 0, ...st), null, 'po konci se nezachraňuje');
G = novaHra(1, A, V, ...st); const s = topi(G, 0);
s.x = st[0]; s.y = KRUH - 1; let r = zachran(G, 0, ...st); assert(r.typ === 'kruh' && r.body > 100);
topi(G, 0); s.x = st[0]; s.y = KRUH + 5; r = zachran(G, 0, ...st); assert.strictEqual(r.typ, 'clun');
for (let k = 0; k < 400; k++) krok(G, 0.05, den, A, V);
assert(!G.konec && G.zachr === 2, 'zachráněný už neukončí kolo');
// za bójky: plave ven, po VEN_MAX s za nimi se začne topit; píšťalka vrátí, body méně než záchrana
G = novaHra(3, A, V, ...st); G.dalsi = 1e9; const w = G.plavci[1]; w.st = 'ven';
for (let k = 0; k < 2000 && !w.za; k++) krok(G, 0.05, den, A, V);
assert(w.za && A.dist(w.x, w.y) > HRANICE, 'doplaval za bójky');
assert.strictEqual(nalehavy(G), 1);
r = zachran(G, 1, ...st); assert(r.typ === 'pistalka' && r.body === 30 && r.body < 100 && w.st === 'zpet');
for (let k = 0; k < 2000 && w.st !== 'plave'; k++) krok(G, 0.05, den, A, V);
assert(w.st === 'plave' && Math.hypot(w.x - w.hx, w.y - w.hy) < 0.6, 'vrátil se na své místo');
G.dalsi = 1e9; w.st = 'ven'; w.t = 0;
for (let k = 0; k < 2000 && w.st === 'ven'; k++) krok(G, 0.05, den, A, V);
assert.strictEqual(w.st, 'topi', 'za bójkami ho přejdou síly');
G.plavci[2].st = 'ven'; assert.strictEqual(nalehavy(G), 1, 'topící má přednost');
assert.strictEqual(zachran(G, 3, ...st), null, 'klik na plavajícího nic');
console.log('zachran OK');
