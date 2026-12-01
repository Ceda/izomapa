// Minihra „Lov na Lochnesku“: ISO týden podle pražského data, kolo ze seedu týdne (stejný týden = stejné kolo, místa na vodě
// aspoň 20 m od břehu), body podle reakce, časování animace a zásah kliknutím
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/lov_lochnesky/lov_lochnesky.js', 'utf8');
const { tyden, rozvrh, body, ntZ, zasah, NKOLO, BREH } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { tyden, rozvrh, body, ntZ, zasah, NKOLO, BREH };')();

// ISO týden podle pražského času (malé w kvůli žebříčku)
const praha = (s) => Date.parse(s);
assert.equal(tyden(praha('2026-12-01T12:00:00+01:00')), '2026-w49');
assert.equal(tyden(praha('2026-11-30T00:30:00+01:00')), '2026-w49', 'pondělí po půlnoci v Praze');
assert.equal(tyden(praha('2026-11-29T23:30:00+01:00')), '2026-w48', 'neděle večer');
assert.equal(tyden(praha('2027-01-01T12:00:00+01:00')), '2026-w53', 'Nový rok 2027 patří do 53. týdne 2026');
assert.equal(tyden(praha('2026-01-01T12:00:00+01:00')), '2026-w01');
assert.equal(tyden(praha('2025-12-29T12:00:00+01:00')), '2026-w01', 'pondělí 29. 12. 2025 je už 1. týden 2026');
assert.match(tyden(Date.now()), /^[a-z0-9_-]{1,40}$/, 'název tabulky žebříčku');

// jezero 600 × 600 m s ostrovem 100 × 100 m uprostřed
const box = (x, y, a) => Math.abs(x) < a && Math.abs(y) < a, hran = (x, y, a) => Math.abs(a - Math.max(Math.abs(x), Math.abs(y)));
const voda = { box: [-300, -300, 300, 300], inside: (x, y) => box(x, y, 300) && !box(x, y, 50), dist: (x, y) => Math.min(hran(x, y, 300), hran(x, y, 50)) };
const A = rozvrh('2026-w49', voda), B = rozvrh('2026-w49', voda), C = rozvrh('2026-w50', voda);
assert.equal(A.length, NKOLO);
assert.deepStrictEqual(A, B, 'stejný týden, jiné kolo');
assert.notDeepStrictEqual(A, C, 'jiný týden, stejné kolo');
let klamu = 0;
for (const w of ['2026-w49', '2026-w50', '2026-w51', '2027-w01', '2027-w02']) {
  const R = rozvrh(w, voda);
  assert.equal(R[0].druh, 'nes', 'první vynoření není Lochneska');
  R.forEach((e, i) => {
    assert(voda.inside(e.x, e.y) && voda.dist(e.x, e.y) >= BREH, `${w}: místo ${i} u břehu (${voda.dist(e.x, e.y).toFixed(1)} m)`);
    assert(e.d >= 3 && e.d <= 5, `${w}: doba nad vodou ${e.d}`);
    if (i) { const mez = e.t - R[i - 1].t - R[i - 1].d; assert(mez >= 2 && mez <= 8, `${w}: pauza ${mez}`); }
    assert(['nes', 'kachna', 'pneu'].includes(e.druh));
    if (e.druh !== 'nes') klamu++;
  });
}
assert(klamu > 0 && klamu < 25, `kachny a pneumatiky jen občas: ${klamu} z 50`);
// moc malé jezero (všude blíž než 20 m od břehu): kolo není
assert.equal(rozvrh('2026-w49', { box: [-15, -15, 15, 15], inside: (x, y) => box(x, y, 15), dist: (x, y) => hran(x, y, 15) }), null);

// body: rychlá reakce víc, klesají s časem a neklesnou pod minimum
assert.equal(body(0, 4), 100); assert.equal(body(4, 4), 20); assert.equal(body(9, 4), 20);
assert(body(1, 4) > body(2, 4) && body(2, 4) > body(3, 4), 'body neklesají s časem');

// animace: od vynoření (0) přes krk nahoru (6) rovnou do ponoru, konec kola = pod vodou (19); výpad (6,5–14) se přeskočí
for (const d of [3, 4, 5]) {
  assert.equal(ntZ(0, d), 0); assert(Math.abs(ntZ(d - 1e-9, d) - 19) < 1e-6, `konec ${d}`);
  for (let tl = 0; tl < d; tl += 0.05) { const n = ntZ(tl, d); assert(n <= 6 || n >= 15, `výpad v ${tl}`); }
}

// zásah: kolem příšery nad hladinou ano, daleko a hluboko pod ní ne
assert(zasah(100, 90, 100, 100, 40, 30)); assert(zasah(119, 71, 100, 100, 40, 30));
assert(!zasah(125, 90, 100, 100, 40, 30)); assert(!zasah(100, 65, 100, 100, 40, 30)); assert(!zasah(100, 110, 100, 100, 40, 30));
console.log('lov_lochnesky OK');
