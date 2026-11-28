// Doplněk letiste, přelety: rozvrh planPrelety je čistá funkce hodin a počasí (doplnky/letiste/letiste.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let inst = null;
vm.runInContext(fs.readFileSync(new URL('../doplnky/letiste/letiste.js', import.meta.url), 'utf8'),
  vm.createContext({ window: { Izomapa: { registerPlugin(id, i) { inst = i; } } } }));
const plan = inst.planPrelety;
const P = JSON.parse(fs.readFileSync(new URL('../priklady/letiste.sample.json', import.meta.url), 'utf8')).prelety;
const W = (q) => [(q[1] - 14.9) * 70800, (q[0] - 50.4) * 111300];     // lat/lon -> m, střed mapy u ukázkového letiště
const env = (season = 'summer', weather = 'clear', night = 0) => ({ season, weather, night });
const T0 = Date.UTC(2026, 6, 4, 0, 0, 0) / 1000;                       // sobota 4. 7. 2026
const count = (e, t0 = T0, days = 7, step = 60) => {
  let n = 0, max = 0, kl = 0;
  for (let t = t0; t < t0 + days * 86400; t += step) { const l = plan(P, W, t, e); n += l.length; max = Math.max(max, l.length); kl += l.filter((o) => o.ty === 'kluzak').length; }
  return { n, max, kl };
};

const leto = count(env());
assert.ok(leto.n > 0 && leto.max <= 3, `léto: ${JSON.stringify(leto)}`);
assert.ok(leto.kl > 0, 'v létě za jasna létají i kluzáky');
assert.equal(count(env('summer', 'rain')).n, 0, 'v dešti nic');
assert.equal(count(env('summer', 'fog')).n, 0, 'v mlze nic');
assert.equal(count(env('winter', 'snow')).n, 0, 've sněhu nic');
assert.equal(count(env('summer', 'clear', 0.8)).n, 0, 'v noci nic');
const jaro = count(env('spring'));
assert.ok(jaro.n < leto.n / 2 && jaro.kl === 0, `jaro méně a bez kluzáků: ${JSON.stringify(jaro)}`);
assert.ok(count(env('winter', 'clear')).n < jaro.n, 'v zimě skoro nic');
// víkend víc než všední den (14 týdnů léta)
let we = 0, wd = 0;
for (let d = 0; d < 98; d++) { const c = count(env(), T0 + d * 86400, 1, 120).n, g = new Date((T0 + d * 86400 + 43200) * 1000).getDay(); if (g === 0 || g === 6) we += c / 2; else wd += c / 5; }
assert.ok(we > wd * 1.5, `víkend ${we} / všední den ${wd} (za týden)`);
// deterministické a plynulé: stejný čas = stejná poloha, za 1 s se letadlo posune nejvýš o svou rychlost
let pairs = 0;
for (let t = T0; t < T0 + 2 * 86400; t += 30) {
  const a = plan(P, W, t, env()), b = plan(P, W, t, env()), c = plan(P, W, t + 1, env());
  assert.deepEqual(a, b);
  for (const o of a) { const q = c.find((x) => x.id === o.id); if (!q) continue; pairs++; assert.ok(Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) < 40, `skok ${o.ty}`); }
}
assert.ok(pairs > 0);
// let začíná i končí za okrajem mapy (nezmizí uprostřed): první a poslední poloha dál než 3,5 km od středu
const seen = new Map();
for (let t = T0; t < T0 + 3 * 86400; t += 2) for (const o of plan(P, W, t, env())) { const s = seen.get(o.id) || { a: o }; s.b = o; seen.set(o.id, s); }
for (const { a, b } of seen.values()) assert.ok(Math.hypot(a.x, a.y) > 3500 && Math.hypot(b.x, b.y) > 3500, `let ${a.ty} začíná nebo končí v mapě`);
assert.equal(plan({ cile: [] }, W, T0, env()).length, 0);
console.log('OK: přelety', JSON.stringify({ leto, jaro, we, wd }));
