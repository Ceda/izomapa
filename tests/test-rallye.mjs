// Minihra „Rallye“: povrchy a přilnavost, motor a převodovka, smyk ručkou a jeho vyrovnání, svah, náraz do budovy (bez průletu zdí),
// hledání polohy na trati v okně a čas závodu
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rallye/rallye_hra.js', 'utf8');
const NAMES = 'povrch, krok, najdi, budovy, vBudove, naraz, odraz, fmt, hladce, pokrok, KROK, zatacky, poskozeni, vykon, zonaNarazu';
const { povrch, krok, najdi, budovy, vBudove, naraz, odraz, fmt, hladce, pokrok, KROK, zatacky, poskozeni, vykon, zonaNarazu } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + `return { ${NAMES} };`)();

// povrchy: přilnavost asfalt > dlažba > šotolina > tráva, v zimě a v dešti hůř
const A = povrch('a', 'summer', 'clear'), K = povrch('k', 'summer', 'clear'), S = povrch('s', 'summer', 'clear'), T = povrch('t', 'summer', 'clear');
assert(A.mu === 1.22 && K.mu < A.mu && S.mu < K.mu && T.mu < S.mu && A.crr < K.crr && K.crr < S.crr && S.crr < T.crr, 'pořadí povrchů');
assert(Math.abs(povrch('a', 'summer', 'rain').mu - 1.22 * 0.8) < 1e-9 && Math.abs(povrch('a', 'winter', 'clear').mu - 1.22 * 0.6) < 1e-9 && Math.abs(povrch('s', 'summer', 'snow').mu - 0.8 * 0.9) < 1e-9);
assert(povrch('t', 'summer', 'clear').k2 > 0 && povrch('a', 'summer', 'clear').k2 === 0, 'tráva brzdí hrbolem');

