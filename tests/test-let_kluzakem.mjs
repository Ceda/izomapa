import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/let_kluzakem/let_kluzakem.js', 'utf8');
const { termiky, krok, stoupani, naVode, klesani } = new Function(src.slice(src.indexOf('const h32'), src.indexOf('// ---- kreslení')) + 'return { termiky, krok, stoupani, naVode, klesani };')();
const rovina = () => 0, K0 = { left: false, right: false, up: false, down: false };
const let_ = (T, k, sec, z = 400) => { const s = { x: 0, y: 0, z, hdg: 0, v: 23, bank: 0, vz: 0 }; let agl = z; for (let t = 0; t < sec && agl > 0; t += 0.05) agl = krok(s, k, 0.05, T, rovina); return { s, agl }; };
// klouzání bez termik: klesá zhruba 1 m/s, rychleji (potlačit) víc
const kl = 400 - let_([], K0, 60).s.z, rych = 400 - let_([], { ...K0, down: true }, 60).s.z;
assert(kl > 40 && kl < 80, `klesání ${kl / 60} m/s`); assert(rych > kl * 1.5, 'rychleji = víc klesá');
// přitáhnout: první 2 s stoupá (rychlost za výšku), po minutě je níž než na startu
assert(let_([], { ...K0, up: true }, 2).s.z > 405, 'přitažení nestoupá'); assert(let_([], { ...K0, up: true }, 60).s.z < 400, 'přitažením se dá stoupat bez termiky');
// termika uprostřed zvedá; hráč vletí rovně s posunem od středu, a jakmile stoupá vzduch víc, než kluzák klesá (nápověda
// „Stoupáš!“), drží ← 90 s: v nejslabší a nejužší termice (140 m, 2 m/s) stoupá (středem ~0,7 m/s), krouží-li na špatnou
// stranu, aspoň neklesá
const T = [{ x: 0, y: 0, r: 140, w: 2 }];
assert(stoupani(T, 0, 0, 400) === 2 && stoupani(T, 150, 0, 400) === 0);
for (const b of [-110, -70, 0, 70, 110]) {
  const s = { x: -400, y: b, z: 400, hdg: 0, v: 23, bank: 0, vz: 0 }; let t0 = null, z0 = 0;
  for (let t = 0; t < 150 && (t0 === null || t - t0 < 90); t += 0.05) {
    if (t0 === null && stoupani(T, s.x, s.y, s.z) > klesani(s.v, s.bank) + 0.5) { t0 = t; z0 = s.z; }
    krok(s, { ...K0, left: t0 !== null }, 0.05, T, rovina);
  }
  assert(t0 !== null && s.z - z0 > (b === 0 ? 45 : b === 110 ? -10 : 10), `posun ${b}: v termice nestoupá (${(s.z - z0).toFixed(0)} m za 90 s)`);
}
// dt = 0 (snímek bez času) nesmí dát NaN
const s0 = { x: 0, y: 0, z: 400, hdg: 0, v: 30, bank: 0, vz: 0 }; krok(s0, { ...K0, up: true }, 0, T, rovina);
assert(Number.isFinite(s0.vz) && Number.isFinite(s0.z), 'dt = 0 dává NaN');
// konec u země: z 30 m bez termik dosedne do minuty
assert(let_([], K0, 60, 30).agl <= 0, 'nepřistál');
// los termik: stejná hodina = stejné termiky, jiná hodina jiné, 1–2 na čtverec (aspoň 4), poloměr 140–200 m, stoupání 2–4 m/s, ne na vodě
const ctv = [[0, 0], [2300, 0]], voda = [[[-500, -500], [500, -500], [500, 500], [-500, 500]]];
for (let h = 490000; h < 490050; h++) {
  const a = termiky(h, [], ctv, 1150, voda);
  assert.deepStrictEqual(termiky(h, [], ctv, 1150, voda), a, 'los není deterministický');
  assert(a.length >= 4 && a.length <= Math.max(4, 2 * ctv.length), `počet ${a.length}`);
  for (const t of a) { assert(t.r >= 140 && t.r <= 200 && t.w >= 2 && t.w <= 4); assert(!naVode(voda, t.x, t.y), 'termika na vodě'); }
}
assert.notDeepStrictEqual(termiky(490000, [], ctv, 1150), termiky(490001, [], ctv, 1150), 'každá hodina stejně');
const teplo = Array.from({ length: 40 }, (_, i) => [i * 300, (i % 5) * 400]);
for (const t of termiky(490003, teplo, ctv, 1150)) assert(teplo.some(([x, y]) => x === t.x && y === t.y), 'termika mimo teplé místo');
console.log('let_kluzakem OK');
