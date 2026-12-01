import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rybareni/rybareni.js', 'utf8');
const { rng, ryba, cekani, kluje, zasek, ZABER, PAUZA, area, dopad, zdolej, hejna, sance, vesluj } = new Function(src.slice(src.indexOf('  const rng = '), src.indexOf('// ---- hra')) + 'return { rng, ryba, cekani, kluje, zasek, ZABER, PAUZA, area, dopad, zdolej, hejna, sance, vesluj };')();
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
// hejna: stejné okno = stejná hejna, 3–5, ve vodě aspoň 15 m od břehu, mimo ostrov, trasu parníku, pláž a sebe navzájem
const J = area([[[0, 0], [400, 0], [400, 300], [0, 300]], [[180, 120], [220, 120], [220, 160], [180, 160]]]);
const trasa = [[0, 250], [400, 250]], plaz = [[0, 0], [60, 0], [60, 30], [0, 30]];
assert.deepStrictEqual(hejna(123, J, [trasa], [plaz]), hejna(123, J, [trasa], [plaz]), 'stejné okno, jiná hejna');
assert.notDeepStrictEqual(hejna(123, J), hejna(124, J), 'další okno má jiná hejna');
const P = area([plaz]);
for (let o = 0; o < 200; o++) {
  const H = hejna(o, J, [trasa], [plaz]);
  assert(H.length >= 3 && H.length <= 5, `okno ${o}: ${H.length} hejn`);
  for (const h of H) {
    assert(J.inside(h.x, h.y) && J.dist(h.x, h.y) >= 15, `hejno u břehu ${h.x},${h.y}`);
    assert(h.r >= 15 && h.r <= 25 && Math.abs(h.y - 250) >= h.r + 5 && !P.inside(h.x, h.y) && P.dist(h.x, h.y) >= h.r, `hejno na trase nebo pláži ${h.x},${h.y}`);
    for (const g of H) if (g !== h) assert(Math.hypot(g.x - h.x, g.y - h.y) >= g.r + h.r, 'hejna se překrývají');
  }
}
// šance na záběr: u hejna (do r + 5 m) plná, jinde desetina, bez hejn všude plná; čekání = cekani / sance
const H = [{ x: 100, y: 100, r: 20 }];
assert(sance(110, 100, H) === 1 && sance(124, 100, H) === 1 && sance(200, 100, H) === 0.1 && sance(0, 0, []) === 1, 'šance u hejna');
assert(cekani(0.5, 'summer', 0.5) / sance(200, 100, H) > 5 * cekani(0.5, 'summer', 0.5) / sance(100, 100, H), 'mimo hejno se čeká déle');
// loďka: vesluje vpřed, zatáčí, setrvačnost; ke břehu ani na ostrov nevjede, ať se vesluje jakkoli
const b = vesluj({ x: 20, y: 20, h: 0, v: 0 }, { up: true }, 0.1, V);
assert(b.v > 0 && b.x > 20, 'vesluje vpřed');
for (const [K, h] of [[{ up: true }, Math.PI], [{ up: true, left: true }, 0], [{ up: true }, 0], [{ down: true }, 0], [{ up: true }, Math.PI / 2]]) {
  const B = { x: 30, y: 30, h, v: 0 };
  for (let t = 0; t < 120; t += 0.05) { vesluj(B, t % 7 < 6 ? K : {}, t % 13 < 0.05 ? 5 : 0.05, V); assert(V.inside(B.x, B.y) && V.dist(B.x, B.y) >= 1.99, `loďka na souši ${B.x},${B.y}`); }
}
const s0 = { x: 20, y: 20, h: 0, v: 2 }; vesluj(s0, {}, 0.1, V); assert(s0.v > 0 && s0.v < 2, 'bez veslování dojíždí');
console.log('rybareni OK');
// návnady a pruty: boilie jen kapr (a vtip) a větší, třpytka hlavně dravci, chleba žádného dravce; prut omezí nahození a pevnost vlasce
{
  const { NAVNADY, PRUTY } = new Function(src.slice(src.indexOf('  const rng = '), src.indexOf('// ---- hra')) + 'return { NAVNADY, PRUTY };')();
  const N = (id) => NAVNADY.find((n) => n.id === id), los = (id, season = 'summer') => { const r = rng(11), c = {}, kgK = []; for (let i = 0; i < 3000; i++) { const f = ryba(season, r, N(id)); c[f.druh] = (c[f.druh] || 0) + 1; if (f.druh === 'Kapr') kgK.push(f.kg); } return { c, kapr: kgK.reduce((a, b) => a + b, 0) / (kgK.length || 1) }; };
  const b = los('boilie'), z = los('zizala'), t = los('trpytka'), ch = los('chleba');
  assert(Object.keys(b.c).every((d) => ['Kapr', 'Stará bota', 'Leknín'].includes(d)) && b.c.Kapr > 2000, `boilie ${JSON.stringify(b.c)}`);
  assert(b.kapr > z.kapr * 1.3, `boilie má větší kapry ${b.kapr} vs ${z.kapr}`);
  assert((t.c['Štika'] || 0) + (t.c['Candát'] || 0) + (t.c.Okoun || 0) > 2500 && !t.c.Kapr, `třpytka ${JSON.stringify(t.c)}`);
  assert(!ch.c['Štika'] && !ch.c['Candát'] && ch.c.Kapr > z.c.Kapr, `chleba ${JSON.stringify(ch.c)}`);
  assert.deepStrictEqual(ryba('summer', rng(42)), ryba('summer', rng(42), undefined), 'bez návnady jako dřív');
  assert.strictEqual(dopad(-1, 50, 0, 60, V, 40).L, 40); assert.strictEqual(dopad(-1, 50, 0, 60, V).L, 25);
  assert(PRUTY.every((p) => p.L >= 15 && p.L <= 40 && p.pev > 0.5) && PRUTY.some((p) => p.privlac), 'pruty');
  const s = { d: 20, L: 20, nap: 0.9, sila: 1, pev: 1.35 }; assert.strictEqual(zdolej(s, false, 0.01, 0), null, 'silný vlasec při 0,9 nepraskne');
  assert(zasek('zaber', 1.8, ZABER * 1.4) && !zasek('zaber', 1.8), 'citlivý prut má delší okno');
}
console.log('rybareni návnady OK');
