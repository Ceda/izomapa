import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/penalty/penalty.js', 'utf8');
const { brany, vyhodnot, kop, GW } = new Function(src.slice(src.indexOf('const GW'), src.indexOf('// ---- kreslení')) + 'return { brany, vyhodnot, kop, GW };')();
// brány jako prep.py: hřiště čtverce -1,0 v Doksech (sport ve scéně) a jeho props.goal [x, y, a] ve stejných souřadnicích
const B = brany([499.48, 813.3, 3.04, 101.55, 69.7]), GOAL = [[550.0, 807.95, 4.607], [449.0, 818.66, 1.465]];
for (const [x, y, a] of GOAL) {
  const b = B.find((q) => Math.hypot(q.x - x, q.y - y) < 0.25);
  assert(b, `brána ${x},${y} chybí: ${JSON.stringify(B)}`);
  assert(Math.abs(Math.atan2(Math.sin(b.a - a), Math.cos(b.a - a))) < 0.01, 'natočení brány');
  const sx = b.x - 11 * b.o[0] - 499.48, sy = b.y - 11 * b.o[1] - 813.3;
  assert(Math.hypot(sx, sy) < 101.55 / 2 - 10, 'pokutová značka leží na hřišti');
  assert(Math.abs(b.e[0] * b.o[0] + b.e[1] * b.o[1]) < 1e-9, 'e kolmo na o');
}
// vyhodnocení podle místa, kde míč protne čáru brány
assert.strictEqual(vyhodnot(0, 1, 3, 1, 0.9), 'gol');
assert.strictEqual(vyhodnot(-3, 0.3, 2.6, 0.4, 0.9), 'gol');
assert.strictEqual(vyhodnot(GW, 1, 0, 1, 0.9), 'tyc');
assert.strictEqual(vyhodnot(1, 2.4, 0, 1, 0.9), 'tyc');
assert.strictEqual(vyhodnot(5, 1, 0, 1, 0.9), 'vedle');
assert.strictEqual(vyhodnot(0, 3, 0, 1, 0.9), 'vedle');
assert.strictEqual(vyhodnot(2.5, 1, 2.3, 1, 0.75), 'chycen');
// kopy: dobrá síla do rohu většinou gól, přesila přes, slabý kop do středu chycen
const R = (n, f) => { const c = {}; for (let i = 0; i < n; i++) { const r = kop(...f(i)).vysledek; c[r] = (c[r] || 0) + 1; } return c; };
const rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
const dobre = R(2000, () => [3.2 * (rnd() < 0.5 ? -1 : 1), 1.1, 0.6 + 0.2 * rnd(), rnd(), rnd(), rnd(), rnd()]);
assert(dobre.gol > 1000 && dobre.gol < 1800, `dobré kopy: ${JSON.stringify(dobre)}`);
assert(R(500, () => [0, 1.95, 1, rnd(), rnd(), rnd(), rnd()]).vedle > 450, 'přesila na šibenici má jít přes');
assert.strictEqual(kop(0, 0.3, 0.2, 0.5, 0.5, 0.9, 0.5).vysledek, 'chycen', 'slabý kop doprostřed');
console.log('penalty OK', dobre);
