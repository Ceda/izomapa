// Minihra „Řídit parník“: fyzika lodi (setrvačnost, zatáčení jen za jízdy), břeh a mělčina na čtvercovém jezeře, srážky s lodičkami,
// úkol s cestujícími (stání u mola, limit, body, chůze při nástupu a výstupu)
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rizeni_lodi/rizeni_lodi.js', 'utf8');
const { paka, krok, plavba, srazky, naBrehu, uMola, novyUkol, zaDojezd, chuze, spolkne, uspechyTxt } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { paka, krok, plavba, srazky, naBrehu, uMola, novyUkol, zaDojezd, chuze, spolkne, uspechyTxt };')();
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
for (let i = 0; i < 2400; i++) { if (plavba(s, {}, 0.05, voda) === 'naraz') { naraz++; assert(s.v === 0 && s.g === 1, 'po nárazu jede'); s.g = 4; } assert(!naBrehu(s, voda), `na břehu ${s.x}`); }
assert(naraz > 0 && s.x > 180, `k břehu nedojela ${s.x}`);
s.g = 0; jed(s, {}, 20, plavba); assert(s.x < 170, 'od břehu necouvla');
// mělčina: pomalu ke břehu = uvízne; plyn dopředu nepomůže, zpátečka až po 1 s
s = lod({ x: 185, g: 2, v: 1.5 }); let r;
for (let i = 0; i < 400 && !r; i++) r = plavba(s, {}, 0.05, voda);
assert(r === 'melcina' && s.mel && s.v === 0 && s.g === 1, `mělčina ${r}`);
const x0 = s.x; s.g = 4; jed(s, {}, 5, plavba); assert(s.x === x0 && s.mel, 'z mělčiny dopředu');
s.g = 0; jed(s, {}, 0.9, plavba); assert(s.mel && s.x === x0, 'pustila dřív než za 1 s');
jed(s, {}, 0.3, plavba); assert(!s.mel && s.v < 0, 'nepustila'); jed(s, {}, 5, plavba); assert(s.x < x0 - 3, 'necouvla z mělčiny');
// zatáčení u břehu: příď ani záď nepřejdou na souš
s = lod({ x: 150, y: 150, h: 0.7, g: 4, v: 5 });
for (let i = 0; i < 2000; i++) { plavba(s, { left: i % 400 < 200, right: i % 400 >= 200 }, 0.05, voda); if (s.g === 1) s.g = 4; assert(!naBrehu(s, voda), 'roh jezera'); }

// srážky: lodička na ose trupu ano, vedle ne, skrytá ne
const L = [{ x: 7, y: 0.5, len: 3 }, { x: 0, y: 6, len: 3 }, { x: -5, y: 0, len: 5, skryt_do: 2e9 }];
assert.deepStrictEqual(srazky(lod(), L, 1e9), [L[0]], 'srážky');

// stání u mola: až po 2 s do 10 m od zastávky a skoro na místě; jízda nebo odjezd počítání vynuluje
const c0 = { x: 5, y: 0 }; s = lod();
for (let i = 0; i < 30; i++) assert(!uMola(s, c0, 0.05), 'u mola dřív než za 2 s');
for (let i = 0; i < 12; i++) uMola(s, c0, 0.05); assert(uMola(s, c0, 0.05), 'u mola nezastavila');
s = lod({ v: 1 }); for (let i = 0; i < 60; i++) assert(!uMola(s, c0, 0.05), 'stání za jízdy');
s = lod({ x: 20 }); for (let i = 0; i < 60; i++) assert(!uMola(s, c0, 0.05), 'stání daleko od mola');

// úkol: cíl je jiná zastávka, 3–6 lidí, limit roste se vzdáleností; včas víc bodů než pozdě
const cile = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 2000, y: 0 }];
for (const r of [0, 0.3, 0.6, 0.99]) { const u = novyUkol(cile, 0, 0, 0, r, r, 0); assert((u.b === 1 || u.b === 2) && u.n >= 3 && u.n <= 6 && u.faze === 'k_molu', `úkol ${JSON.stringify(u)}`); }
const u1 = novyUkol(cile, 0, 0, 0, 0, 0, 0), u2 = novyUkol(cile, 0, 0, 0, 0.9, 0, 0);
assert(u1.b === 1 && u2.b === 2 && u2.do > u1.do && u1.do >= 300 / 2.5 * 1000, `limity ${u1.do} ${u2.do}`);
assert(zaDojezd(u1, u1.do) > zaDojezd(u1, u1.do + 1) && zaDojezd(u1, u1.do + 1) > 0, 'body včas a pozdě');

// chůze: po lomené čáře 1,3 m/s, úsek i, na konci stojí; čekající (jeden bod) stojí čelem podle dx, dy
const p = { cesta: [[0, 0], [2.6, 0], [2.6, 2.6]], t0: 1000 };
let w = chuze(p, 1000); assert(w.x === 0 && w.i === 1 && !w.hotovo, 'start chůze');
w = chuze(p, 2000); assert(Math.abs(w.x - 1.3) < 1e-9 && w.dx > 0 && w.i === 1, 'po 1 s');
w = chuze(p, 4000); assert(w.i === 2 && Math.abs(w.y - 1.3) < 1e-9 && w.dy > 0, 'druhý úsek');
w = chuze(p, 9000); assert(w.hotovo && w.x === 2.6 && w.y === 2.6, 'konec chůze');
w = chuze({ cesta: [[1, 1]], t0: 0, dx: -1, dy: 0 }, 5000); assert(w.hotovo && w.x === 1 && w.dx === -1, 'čekající');

// Lochneska: hlava do 6 m od osy trupu spolkne, dál ne (i za zádí a před přídí)
s = lod({ h: 0 });
assert(spolkne(s, 0, 5) && spolkne(s, 9, 0) && !spolkne(s, 0, 7) && !spolkne(s, 15, 0), 'dosah Lochnesky');
// úspěchy: získané ✓, plachetnice jako počet do 5
assert.equal(uspechyTxt({}), 'Bez škrábnutí –, Fotograf Lochnesky –, Postrach plachtařů 0/5');
assert.equal(uspechyTxt({ bez: 1, n: 7, plach: 1 }), 'Bez škrábnutí ✓, Fotograf Lochnesky –, Postrach plachtařů ✓');
console.log('rizeni_lodi OK');