const nove = (o) => ({ x: 0, y: 0, h: 0, vx: 0, vy: 0, u: 0, w: 0, ...o });
const jed = (c, k, p, t, sk = 0) => { for (let i = 0; i < Math.round(t / KROK); i++) krok(c, { gas: false, brake: false, hb: false, steer: 0, ...k }, KROK, p, sk); return c; };
// plyn: rozjezd rovně, řadí nahoru, rychlost nejvýš kolem 200 km/h (odpor vzduchu), přesně ve směru přídě
let c = jed(nove(), { gas: true }, A, 6);
assert(c.u > 20 && Math.abs(c.vy) < 1e-9 && c.n >= 3, `rozjezd ${c.u} ${c.n}`);
jed(c, { gas: true }, A, 40); assert(c.u > 45 && c.u < 70 && c.n === 5, `nejvyšší rychlost ${c.u}`);
const zrych = (p) => jed(nove(), { gas: true }, p, 3).u;
assert(zrych(A) > zrych(K) && zrych(K) > zrych(S) && zrych(S) > zrych(T), 'zrychlení podle přilnavosti');
// brzda: zastaví a necouvá; brzdná dráha z 25 m/s je na asfaltu kratší než na šotolině a ta kratší než na trávě
const draha = (p) => { const q = nove({ vx: 25, u: 25 }); jed(q, { brake: true, stop: true }, p, 8); assert.equal(q.u, 0); return q.x; };
assert(draha(A) < draha(S) && draha(S) < draha(T) && draha(A) > 14 && draha(A) < 25, `brzdná dráha ${draha(A)} ${draha(S)} ${draha(T)}`);
c = nove({ vx: 20, u: 20 }); jed(c, { brake: true, stop: true }, A, 6); const x0 = c.x; jed(c, { brake: true, stop: true }, A, 2); assert(c.x === x0 && c.vx === 0, 'bez couvání (stop) zůstane stát');
// ruční převodovka: neřadí sama (omezovač v 1. stupni ~15 m/s), řadí jen na žádost (rq), nejvýš 5. a nejméně 1., 0,15 s bez tahu, automat žádost ignoruje
{ const q = nove({ man: true }); jed(q, { gas: true }, A, 4); assert(q.n === 1 && q.u > 14 && q.u < 15.2 && q.lim && q.rpm >= 7100, `omezovač ${q.u} ${q.n} ${q.rpm}`);
  q.rq = -1; jed(q, { gas: true }, A, 0.05); assert(q.n === 1, 'pod 1. stupeň se neřadí');
  q.rq = 1; krok(q, { gas: true, steer: 0 }, KROK, A); assert(q.n === 2 && q.sw > 0.14, 'řazení nahoru');
  const u0 = q.u; jed(q, { gas: true }, A, 0.1); assert(q.u <= u0 + 0.01, `při řazení bez tahu ${u0} ${q.u}`);
  jed(q, { gas: true }, A, 0.3); assert(q.u > u0 + 0.5, 'po řazení tah');
  for (let i = 0; i < 6; i++) { q.rq = 1; jed(q, { gas: true }, A, 0.2); } assert(q.n === 5, `nejvýš 5. ${q.n}`);
  q.rq = -1; jed(q, { gas: true }, A, 0.2); assert(q.n === 4, 'podřazení'); }
{ const q = nove({ man: true, n: 5 }); const t5 = jed(q, { gas: true }, A, 3).u, w = jed(nove({ man: true }), { gas: true }, A, 3).u; assert(t5 < 15 && w > 14, `příliš vysoký stupeň z místa: slabý tah, nezhasne (${t5} vs ${w})`); }
{ const q = nove({ vx: 20, u: 20, man: true, n: 1 }); jed(q, { gas: true }, A, 0.5); assert(q.u < 20, 'přetočený motor po podřazení brzdí'); }
{ const q = nove({ vx: 20, u: 20 }); q.rq = 1; jed(q, { gas: true }, A, 0.1); assert(!q.man && q.n >= 1, 'automat žádost o řazení ignoruje'); const n0 = q.n; q.rq = -1; krok(q, { gas: true, steer: 0 }, KROK, A); assert(q.n >= n0 - 0 && q.rq === 0, 'automat řadí podle otáček'); }
// poškození: škrábnutí o zeď (do 4 m/s) nic, 60 km/h čelně ≈ +0,35, roste s rychlostí, nejvýš 1; tři velké nárazy auto zničí
assert.equal(poskozeni(0, 5), 0); assert(poskozeni(0, 8) > 0 && poskozeni(0, 8) < 0.05, `slabý náraz ${poskozeni(0, 8)}`);
assert(Math.abs(poskozeni(0, 16.7) - 0.2) < 1e-9, 'čelní náraz 60 km/h'); assert(poskozeni(0, 25) > poskozeni(0, 16.7) && poskozeni(0, 12) < poskozeni(0, 16.7), 'roste s rychlostí');
assert.equal(poskozeni(0.9, 40), 1); { let d = 0; for (let i = 0; i < 4; i++) d = poskozeni(d, 17); assert(d < 1, `čtyři nárazy auto ještě nezničí ${d}`); d = poskozeni(d, 17); assert(d >= 1, `pět nárazů ${d}`); }
assert.equal(zonaNarazu({ x: 0, y: 0, h: 0 }, { px: 2, py: 0 }), 0); assert.equal(zonaNarazu({ x: 0, y: 0, h: 0 }, { px: -2, py: 0 }), 2); assert.equal(zonaNarazu({ x: 0, y: 0, h: 0 }, { px: 0, py: 1 }), 1);
// poškozený motor: nižší výkon (0–60 km/h za delší dobu) a nižší nejvyšší rychlost; zakašlání (mf) přeruší tah
assert(Math.abs(vykon(1) - 0.6) < 1e-9 && vykon(0) === 1);
{ const t60 = (dm) => { const q = nove({ dm }); for (let i = 0; i < 20 / KROK; i++) { krok(q, { gas: true, steer: 0 }, KROK, A); if (q.u >= 60 / 3.6) return i * KROK; } return 99; };
  assert(t60(1) > t60(0) * 1.1, `výkon ${t60(0)} ${t60(1)}`);
  const top = (dm) => jed(nove({ dm }), { gas: true }, A, 40).u; assert(top(1) < top(0) * 0.9, `strop ${top(0)} ${top(1)}`);
  const m = nove({ vx: 15, u: 15, mf: 0.1 }); jed(m, { gas: true }, A, 0.05); assert(m.u < 15, 'zakašlání: bez tahu zpomalí'); }
