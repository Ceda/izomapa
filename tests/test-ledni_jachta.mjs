import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/ledni_jachta/ledni_jachta.js', 'utf8');
const { polara, trat, NOGO, tenky, naTenkem, prolom, uhel, optOtez, trimF } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { polara, trat, NOGO, tenky, naTenkem, prolom, uhel, optOtez, trimF };')();
// polára: vítr fouká na východ; proti větru (na západ) a v mrtvém úhlu stojí, napříč skoro naplno, po větru pomaleji
const WD = [1, 0], f = (deg) => polara(Math.PI - deg * Math.PI / 180, WD);   // deg = úhel od směru, odkud fouká
assert.strictEqual(f(0), 0, 'proti větru'); assert.strictEqual(f(40), 0, 'mrtvý úhel'); assert(f(50) > 0, 'těsně za mrtvým úhlem jede');
assert(f(90) > 0.9, 'napříč větru'); assert(f(180) > 0.3 && f(180) < 0.7, 'po větru');
let mx = 0, at = 0; for (let d = 0; d <= 180; d++) if (f(d) > mx) { mx = f(d); at = d; }
assert(mx <= 1 && at >= 90 && at <= 130, `nejrychlejší kurz ${at}°`);
for (let d = 0; d <= 180; d++) assert(Math.abs(f(d) - polara(Math.PI + d * Math.PI / 180, WD)) < 1e-9, 'souměrná na obě strany');
assert(NOGO > 0.7 && NOGO < 0.9);
console.log('polara OK');
// otěž: optimum klesá od ostrého kurzu k větru po větru, rychlost je nejlepší v optimu
const rad = (d) => d * Math.PI / 180;
for (let d = 1; d <= 180; d++) assert(optOtez(rad(d)) <= optOtez(rad(d - 1)) + 1e-12, `optimum otěže monotónní (${d}°)`);
assert(Math.abs(optOtez(rad(45)) - 0.9) < 0.01 && Math.abs(optOtez(rad(90)) - 0.55) < 0.01 && Math.abs(optOtez(rad(170)) - 0.15) < 0.01, 'optimum 45°/90°/170°');
assert(Math.abs(uhel(Math.PI / 2, WD) - Math.PI / 2) < 1e-9, 'úhel napříč');
for (const d of [50, 90, 120, 175]) {
  const o = optOtez(rad(d)); assert.strictEqual(trimF(o, o), 1, 'v optimu naplno');
  for (let x = 0; x <= 1; x += 0.05) assert(trimF(x, o) <= 1 && trimF(x, o) >= 0.45 - 1e-12, 'rychlost 0,45–1');
}
assert(Math.abs(trimF(0, 0.6) - 0.45) < 1e-9 && trimF(0.5, 0.6) > trimF(0.3, 0.6), 'čím dál od optima, tím pomaleji');
console.log('otez OK');
// trať na čtvercovém jezeře 1 × 1 km; jezírko 60 × 60 m trať nemá
const ctverec = (a, b) => ({
  box: [0, 0, a, b], inside: (x, y) => x > 0 && x < a && y > 0 && y < b,
  dist: (x, y) => Math.min(x, y, a - x, b - y),
});
const A = ctverec(1000, 1000), T = trat(A, 5, 50, 350, 25);
assert.strictEqual(T.boje.length, 5, 'pět praporků');
const body = [T.start, ...T.boje];
for (const p of body) assert(A.inside(...p) && A.dist(...p) >= 40, `bod u břehu ${p}`);
for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length; j++) assert(Math.hypot(body[i][0] - body[j][0], body[i][1] - body[j][1]) >= 40, 'praporky moc blízko');
for (const p of T.boje) assert(Math.hypot(p[0] - T.start[0], p[1] - T.start[1]) <= 350, 'praporek daleko od startu');
assert.deepStrictEqual(trat(A, 5, 50, 350, 25), T, 'trať se mění');
assert(Math.abs(T.start[0] - 500) < 25 && Math.abs(T.start[1] - 500) < 25, 'start uprostřed');
assert.strictEqual(trat(ctverec(60, 60), 5, 50, 350, 25), null, 'jezírko bez místa pro trať');
console.log('trat OK');
// tenký led: 2–4 skvrny 15–30 m, pořád stejně, na ledu, ne přes praporek a mimo přímou spojnici
const P = tenky(A, T);
assert(P.length >= 2 && P.length <= 4, `počet skvrn ${P.length}`);
assert.deepStrictEqual(tenky(A, T), P, 'tenký led se mění');
for (const p of P) {
  assert(p.r >= 15 && p.r <= 30 && A.inside(p.x, p.y) && A.dist(p.x, p.y) >= p.r, `skvrna u břehu ${JSON.stringify(p)}`);
  for (const q of body) assert(!naTenkem([p], q[0], q[1]), 'praporek na tenkém ledu');
}
const usek = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const trasa = [...body, T.start];
for (let i = 0; i < trasa.length - 1; i++) for (let k = 0; k <= 1; k += 0.02) assert(!naTenkem(P, ...usek(trasa[i], trasa[i + 1], k)), 'přímá spojnice přes tenký led');
// prolomení: jízda přímo přes skvrnu rychlostí v, krok 0,05 s (jako ve hře: na skvrně čas roste, mimo ni klesá)
const jizda = (p, v, odsaz) => {
  let tl = 0;
  for (let x = p.x - p.r - 5; x < p.x + p.r + 5; x += v * 0.05) {
    if (naTenkem([p], x, p.y + odsaz)) { tl += 0.05; if (prolom(tl, v)) return true; } else tl = Math.max(0, tl - 0.05);
  }
  return false;
};
const S = { x: 0, y: 0, r: 20 };
assert(jizda(S, 15, 0), 'přes střed i rychle propadne'); assert(jizda(S, 3, 19), 'pomalu i okrajem propadne');
assert(!jizda(S, 15, 18), 'rychle okrajem projede'); assert(!prolom(1, 10) && prolom(1.3, 10) && prolom(0.4, 2));
console.log('tenky led OK');
