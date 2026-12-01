import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/plachetnice/plachetnice.js', 'utf8');
const { polara, polA, trat, NOGO, uhel, optOtez, trimF, LODE, cilV, naklon, pluj, lod, aiKrok, skore, BREH } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { polara, polA, trat, NOGO, uhel, optOtez, trimF, LODE, cilV, naklon, pluj, lod, aiKrok, skore, BREH };')();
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
// soupeři: na čtvercovém jezeře objedou celou trať (proti větru křižují), nikdy blíž než BREH ke břehu, Laser se nepřevrhne; deterministické
const jed = (typ, WD, windSt, d) => {
  const o = lod(T.start[0], T.start[1], Math.atan2(WD[1], WD[0]) + Math.PI / 2, d, 1), B = LODE[typ];
  let min = Infinity, obr = 0, str = 0, nak = 0;
  for (let n = 0; n < 24000 && o.cas == null; n++) {
    aiKrok(o, B, WD, windSt, A, T, 0.05);
    assert(A.inside(o.x, o.y)); min = Math.min(min, A.dist(o.x, o.y));
    if (o.str && str && o.str !== str) obr++; if (o.str) str = o.str;
    nak = Math.max(nak, naklon(windSt, uhel(o.h, WD), o.otez));
  }
  return { cas: o.cas, min, obr, nak, i: o.i };
};
const WDs = { 'od východu': [-1, 0], 'od jihozápadu': [Math.SQRT1_2, Math.SQRT1_2] };
const up = (WD) => Math.atan2(-WD[1], -WD[0]);
assert(Object.values(WDs).some((W) => Math.abs(Math.atan2(T.boje[0][1] - T.start[1], T.boje[0][0] - T.start[0]) - up(W)) < 0.6), 'první úsek proti větru');
for (const [nm, W] of Object.entries(WDs)) for (const typ in LODE) {
  const r = jed(typ, W, typ === 'laser' ? 2 : 1.5, 0.08);
  assert(r.cas != null && r.cas < 1200, `${typ} ${nm}: dojede (${r.cas}, bójka ${r.i})`);
  assert(r.min >= BREH, `${typ} ${nm}: břeh ${r.min}`);
  assert(r.obr >= 1, `${typ} ${nm}: křižuje (${r.obr} obratů)`);
  if (typ === 'laser') assert(r.nak < LODE.laser.prevrh, `laser se nepřevrhne (${r.nak})`);
  console.log(`  ${typ} ${nm}: ${r.cas.toFixed(1)} s, ${r.obr} obratů, břeh ${r.min.toFixed(1)} m`);
}
assert.deepStrictEqual(jed('laser', WDs['od východu'], 1, 0.08), jed('laser', WDs['od východu'], 1, 0.08), 'deterministické');
assert.notStrictEqual(jed('laser', WDs['od východu'], 1, 0.02).cas, jed('laser', WDs['od východu'], 1, 0.13).cas, 'dovednost dělá rozdíl');
// pořadí: v cíli dřív = výš, jinak víc bójek a blíž k další
const o1 = lod(0, 0, 0), o2 = lod(0, 0, 0); o1.i = 2; o2.i = 1; assert(skore(o1, T) > skore(o2, T));
o2.cas = 300; assert(skore(o2, T) > skore(o1, T)); o1.cas = 250; assert(skore(o1, T) > skore(o2, T));
console.log('souperi OK');