// od 0,4 poškození auto samo lehce zatáčí na stranu nárazu (ps), bez poškození rovně
{ const r = (dm, ps) => jed(nove({ vx: 25, u: 25, dm, ps }), { gas: true }, A, 1).h; assert(Math.abs(r(0, 1)) < 1e-9 && r(1, 1) > 0.005 && r(1, -1) < -0.005 && Math.abs(r(1, 1)) < 0.08, `tah ${r(1, 1)}`); }
// couvání: brzda držená ve stoje rozjede auto dozadu (do 1 s je u < 0, nejvýš ~15 km/h), plyn při couvání nejdřív brzdí a pak jede dopředu
c = jed(nove(), { brake: true }, A, 1); assert(c.u < -0.5 && c.u >= -4.3 && c.zpet && c.vx < 0, `couvání ${c.u}`);
jed(c, { brake: true }, A, 4); assert(c.u >= -4.3 && c.u < -3.5, `strop couvání ${c.u}`);
jed(c, { gas: true }, A, 0.1); assert(c.u > -3.5 && c.u < 0, `plyn brzdí couvání ${c.u}`);
jed(c, { gas: true }, A, 3); assert(c.u > 5 && !c.zpet, `po couvání dopředu ${c.u}`);
// couvání zatáčí opačně: vlevo (−1) zadek jde doleva, přídí se auto otáčí doprava (h klesá), vpravo naopak
c = jed(nove(), { brake: true }, A, 1); jed(c, { brake: true, steer: -1 }, A, 1); assert(c.h < -0.1, `couvání vlevo ${c.h}`);
c = jed(nove(), { brake: true }, A, 1); jed(c, { brake: true, steer: 1 }, A, 1); assert(c.h > 0.1, `couvání vpravo ${c.h}`);
// brzda za jízdy brzdí a po zastavení (drží se dál) začne couvat; ve svahu stojící auto bez plynu nesjede
c = jed(nove({ vx: 10, u: 10 }), { brake: true }, A, 4); assert(c.u < 0 && c.zpet, 'po zastavení couvá');
c = jed(nove(), {}, A, 2, -0.15); assert(c.u === 0, 'stojí ve svahu');
// bez plynu dojíždí (odpor, valivý odpor)
c = jed(nove({ vx: 20, u: 20 }), {}, A, 2); assert(c.u < 20 && c.u > 17, `dojíždění ${c.u}`);
// svah: do kopce (sk > 0) zpomalí, z kopce zrychlí
assert(jed(nove({ vx: 20, u: 20 }), {}, A, 2, 0.1).u < jed(nove({ vx: 20, u: 20 }), {}, A, 2, 0).u && jed(nove({ vx: 20, u: 20 }), {}, A, 2, -0.2).u > 20, 'svah');
// stupně mají rychlostní strop: nejvyšší rychlost 47,5 m/s (171 km/h), 0–100 km/h za 3–4 s
{ const q = nove(); let t100 = 0; for (let i = 0; i < 40 / KROK; i++) { krok(q, { gas: true, brake: false, hb: false, steer: 0 }, KROK, A); if (!t100 && q.u >= 100 / 3.6) t100 = i * KROK; }
  assert(q.u > 46 && q.u <= 47.6 && q.n === 5, `strop ${q.u}`); assert(t100 > 2.8 && t100 < 4.2, `0–100 ${t100}`); }
// tráva brzdí odporem rostoucím s rychlostí: po plném plynu zůstane pod ~120 km/h
assert(jed(nove(), { gas: true }, T, 40).u < 33, 'tráva');
// hřbet: když terén za ním uteče, auto vyletí (c.z nad terénem, c.vzduch > 0), dopadne a dopad ho zbrzdí
{ const zgf = (x) => (x < 40 ? 0.12 * x : Math.max(0, 4.8 - 0.216 * (x - 40))); const q = nove({ vx: 35, u: 35 }); let vz = 0, dop = 0;
  for (let i = 0; i < 720; i++) { krok(q, { gas: true, brake: false, hb: false, steer: 0 }, KROK, A, 0.12, zgf(q.x)); vz = Math.max(vz, q.vzduch || 0); dop = Math.max(dop, q.dopad); }
  assert(vz > 0.5 && dop > 3, `skok ${vz} ${dop}`); assert(q.z - zgf(q.x) < 0.01, 'po dopadu na zemi'); }
