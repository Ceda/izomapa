import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/ledni_jachta/ledni_jachta.js', 'utf8');
const { polara, trat, NOGO } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { polara, trat, NOGO };')();
// polára: vítr fouká na východ; proti větru (na západ) a v mrtvém úhlu stojí, napříč skoro naplno, po větru pomaleji
const WD = [1, 0], f = (deg) => polara(Math.PI - deg * Math.PI / 180, WD);   // deg = úhel od směru, odkud fouká
assert.strictEqual(f(0), 0, 'proti větru'); assert.strictEqual(f(40), 0, 'mrtvý úhel'); assert(f(50) > 0, 'těsně za mrtvým úhlem jede');
assert(f(90) > 0.9, 'napříč větru'); assert(f(180) > 0.3 && f(180) < 0.7, 'po větru');
let mx = 0, at = 0; for (let d = 0; d <= 180; d++) if (f(d) > mx) { mx = f(d); at = d; }
assert(mx <= 1 && at >= 90 && at <= 130, `nejrychlejší kurz ${at}°`);
for (let d = 0; d <= 180; d++) assert(Math.abs(f(d) - polara(Math.PI + d * Math.PI / 180, WD)) < 1e-9, 'souměrná na obě strany');
assert(NOGO > 0.7 && NOGO < 0.9);
console.log('polara OK');
// trať na čtvercovém jezeře 1 × 1 km; jezírko 60 × 60 m trať nemá
const ctverec = (a, b) => ({
  box: [0, 0, a, b], inside: (x, y) => x > 0 && x < a && y > 0 && y < b,
  dist: (x, y) => Math.min(x, y, a - x, b - y),
});
const A = ctverec(1000, 1000), T = trat(A, 5, 50, 350, 25);
assert.strictEqual(T.boje.length, 5, 'pět bójí');
const body = [T.start, ...T.boje];
for (const p of body) assert(A.inside(...p) && A.dist(...p) >= 40, `bod u břehu ${p}`);
for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length; j++) assert(Math.hypot(body[i][0] - body[j][0], body[i][1] - body[j][1]) >= 40, 'bóje moc blízko');
for (const p of T.boje) assert(Math.hypot(p[0] - T.start[0], p[1] - T.start[1]) <= 350, 'bóje daleko od startu');
assert.deepStrictEqual(trat(A, 5, 50, 350, 25), T, 'trať se mění');
assert(Math.abs(T.start[0] - 500) < 25 && Math.abs(T.start[1] - 500) < 25, 'start uprostřed');
assert.strictEqual(trat(ctverec(60, 60), 5, 50, 350, 25), null, 'jezírko bez místa pro trať');
console.log('trat OK');
