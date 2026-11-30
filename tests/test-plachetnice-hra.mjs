import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/plachetnice/plachetnice.js', 'utf8');
const { polara, polA, trat, NOGO, uhel, optOtez, trimF, LODE, cilV, naklon } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { polara, polA, trat, NOGO, uhel, optOtez, trimF, LODE, cilV, naklon };')();
const rad = (d) => d * Math.PI / 180, WD = [1, 0];
// polára a otěž (kopie z lední jachty): proti větru stojí, souměrná
assert.strictEqual(polara(Math.PI, WD), 0); assert(polara(Math.PI / 2, WD) > 0.9);
assert(Math.abs(uhel(Math.PI, WD)) < 1e-9 && Math.abs(uhel(0, WD) - Math.PI) < 1e-9);
assert(Math.abs(optOtez(rad(45)) - 0.9) < 1e-9 && Math.abs(optOtez(rad(90)) - 0.55) < 1e-9 && optOtez(rad(170)) === 0.15);
assert.strictEqual(trimF(0.5, 0.5), 1); assert(Math.abs(trimF(0, 0.9) - 0.45) < 1e-9);
assert(trimF(0, 0.9, LODE.optimist.tol) > trimF(0, 0.9, LODE.laser.tol), 'Optimist odpouští špatnou otěž');
console.log('polara a otez OK');
// lodě: katamarán nejrychlejší napříč větru, Optimist nejpomalejší, ale otočí se nejrychleji; obrat přes vítr nejhorší katamarán
const v = (t, d) => cilV(LODE[t], 1.5, rad(d), optOtez(rad(d)));
assert(v('katamaran', 100) > v('laser', 100) && v('laser', 100) > v('optimist', 100), 'pořadí napříč větru');
assert(v('laser', 170) >= v('katamaran', 170) * 0.9, 'po větru katamarán bez výhody');
assert.strictEqual(v('laser', 20), 0, 'proti větru nejede');
assert(LODE.optimist.otoc > LODE.laser.otoc && LODE.laser.otoc > LODE.katamaran.otoc);
assert(LODE.katamaran.obrat > LODE.laser.obrat && LODE.laser.obrat > LODE.optimist.obrat);
for (const t in LODE) assert(cilV(LODE[t], 3, rad(110), optOtez(rad(110))) <= 10, `${t} rozumná rychlost`);
// převržení: Laser v silném větru s přitaženou plachtou ano, povolená ne; slabý vítr ne; Optimist nikdy
assert(naklon(2, rad(90), 1) > LODE.laser.prevrh, 'Laser silný vítr přitažená');
assert(naklon(2, rad(90), 0.25) < LODE.laser.prevrh, 'povolení pomůže');
assert(naklon(1, rad(90), 1) < LODE.laser.prevrh, 'mírný vítr (3 m/s)');
assert(naklon(3, rad(90), 1) < LODE.optimist.prevrh);
assert.strictEqual(naklon(3, rad(20), 1), 0, 'v mrtvém úhlu plachta třepotá');
console.log('lode OK');
// trať: čtverec 400 m, start uprostřed, 4 bójky na vodě a dost daleko od sebe
const A = { box: [0, 0, 400, 400], inside: (x, y) => x > 0 && y > 0 && x < 400 && y < 400, dist: (x, y) => Math.min(x, y, 400 - x, 400 - y) };
const T = trat(A, 4, 40, 220, 20);
assert(T && T.boje.length === 4 && Math.hypot(T.start[0] - 200, T.start[1] - 200) < 20);
for (const b of T.boje) assert(A.dist(...b) >= 40);
assert.strictEqual(trat({ ...A, inside: () => false }, 4, 40, 220, 20), null);
console.log('trat OK');
