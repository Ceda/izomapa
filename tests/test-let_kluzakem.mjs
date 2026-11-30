import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/let_kluzakem/let_kluzakem.js', 'utf8');
const { termiky, krok, stoupani, naVode } = new Function(src.slice(src.indexOf('const h32'), src.indexOf('// ---- kreslení')) + 'return { termiky, krok, stoupani, naVode };')();
const rovina = () => 0, K0 = { left: false, right: false, up: false, down: false };
const let_ = (T, k, sec, z = 400) => { const s = { x: 0, y: 0, z, hdg: 0, v: 23, bank: 0, vz: 0 }; let agl = z; for (let t = 0; t < sec && agl > 0; t += 0.05) agl = krok(s, k, 0.05, T, rovina); return { s, agl }; };
// klouzání bez termik: klesá zhruba 1 m/s, rychleji (potlačit) víc
const kl = 400 - let_([], K0, 60).s.z, rych = 400 - let_([], { ...K0, down: true }, 60).s.z;
assert(kl > 40 && kl < 80, `klesání ${kl / 60} m/s`); assert(rych > kl * 1.5, 'rychleji = víc klesá');
// přitáhnout: první 2 s stoupá (rychlost za výšku), po minutě je níž než na startu
assert(let_([], { ...K0, up: true }, 2).s.z > 405, 'přitažení nestoupá'); assert(let_([], { ...K0, up: true }, 60).s.z < 400, 'přitažením se dá stoupat bez termiky');
// termika uprostřed zvedá, kroužení v plném náklonu pomalu (užší kruh) v termice 90 m stoupá
const T = [{ x: 0, y: 0, r: 90, w: 3 }];
assert(stoupani(T, 0, 0, 400) === 3 && stoupani(T, 100, 0, 400) === 0);
const k = let_(T, { ...K0, left: true, up: true }, 60);
assert(k.s.z > 400 + 30, `v termice nestoupá: ${k.s.z}`); assert(Math.hypot(k.s.x, k.s.y) < 90, 'vykroužil z termiky');
// konec u země: z 30 m bez termik dosedne do minuty
assert(let_([], K0, 60, 30).agl <= 0, 'nepřistál');
// los termik: stejná hodina = stejné termiky, jiná hodina jiné, 5–10, poloměr 60–120 m, stoupání 1–4 m/s, ne na vodě
const ctv = [[0, 0], [2300, 0]], voda = [[[-500, -500], [500, -500], [500, 500], [-500, 500]]];
for (let h = 490000; h < 490050; h++) {
  const a = termiky(h, [], ctv, 1150, voda);
  assert.deepStrictEqual(termiky(h, [], ctv, 1150, voda), a, 'los není deterministický');
  assert(a.length >= 5 && a.length <= 10, `počet ${a.length}`);
  for (const t of a) { assert(t.r >= 60 && t.r <= 120 && t.w >= 1 && t.w <= 4); assert(!naVode(voda, t.x, t.y), 'termika na vodě'); }
}
assert.notDeepStrictEqual(termiky(490000, [], ctv, 1150), termiky(490001, [], ctv, 1150), 'každá hodina stejně');
const teplo = Array.from({ length: 40 }, (_, i) => [i * 300, (i % 5) * 400]);
for (const t of termiky(490003, teplo, ctv, 1150)) assert(teplo.some(([x, y]) => x === t.x && y === t.y), 'termika mimo teplé místo');
console.log('let_kluzakem OK');