// zatáčka: vlevo (−1) zatočí přídí doleva (h roste), vpravo naopak; stáčení nepřekročí BOK·mu·g/v
c = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: -1 }, A, 1); assert(c.h > 0.3, `vlevo ${c.h}`);
c = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 1 }, A, 1); assert(c.h < -0.3);
c = jed(nove({ vx: 40, u: 40 }), { steer: 1 }, A, 0.5); assert(Math.abs(c.r) <= 2.4 * 1.22 * 9.81 / Math.max(c.u, 1) + 1e-3, `stáčení ${c.r}`);   // asfalt: √(mu·mu0) = mu0 = 1,22
// při stejné akci klouže víc šotolina než asfalt; ruční brzda uvolní zadek
const slip = (p, hb) => { const q = jed(nove({ vx: 20, u: 20 }), { gas: true, steer: 0.2, hb }, p, 1); return Math.abs(q.w) / Math.hypot(q.u, q.w); };
assert(slip(S, false) > slip(A, false), 'šotolina klouže víc');
assert(slip(A, true) > 2 * slip(A, false) && slip(A, true) > 0.15, `ručka ${slip(A, true)}`);
// drift se vyrovná: po povolení ruční brzdy a narovnání kol zmizí příčná rychlost do 1,5 s, auto jede dál přibližně tím směrem
c = jed(nove({ vx: 25, u: 25 }), { gas: true, steer: 1, hb: true }, A, 0.8);
const wDrift = Math.abs(c.w); assert(wDrift > 3, `drift ${wDrift}`);
jed(c, { gas: true, steer: 0 }, A, 1.5); assert(Math.abs(c.w) < 0.5 && c.u > 5, `vyrovnání w=${c.w} u=${c.u}`);
// bez průletu zdí: auto 150 km/h (42 m/s) do 6 m široké budovy se zastaví před ní (osm bodů skříně + vytlačení po normále)
const zed = budovy([[10, -30, 16, -30, 16, 30, 10, 30]]);
for (const v of [42, 60]) {
  c = nove({ vx: v, u: v }); let maxX = -1e9, impact = 0;
  for (let i = 0; i < 480; i++) { krok(c, { gas: true, brake: false, hb: false, steer: 0 }, KROK, A); const h = naraz(zed, c); if (h) impact = Math.max(impact, odraz(c, h)); maxX = Math.max(maxX, c.x + 1.85); }
  assert(maxX < 10.2, `proletělo zdí ${maxX} při ${v}`);
  assert(impact > v * 0.9, `náraz ${impact}`);
}
c = nove({ vx: 30, u: 30 }); const hz = naraz(zed, nove({ x: 8.5, vx: 30 })); const vA = Math.hypot(c.vx, c.vy); c.x = 8.5; odraz(c, naraz(zed, c));
assert(Math.abs(c.r) > 1, `náraz mimo osu roztočí auto (r=${c.r})`);          // impuls v rohu auta má páku, auto se otočí
for (let q = 0; q < 40; q++) { const h = naraz(zed, c); if (!h) break; odraz(c, h); }
assert(Math.hypot(c.vx, c.vy) < vA * 0.5, `ztráta rychlosti ${Math.hypot(c.vx, c.vy)}`);
assert(hz.nx === -1);
// klávesové řízení: plný rejd za 1/12 s (12/s), k nule rychleji (16/s)
assert(Math.abs(hladce(0, 1, 0.05) - 0.6) < 1e-9); assert.equal(hladce(0.9, 1, 0.05), 1); assert(Math.abs(hladce(1, -1, 0.05) - 0.4) < 1e-9); assert(Math.abs(hladce(1, 0, 0.05) - 0.2) < 1e-9);

// poloha na trati: přímka podél x po 5 m; d > 0 vlevo od směru jízdy; hledá jen v okně kolem posledního indexu
const tr = { xy: Array.from({ length: 81 }, (_, i) => [i * 5, 0]), S: Array.from({ length: 81 }, (_, i) => i * 5) };
let n = najdi(tr, 52, 3, 8); assert(n.i === 10 && Math.abs(n.s - 52) < 1e-9 && Math.abs(n.d - 3) < 1e-9 && n.tx === 1, JSON.stringify(n));
assert(najdi(tr, 52, -2, 8).d < 0, 'vpravo');
assert(najdi(tr, 300, 0, 0).i <= 40, "okno dopředu je omezené");
assert(najdi(tr, 300, 0, 0).s <= 200, "skok dál než okno se nekoná");
// smyčka vedoucí blízko sama sebe: bod u začátku s indexem u konce se nechytí na začátek
const sm = { xy: Array.from({ length: 81 }, (_, i) => (i <= 40 ? [i * 5, 0] : [(80 - i) * 5, 3])), S: Array.from({ length: 81 }, (_, i) => i * 5) };
assert(najdi(sm, 100, 1, 60).i >= 52, 'smyčka: hledá se u posledního indexu, ne u začátku');

