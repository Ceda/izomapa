import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/bruslar/bruslar.js', 'utf8');
const { lidi, praska, propad, startBod, krok, DAV_N, PROPAD_T, VMAX } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { lidi, praska, propad, startBod, krok, DAV_N, PROPAD_T, VMAX };')();
// čtvercové jezero 200 × 200 m
const A = { box: [0, 0, 200, 200], inside: (x, y) => x > 0 && x < 200 && y > 0 && y < 200, dist: (x, y) => Math.min(x, y, 200 - x, 200 - y),
  near: (x, y) => { const d = [x, y, 200 - x, 200 - y], m = d.indexOf(Math.min(...d)); return [[0, y], [x, 0], [200, y], [x, 200]][m]; } };
// dav: hráč + bruslaři do 8 m; sražení (skryt_do) a jiné druhy se nepočítají
const L = [{ kind: 'br', x: 3, y: 0 }, { kind: 'br', x: 0, y: 7.9 }, { kind: 'br', x: -5, y: -5 }, { kind: 'br', x: 9, y: 0 }, { kind: 'lj', x: 1, y: 1 }, { kind: 'br', x: 1, y: 1, skryt_do: Date.now() + 1e5 }];
assert.strictEqual(lidi(L, 0, 0), 4, 'hráč a tři bruslaři do 8 m');
assert.strictEqual(lidi([], 0, 0), 1, 'sám');
assert.strictEqual(DAV_N, 4);
console.log('lidi OK');
// praskání: v hloučku 2 s vydrží, déle ne; po odjezdu se led vzpamatuje dvakrát rychleji
let tl = 0, t = 0;
while (!propad(tl) && t < 10) { tl = praska(tl, 4, 0.05); t += 0.05; }
assert(t > PROPAD_T && t < PROPAD_T + 0.11, `propad za ${t} s`);
tl = 0; for (let i = 0; i < 30; i++) tl = praska(tl, 4, 0.05);   // 1,5 s v hloučku
for (let i = 0; i < 10; i++) tl = praska(tl, 3, 0.05);            // 0,5 s mimo (3 lidé ještě nepraskají)
assert(Math.abs(tl - 0.5) < 1e-9, `led se vzpamatoval na ${tl}`);
for (let i = 0; i < 25; i++) tl = praska(tl, 4, 0.05);   // dalších 1,25 s: dohromady 1,75 s
assert(!propad(tl), 'po odjezdu se počítá znovu');
assert.strictEqual(praska(0, 1, 1), 0, 'sám led nepraská');
console.log('praska OK');
// jízda: s plným odrazem přímo ke břehu a pak pořád dokola zůstane na ledu, u břehu se odrazí
const s = { x: 100, y: 100, h: 0, v: 0, oto: 0, rovne: 0 };
let breh = 0;
for (let i = 0; i < 3000; i++) {
  const k = { up: true, left: i > 1500 && i % 400 < 100, right: false, down: false, action: false };
  if (krok(s, k, 0.05, A) === 'breh') breh++;
  assert(A.inside(s.x, s.y) && A.dist(s.x, s.y) >= 2 - 1e-9, `mimo led ${s.x},${s.y}`);
  assert(s.v <= VMAX + 1e-9);
}
assert(breh > 0, 'k břehu dojel');
console.log('krok OK');
// figury: držet doleva = kruh 360° (kruh+), na místě s mezerníkem = piruet; střídání stran oblouk nezačne
const f = (k, n, v = 4) => { const p = { x: 100, y: 100, h: 0, v, oto: 0, rovne: 0 }, F = []; for (let i = 0; i < n; i++) { p.v = v; const r = krok(p, k, 0.02, A); if (r && r !== 'breh') F.push(r); } return F; };
assert.deepStrictEqual(f({ left: true }, 600).slice(0, 1), ['kruh+']);
assert.deepStrictEqual(f({ right: true }, 600).slice(0, 1), ['kruh-']);
assert.strictEqual(f({ action: true }, 100, 0)[0], 'piruet');
assert.deepStrictEqual(f({ left: true }, 20).concat(f({ right: true }, 20)), [], 'krátké oblouky nejsou figura');
console.log('figury OK');
// start: nejbližší bod na ledu aspoň 20 m od břehu, z pevniny i mimo hlouček
const p = startBod(A, -50, 100, 20);
assert(A.inside(...p) && A.dist(...p) >= 20 && Math.abs(p[0] - 20) < 6, `start ${p}`);
const q = startBod(A, 100, 100, 20, (x, y) => Math.hypot(x - 100, y - 100) > 25);
const dq = Math.hypot(q[0] - 100, q[1] - 100);
assert(dq > 25 && dq <= 30.01, `start mimo hlouček ${q}`);
assert.strictEqual(startBod({ ...A, inside: () => false }, 0, 0, 20), null);
console.log('startBod OK');
