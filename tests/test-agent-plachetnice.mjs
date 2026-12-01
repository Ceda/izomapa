// Hry pro agenty: plachetnice (zavody/hry/plachetnice.js) na umělém jezeře, bez Cloudflare a bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const P = await import('../zavody/hry/plachetnice.js');

const ov = { cam: { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] },
  places: [{ name: 'Hráz', xy: [2500, 2500] }], districts: [],
  doplnky: { lode: { data: { voda: [[[-300, -300], [300, -300], [300, 300], [-300, 300]]] } } } };
assert.strictEqual(P.svet(ov), null, 'jen se zapnutým doplňkem');
ov.doplnky.plachetnice = { data: {} };
const W = P.svet(ov);
assert(W && W.T.boje.length === 4, 'trať se 4 bójkami');
const DEN = Date.UTC(2026, 6, 15, 10), ZIMA = Date.UTC(2026, 0, 15, 12), NOC = Date.UTC(2026, 6, 15, 22);
assert(P.dostupna(DEN) === '' && P.dostupna(ZIMA) && P.dostupna(NOC), 'jen mimo zimu ve dne');
assert(P.tah(P.start(1, ZIMA, W), W, 'start', [], ZIMA).konec, 'v zimě konec hned');

// chytrý čte text: na bójku přímo, v mrtvém úhlu křižuje 65° od větru (strana podle volné vody), otěž podle úhlu k větru
const cislo = (re, t) => +re.exec(t)[1];
const otez = (a) => (a <= 45 ? 9 : a <= 90 ? 9 - 3.5 * (a - 45) / 45 : Math.max(1.5, 5.5 - 4 * (a - 90) / 60));
const rozdil = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
function zavod(seed, chytry, typ = 'laser') {
  const S = P.start(seed, DEN, W); let o = P.tah(S, W, 'start', [], DEN);
  assert(o.volby.length === 3 && !P.zive(S), 'výběr lodi');
  o = P.tah(S, W, 'lod', [typ], DEN); assert(P.zive(S), 'na vodě je loď vidět');
  const od = cislo(/Vítr od .* \((\d+)°\)/, o.text);
  let strana = 1;
  while (!o.konec) {
    const bt = cislo(/(?:Bójka \d\/\d|Cíl \(start\)): kurz (\d+)°/, o.text), volno = cislo(/kurzu (\d+)/, o.text);
    let k = bt, ot = 5;
    if (chytry) {
      if (rozdil(bt, od) < 55) { if (volno < 40 && rozdil(cislo(/kurz (\d+)°, rychlost/, o.text), (od + strana * 65 + 360) % 360) < 20) strana = -strana; k = (od + strana * 65 + 360) % 360; }
      ot = Math.round(otez(rozdil(k, od)));
    }
    o = P.tah(S, W, 'jed', [String(Math.round(k) % 360), String(ot), '20'], DEN);
    assert.doesNotThrow(() => structuredClone(S), 'sezení musí jít uložit');
  }
  return { skore: o.skore, S, text: o.text };
}
const a = zavod(3, true), b = zavod(3, true);
assert.strictEqual(a.skore, b.skore, 'stejný seed, stejný závod');
assert.deepStrictEqual(a.S, b.S, 'stejný seed, stejný stav');
let ch = 0, na = 0, dojel = 0;
for (let s = 1; s <= 20; s++) { const z = zavod(s, true); ch += z.skore; dojel += z.S.cas != null; na += zavod(s, false).skore; }
console.log('plachetnice za 20 závodů: křižuje a drží otěž', ch, `(dojel ${dojel}×) / jede přímo s otěží 5`, na);
assert(ch > na && dojel >= 15, 'křižovat a držet otěž se má vyplatit');
// neplatné tahy nic nerozbijí a nespotřebují čas
const S = P.start(1, DEN, W); P.tah(S, W, 'start', [], DEN);
assert(/není/.test(P.tah(S, W, 'lod', ['parnik'], DEN).text) && !S.typ);
P.tah(S, W, 'lod', ['optimist'], DEN);
for (const x of [['400', '5', '10'], ['90', '11', '10'], ['90', '5', '60'], ['9.5', '5', '10'], ['90', '5']]) assert(/To teď nejde/.test(P.tah(S, W, 'jed', x, DEN).text) && S.t === 0, `jed/${x.join('/')}`);
// Laser v silném větru napříč s přitaženou plachtou se převrhne, povolená plachta ho narovná
let sd = 1; while (P.start(sd, DEN, W).ws < 1.25) sd++;
const L = P.start(sd, DEN, W); P.tah(L, W, 'start', [], DEN); P.tah(L, W, 'lod', ['laser'], DEN);
assert(/PŘEVRHL/.test(P.tah(L, W, 'jed', [String((L.od + 90) % 360), '10', '30'], DEN).text) && L.prev, 'převržení');
assert(/na kýlu/.test(P.tah(L, W, 'jed', [String((L.od + 90) % 360), '0', '10'], DEN).text) && !L.prev, 'narovnání');
const k = P.tah(S, W, 'konec', [], DEN); assert(k.konec && !P.zive(S));
console.log('agent-hry plachetnice OK');
