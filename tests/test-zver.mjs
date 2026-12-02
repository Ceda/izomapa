import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/zver/zver.js', 'utf8');
new Function(src);                                       // syntaxe celého souboru (zbytek testu zkouší jen výřez)
const { obsazeni, poza, zakryte } = new Function(src.slice(src.indexOf('const rnd'), src.indexOf('// ---- kreslení')) + 'return { obsazeni, poza, zakryte };')();
const O = (night, season = 'summer', x = {}) => ({ night, season, weather: 'clear', eco: false, hustota: 1, druhy: ['srnci', 'divocaci', 'lisky'], test: false, ...x });
const W0 = Math.floor(1.78e9 / 1200), N = 20000;
const podil = (o) => { let k = 0; for (let w = 0; w < N; w++) if (obsazeni(w % 97, W0 + w, o)) k++; return k / N; };
const den = podil(O(0)), sero = podil(O(0.4)), noc = podil(O(1));
assert(den < 0.05, `den ${den}`); assert(sero >= 0.3 && sero <= 0.4, `šero ${sero}`); assert(noc >= 0.2 && noc <= 0.3, `noc ${noc}`);
assert(podil(O(0.4, 'summer', { weather: 'rain' })) < sero * 0.7, 'déšť ubere');
assert.strictEqual(podil(O(1, 'summer', { hustota: 0 })), 0, 'hustota 0');
for (let w = 0; w < 3000; w++) for (const [nt, s] of [[0, 'spring'], [0.3, 'autumn'], [0.45, 'winter'], [0.9, 'summer'], [1, 'winter']]) {
  const o = O(nt, s), a = obsazeni(w, W0 + w, o);
  assert.deepStrictEqual(obsazeni(w, W0 + w, o), a, 'stejné okno, jiný výsledek');
  if (!a) continue;
  assert(['srnci', 'divocaci', 'liska'].includes(a.druh), a.druh);
  if (nt < 0.5) assert(a.druh !== 'divocaci', 'divočáci za světla');
  if (nt < 0.2) assert(a.druh === 'srnci', 've dne jen srnčí');
  if (s === 'autumn' || s === 'winter') assert.strictEqual(a.mlade, 0, 'mláďata mimo jaro a léto');
  if (a.druh === 'liska') assert(a.n === 1 && a.mlade === 0);
  if (a.druh === 'srnci') assert(a.n >= 1 && a.n <= ((s === 'autumn' || s === 'winter') ? 6 : 3), `srnčí ${a.n}`);
  const l = obsazeni(w, W0 + w, { ...o, druhy: ['lisky'] }); if (l) assert.strictEqual(l.druh, 'liska', 'jen lišky');
}
let mlade = 0; for (let w = 0; w < 3000; w++) { const a = obsazeni(w, W0 + w, O(1, 'spring')); if (a?.mlade) mlade++; }
assert(mlade > 0, 'na jaře žádná mláďata');
const T = obsazeni(5, W0, O(0, 'summer', { test: true })); assert(T, '?zver=1: vždy obsazeno');
const st = [100, 200, 0.6, 0.8], strana = (p) => (p[0] - st[0]) * st[2] + (p[1] - st[1]) * st[3];
for (let w = 0; w < 300; w++) {
  const ob = obsazeni(w, W0 + w, O(0.4, 'spring', { test: true })), t0 = (W0 + w) * 1200;
  for (const [f, cmp] of [[0.005, (v) => v <= -5], [0.5, (v) => v >= 5], [0.995, (v) => v <= -5]]) {
    const P = poza(st, ob, t0 + f * 1200);
    assert.strictEqual(P.length, ob.n + ob.mlade, 'počet zvířat');
    for (const p of P) { assert(['jde', 'pase', 'bdi'].includes(p[3]), p[3]); if (ob.druh !== 'liska' || f !== 0.5) assert(cmp(strana(p)), `${ob.druh} v ${f}: ${strana(p)}`); }
  }
  assert.deepStrictEqual(poza(st, ob, t0 + 600), poza(st, ob, t0 + 600), 'poza není deterministická');
}
console.log('zver OK');
// zakrytí: strom 15 m jihozápadně (mezi zvířetem a kamerou) zakryje, stejný strom severovýchodně ne, nízký keř taky ne
const strom = (dx, dy, h) => [100 + dx, 100 + dy, 0, h, 0];
if (!zakryte([strom(-10, -10, 15)], 100, 100, 0)) throw new Error('strom před zvířetem má zakrýt');
if (zakryte([strom(10, 10, 15)], 100, 100, 0)) throw new Error('strom za zvířetem nezakrývá');
if (zakryte([strom(-10, -10, 2)], 100, 100, 0)) throw new Error('nízký keř 14 m před zvířetem nezakrývá');
console.log('zakryti OK');
