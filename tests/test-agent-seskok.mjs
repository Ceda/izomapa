// Seskok z An-2 pro agenty (zavody/hry/seskok.js): tahy na umělých datech, bez Cloudflare a bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const H = await import('../zavody/hry/seskok.js');

// kříž v (0, 0), jezero 400 × 400 m kus na východ
const ov = { cam: { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] },
  places: [{ name: 'Letiště (test)', xy: [2500, 2500] }], districts: [],
  doplnky: { seskok: { data: {} }, letiste: { data: { dz: [0, 0] } }, lode: { data: { voda: [[[-200, 300], [-200, 700], [200, 700], [200, 300]]] } } } };
const W = H.svet(ov), WW = W;
assert(W && W.dz[0] === 0 && W.dz[1] === 0 && W.V.inside(500, 0) && !W.V.inside(0, 0), 'svět: kříž a jezero');
assert.strictEqual(H.svet({ doplnky: { seskok: {} } }), null, 'bez dz hra není');
assert.strictEqual(H.svet({ doplnky: { letiste: { data: { dz: [0, 0] } } } }), null, 'bez doplňku seskok hra není');

const DEN = Date.UTC(2026, 6, 15, 10), NOC = Date.UTC(2026, 6, 15, 22), ZIMA = Date.UTC(2026, 0, 15, 12);
assert(H.dostupna(DEN) === '' && H.dostupna(NOC) && H.dostupna(ZIMA), 'den ano, noc a zima ne');
for (const t of [NOC, ZIMA]) { const S = H.start(1, t, W), o = H.tah(S, W, 'start', [], t); assert(o.konec && o.skore === 0, 'nedostupná = konec hned'); assert.strictEqual(H.zive(S, W), null); }

const OTOC = 0.7, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// chytrý: skok nad křížem, padák hned, míří tak, aby ho rychlost nad zemí nesla ke kříži, podrážka z ~8 m
function chytry(S, W) {
  const s = S.s;
  if (s.faze === 'letadlo') return ['skoc', String(Math.round(((W.dz[0] - s.x) * Math.cos(s.h) + (W.dz[1] - s.y) * Math.sin(s.h)) / 40) - 1)];
  if (s.faze === 'pad') return ['otevri'];
  const T = s.z / Math.max(1, s.vz);
  if (T < 5) return ['podraz', String(Math.max(0, Math.round((s.z - 8) / Math.max(1, s.vz))))];
  const dx = W.dz[0] - s.x, dy = W.dz[1] - s.y, ax = dx / T - S.W[0], ay = dy / T - S.W[1];
  let va = Math.hypot(ax, ay), cil = Math.atan2(ay, ax);
  if (va < 4) cil = Math.atan2(-S.W[1], -S.W[0]);                    // blízko: čelem proti větru a brzdit
  const b = Math.max(0, Math.min(0.6, (10 - Math.max(4, Math.min(10, va))) / 6));   // 7 a víc = plná brzda, podrážka by se nepočítala
  const d = wrap(cil - s.h), krok = 2, tah = Math.max(-1, Math.min(1, d / (OTOC * krok)));
  const q = (x) => String(Math.round(Math.min(1, x) * 10));
  return ['rid', q(b + Math.max(0, tah)), q(b + Math.max(0, -tah)), String(Math.abs(tah) > 0.2 ? krok : Math.max(1, Math.min(10, Math.round((T - 5) / 3))))];
}
// naivní: skočí hned, padá, dokud se padák sám neotevře, a pak jen letí rovně
const naivni = (S) => (S.s.faze === 'letadlo' ? ['skoc', '0'] : S.s.faze === 'pad' ? ['pad', '15'] : ['rid', '0', '0', '30']);

// polovičatý: skočí nad křížem a otevře hned (jako chytrý), ale neřídí a nebrzdí podrážkou
const rovne = (S, W) => (S.s.faze === 'padak' ? ['rid', '0', '0', '30'] : chytry(S, W));

function partie(seed, hrac, W = WW) {
  const S = H.start(seed, DEN, W), log = [];
  let o = H.tah(S, W, 'start', [], DEN); log.push(o.text);
  assert(o.volby.length >= 3 && o.volby.length <= 5 && o.vzor.length, 'volby a vzor');
  assert(H.zive(S, W)?.hra === 'seskok', 'letadlo je na mapě vidět');
  for (let k = 0; k < 45 && !o.konec; k++) {
    const [p, ...a] = hrac(S, W); assert(a.every((x) => /^[a-z0-9_-]{1,40}$/.test(x)), `argument ${a}`);
    o = H.tah(S, W, p, a, DEN); log.push(`> ${[p, ...a].join('/')}\n${o.text}`);
    structuredClone(S);
  }
  assert(o.konec, 'seskok skončí'); assert.strictEqual(H.zive(S, W), null, 'po dopadu není vidět');
  assert(H.tah(S, W, 'rid', ['0', '0', '5'], DEN).konec, 'po konci už nic');
  return { S, log, o };
}
const a = partie(5, chytry), b = partie(5, chytry);
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed = stejná partie');
assert.deepStrictEqual(structuredClone(a.S), a.S, 'stav projde structuredClone');
let sc = 0, sn = 0, sr = 0, mek = 0;
for (let s = 1; s <= 30; s++) { const c = partie(s, chytry); sc += c.o.skore; mek += c.S.s.mekke ? 1 : 0; sn += partie(s, naivni).o.skore; sr += partie(s, rovne).o.skore; }
console.log(`body za 30 seskoků: chytrý ${sc} (měkce ${mek}×), skok nad křížem bez řízení ${sr}, naivní ${sn}`);
assert(sc > 30 * 60 && sc > 3 * sn && sc > 2 * sr, 'chytrá strategie má porazit naivní');
assert(mek >= 20, 'podrážka z ~8 m má většinou vyjít');
console.log(a.log.slice(0, 4).join('\n\n'));

// neplatné tahy nic nerozbijí a tah nepočítají; konec = vzdání
const S = H.start(2, DEN, W); H.tah(S, W, 'start', [], DEN);
for (const [p, ...x] of [['rid', '0', '0', '5'], ['skoc', '999'], ['skoc', 'x'], ['otevri'], ['podraz', '3']]) { const o = H.tah(S, W, p, x, DEN); assert(!o.konec && /nejde/.test(o.text), `${p}: má odmítnout`); }
assert.strictEqual(S.n, 0);
assert(H.tah(S, W, 'konec', [], DEN).konec);
// strop tahů: kdo jen čeká po 1 s, dosedne po 40. tahu
{ const S = H.start(3, DEN, W); H.tah(S, W, 'start', [], DEN); H.tah(S, W, 'skoc', ['20'], DEN); H.tah(S, W, 'otevri', [], DEN); let o;
  for (let k = 0; k < 50 && !o?.konec; k++) o = H.tah(S, W, 'rid', ['0', '0', '1'], DEN);
  assert(o.konec && /Došly tahy/.test(o.text) && S.n === 40, 'strop 40 tahů'); }
// dopad do jezera = 0 b. (kříž uprostřed jezera)
const V = partie(5, chytry, { ...W, dz: [500, 0] });
assert(/jezeře/.test(V.o.text) && V.o.skore === 0, 'voda = 0 b.');
console.log('agent-seskok OK');
