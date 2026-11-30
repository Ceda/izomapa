// Minihra „Řídit parník“: fyzika lodi (setrvačnost, zatáčení jen za jízdy), břeh na čtvercovém jezeře a srážky s lodičkami
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rizeni_lodi/rizeni_lodi.js', 'utf8');
const { paka, krok, plavba, srazky, naBrehu } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { paka, krok, plavba, srazky, naBrehu };')();
const voda = { inside: (x, y) => Math.abs(x) < 200 && Math.abs(y) < 200, dist: (x, y) => 200 - Math.max(Math.abs(x), Math.abs(y)) };   // jezero 400 × 400 m
const lod = (o) => ({ x: 0, y: 0, h: 0, v: 0, kor: 0, g: 1, len: 16, sir: 3, ...o });
const jed = (s, k, t, fn = krok) => { for (let i = 0; i < t * 20; i++) fn(s, k, 0.05, voda); return s; };

// páka: stisk posune o stupeň, držení ne; meze zpět .. plno
const s0 = lod(), pk = {};
paka(s0, { up: true }, pk); paka(s0, { up: true }, pk); assert.equal(s0.g, 2, 'držení páky posunulo víc stupňů');
paka(s0, {}, pk); paka(s0, { up: true }, pk); paka(s0, {}, pk); paka(s0, { up: true }, pk); paka(s0, {}, pk); paka(s0, { up: true }, pk); assert.equal(s0.g, 4, 'páka nad plno');
for (let i = 0; i < 8; i++) { paka(s0, { down: true }, pk); paka(s0, {}, pk); } assert.equal(s0.g, 0, 'páka pod zpět');

// setrvačnost: rozjezd pomalý, nejvýš 5 m/s, zpátečka couvá
let s = jed(lod({ g: 4 }), {}, 2); assert(s.v > 0.3 && s.v < 1, `rozjezd za 2 s ${s.v}`);
s = jed(lod({ g: 4 }), {}, 40); assert(Math.abs(s.v - 5) < 0.01 && s.x > 100, `plná rychlost ${s.v}`);
s.g = 1; jed(s, {}, 2); assert(s.v > 3, 'zastavila skoro hned'); jed(s, {}, 20); assert.equal(s.v, 0, 'nezastavila');
s = jed(lod({ g: 0 }), {}, 20); assert(s.v < -1.9 && s.x < 0, 'zpátečka');

// kormidlo: na místě se neotáčí; za jízdy vlevo = proti směru hodinových ručiček; ve větší rychlosti větší poloměr
s = jed(lod(), { left: true }, 10); assert.equal(s.h, 0, 'otáčí se na místě');
const kruh = (g) => { const q = jed(lod({ g }), {}, 40); const v = q.v, h0 = q.h; jed(q, { left: true }, 3); const t0 = q.h; jed(q, { left: true }, 2); return [v / ((q.h - t0) / 2), q.h > h0]; };
const [Rp, vl] = kruh(2), [Rf] = kruh(4);
assert(vl, 'vlevo zatočila doprava'); assert(Rp > 15 && Rf > Rp && Rf < 40, `poloměry ${Rp} ${Rf}`);

// břeh: plnou rychlostí na východ do břehu; loď nikdy nevyjede z vody, při nárazu stojí a páka je na stop
s = lod({ g: 4 }); let naraz = 0;
for (let i = 0; i < 2400; i++) { if (plavba(s, {}, 0.05, voda)) { naraz++; assert(s.v === 0 && s.g === 1, 'po nárazu jede'); s.g = 4; } assert(!naBrehu(s, voda), `na břehu ${s.x}`); }
assert(naraz > 0 && s.x > 180, `k břehu nedojela ${s.x}`);
s.g = 0; jed(s, {}, 20, plavba); assert(s.x < 170, 'od břehu necouvla');
// zatáčení u břehu: příď ani záď nepřejdou na souš
s = lod({ x: 150, y: 150, h: 0.7, g: 4, v: 5 });
for (let i = 0; i < 2000; i++) { plavba(s, { left: i % 400 < 200, right: i % 400 >= 200 }, 0.05, voda); if (s.g === 1) s.g = 4; assert(!naBrehu(s, voda), 'roh jezera'); }

// srážky: lodička na ose trupu ano, vedle ne, skrytá ne
const L = [{ x: 7, y: 0.5, len: 3 }, { x: 0, y: 6, len: 3 }, { x: -5, y: 0, len: 5, skryt_do: 2e9 }];
assert.deepStrictEqual(srazky(lod(), L, 1e9), [L[0]], 'srážky');
console.log('rizeni_lodi OK');