// budovy: bod uvnitř čtverce 10×10, auto 3,7 m dlouhé narazí přídí
const B = budovy([[10, 10, 20, 10, 20, 20, 10, 20]]);
assert(vBudove(B, 15, 15) && !vBudove(B, 5, 15) && !vBudove(B, 15, 25));
assert(naraz(B, { x: 8.5, y: 15, h: 0 }) && !naraz(B, { x: 5, y: 15, h: 0 }) && !naraz(B, { x: 5, y: 15, h: Math.PI }));
const hit = naraz(B, { x: 8.5, y: 15, h: 0 }); assert(hit.nx === -1 && Math.abs(hit.ny) < 1e-9 && Math.abs(hit.depth - 0.35) < 1e-9, JSON.stringify(hit));   // 8,5 + 1,85 − 10

// zkratka přes serpentinu: najdi() skočí o 150 m dál, postup jen o ujetou vzdálenost
let sm2 = 0; for (let i = 0; i < 60; i++) sm2 = pokrok(sm2, 150, 20, 1 / 60);
assert(sm2 < 50, 'zkratka nepřeskočí kontroly: ' + sm2);
assert.equal(pokrok(100, 100.3, 20, 1 / 60), 100.3); assert.equal(pokrok(100, 90, 20, 1 / 60), 100);
assert(pokrok(0, 100, 0, 1) > 0, 'stojící auto u cíle postoupí');

// rozpis zatáček: rovinka bez zatáčky; oblouk poloměru 30 m o 90° vlevo = jedna zatáčka vlevo stupně 3; půlkruh 8 m vpravo = vracák; esíčko dá dvě opačné
const jedna = (h, krok, kz, n) => { const o = [[0, 0]]; let x = 0, y = 0, a = h; for (let i = 0; i < n; i++) { a += kz * krok; x += Math.cos(a) * krok; y += Math.sin(a) * krok; o.push([x, y]); } return o; };
const spoj = (...casti) => { let x = 0, y = 0, a = 0; const o = [[0, 0]]; for (const [kz, d] of casti) for (let i = 0; i < Math.round(d / 5); i++) { a += kz * 5; x += Math.cos(a) * 5; y += Math.sin(a) * 5; o.push([x, y]); } return o; };
assert.deepEqual(zatacky(spoj([0, 300])), [], 'rovinka');
let z = zatacky(spoj([0, 100], [1 / 30, 47], [0, 100])); assert(z.length === 1 && z[0].dir === 1 && z[0].g === 3 && !z[0].vracak && z[0].s > 80 && z[0].s < 130, JSON.stringify(z));
z = zatacky(spoj([0, 60], [-1 / 8, 25], [0, 60])); assert(z.length === 1 && z[0].dir === -1 && z[0].vracak && z[0].g === 1, JSON.stringify(z));
z = zatacky(spoj([0, 80], [1 / 50, 80], [0, 60], [-1 / 50, 80], [0, 80])); assert(z.length === 2 && z[0].dir === 1 && z[1].dir === -1 && z[0].g === 4, JSON.stringify(z));

assert.equal(fmt(65.43), '1:05.4'); assert.equal(fmt(9.96), '0:10.0'); assert.equal(fmt(0), '0:00.0');
// odezva řízení: v 50 km/h na asfaltu změní auto směr jízdy o 15° do 0,3 s od stisku (klávesa přes hladce), v zimě do 0,4 s
for (const [p, lim] of [[A, 0.3], [povrch('a', 'winter', 'clear'), 0.4]]) {
  const q = nove({ vx: 14, u: 14 }); let s = 0, t = 0;
  while (Math.abs(Math.atan2(q.vy, q.vx)) < 0.26 && t < 2) { s = hladce(s, 1, KROK); krok(q, { gas: true, brake: false, hb: false, steer: s }, KROK, p); t += KROK; }
  assert(t < lim, `odezva řízení ${t.toFixed(2)} s`);
}
console.log('rallye OK');
