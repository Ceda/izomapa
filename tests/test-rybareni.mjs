import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rybareni/rybareni.js', 'utf8');
const { rng, ryba, cekani, kluje, zasek, ZABER, PAUZA, area, dopad, zdolej } = new Function(src.slice(src.indexOf('  const rng = '), src.indexOf('// ---- hra')) + 'return { rng, ryba, cekani, kluje, zasek, ZABER, PAUZA, area, dopad, zdolej };')();
// los ryby: stejný seed = stejná ryba; váhy v mezích druhu; štika a candát vzácné; v zimě ani leknín, ani úhoř
assert.deepStrictEqual(ryba('summer', rng(42)), ryba('summer', rng(42)), 'stejný seed, jiná ryba');
for (const season of ['spring', 'summer', 'autumn', 'winter']) {
  const r = rng(7), N = 4000, n = {};
  for (let k = 0; k < N; k++) {
    const f = ryba(season, r); n[f.druh] = (n[f.druh] || 0) + 1;
    assert(f.kg >= f.f[2] && f.kg <= f.f[3], `${f.druh} ${f.kg} kg mimo meze`);
  }
  assert(((n['Štika'] || 0) + (n['Candát'] || 0)) / N < 0.15, `${season}: štika a candát nejsou vzácné ${JSON.stringify(n)}`);
  assert(Object.keys(n).length >= 6, `${season}: málo druhů ${JSON.stringify(n)}`);
  if (season === 'winter') assert(!n['Leknín'] && !n['Úhoř'] && !n['Lín'], `zima: ${JSON.stringify(n)}`);
  else assert(n['Kapr'] > n['Štika'], `${season}: kapr častější než štika`);
}
const k = rng(3); let velky = 0; for (let i = 0; i < 3000; i++) { const f = ryba('summer', k); if (f.druh === 'Kapr' && f.kg > 8) velky++; }
assert(velky < 100, 'velký kapr má být vzácný');
// čekání na záběr 2–12 s, ráno a večer a na podzim kratší
for (let r = 0; r <= 1; r += 0.05) for (const s of ['summer', 'autumn', 'winter']) for (const tf of [0, 0.5, 1]) { const t = cekani(r, s, tf); assert(t >= 2 && t <= 12, `čekání ${t}`); }
assert(cekani(0.5, 'summer', 1) < cekani(0.5, 'summer', 0) && cekani(0.5, 'autumn', 0.5) < cekani(0.5, 'summer', 0.5), 'ráno a podzim berou víc');
// okusování 1–2,5 s (zaseknutí = ryba se lekne), pak okno záběru 1,5 s; po konci kola se mezerník 1 s nebere
for (let r = 0; r <= 1; r += 0.1) assert(kluje(r) >= 1 && kluje(r) <= 2.5, `okusování ${kluje(r)}`);
assert(zasek('kluje', 0.1) === 'brzy' && zasek('kluje', 2) === 'brzy', 'zaseknutí při okusování je brzy');
assert(ZABER === 1.5 && zasek('zaber', 0) === 'zaber' && zasek('zaber', 1.4) === 'zaber' && !zasek('zaber', 1.6) && !zasek('zaber', -0.1), 'okno záběru');
assert(!zasek('ceka', 1) && !zasek('mir', 0) && !zasek('konec', 0), 'mimo záběr se nezasekává');
assert(PAUZA >= 1, 'pauza po konci kola');
// nahození: 5–25 m, jen do vody (jezero 100 × 100 m, ostrov 40–60 m), hráč na břehu x = -1
const V = area([[[0, 0], [100, 0], [100, 100], [0, 100]], [[40, 40], [60, 40], [60, 60], [40, 60]]]);
assert.strictEqual(dopad(-1, 50, 0, 30, V).L, 25); assert.strictEqual(dopad(-1, 50, 0, 1, V).L, 5);
assert(dopad(-1, 50, 0, 12, V).ok, 'do vody');
assert(!dopad(-1, 50, Math.PI, 12, V).ok, 'za záda na souš');
assert(!dopad(-4, 50, 0, 2.2, V).ok, 'u břehu (pod 1,5 m)');
assert(!dopad(25, 50, 0, 25, V).ok, 'na ostrov');
for (let a = -Math.PI; a < Math.PI; a += 0.1) for (let L = 5; L <= 25; L += 1) {
  const p = dopad(-1, 30, a, L, V);
  if (p.ok) assert(V.inside(p.x, p.y) && V.dist(p.x, p.y) > 1.5 && !(p.x > 40 && p.x < 60 && p.y > 40 && p.y < 60), `ok na souši ${p.x},${p.y}`);
}
// zdolávání: stálé navíjení velkou rybu utrhne, s přestávkami ji vytáhne; malá jde i stálým navíjením
const boj = (sila, navij) => { const s = { d: 20, L: 20, nap: 0.15, sila }; for (let t = 0; t < 120; t += 0.02) { const v = zdolej(s, navij(t, s), 0.02, t); if (v) return v; } return null; };
assert.strictEqual(boj(1.4, () => true), 'praskl');
assert.strictEqual(boj(1.4, (t, s) => s.nap < 0.6), 'venku');
assert.strictEqual(boj(0.2, () => true), 'venku');
assert.strictEqual(boj(0.5, () => false), 'utekla');
console.log('rybareni OK');
