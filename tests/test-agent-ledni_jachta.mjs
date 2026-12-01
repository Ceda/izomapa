// Lední jachta pro agenty (zavody/hry/ledni_jachta.js): tahový závod na umělém čtvercovém jezeře, bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const J = await import('../zavody/hry/ledni_jachta.js');

const ov = { cam: { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] },
  places: [{ name: 'Hráz', xy: [2500, 2500] }], districts: [],
  doplnky: { lode: { data: { voda: [[[-500, -500], [500, -500], [500, 500], [-500, 500]]] } } } };
assert.strictEqual(J.svet(ov), null, 'jen se zapnutým doplňkem');
ov.doplnky.ledni_jachta = { data: {} };
const W = J.svet(ov);
assert(W && W.T.boje.length === 5 && W.P.length >= 2, 'trať s 5 praporky a tenkým ledem');
const ZIMA = Date.UTC(2026, 0, 15, 10), LETO = Date.UTC(2026, 6, 15, 10), NOC = Date.UTC(2026, 0, 15, 20);
assert(J.dostupna(ZIMA) === '' && J.dostupna(LETO) && J.dostupna(NOC), 'jen v zimě ve dne');
assert(J.tah(J.start(1, LETO, W), W, 'start', [], LETO).konec, 'v létě konec hned');

const cislo = (re, t) => +re.exec(t)[1];
const rozdil = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
// naivní: pořád rovně na praporek s otěží napůl. Chytrý: čte azimut, vítr a tenký led; proti větru křižuje (75° od větru,
// strana blíž praporku), otěž podle úhlu k větru, na tenký led v cestě uhne, u břehu otočí na druhý bok.
function zavod(seed, chytry) {
  const S = J.start(seed, ZIMA, W), log = [];
  let o = J.tah(S, W, 'start', [], ZIMA); log.push(o.text);
  assert(o.volby.length >= 3 && o.vzor.length && J.zive(S), 'start: volby, vzor, hráč na mapě');
  let bok = 1;
  while (!o.konec) {
    const t = o.text, az = cislo(/azimut (\d+)°/, t), d = cislo(/: (\d+) m, azimut/, t), od = cislo(/\(z (\d+)°\)/, t);
    let a;
    if (!chytry) a = ['jed', String(az), '5', '10'];
    else {
      let k = az;
      if (rozdil(k, od) < 75) { const l = (od + 75) % 360, p = (od + 285) % 360; k = rozdil(l, az) + (bok > 0 ? 0 : 30) < rozdil(p, az) + (bok > 0 ? 30 : 0) ? l : p; }
      const h = cislo(/kurzem (\d+)°/, t);   // u břehu na druhý bok: kurz dál od současného
      if (/Břeh před přídí za ([1-3]?\d) m/.test(t) || /Náraz/.test(t)) { const l = (od + 75) % 360, p = (od + 285) % 360; k = rozdil(l, h) > rozdil(p, h) ? l : p; bok = -bok; }
      const v = Math.max(6, cislo(/rychlostí (\d+) km/, t) / 3.6);
      let s = Math.max(3, Math.min(20, Math.round(d / 10)));
      for (const m of t.matchAll(/okraj (\d+) m na azimutu (\d+)°, průměr (\d+)/g)) {
        if (+m[1] > d || rozdil(+m[2], k) > 40) continue;   // led za praporkem nebo mimo směr
        if (+m[1] < 80) k = (k + (((k - +m[2] + 360) % 360) < 180 ? 50 : -50) + 360) % 360;   // blízko: uhnout
        else s = Math.max(2, Math.min(s, Math.floor((+m[1] - 40) / v)));                     // dál: dojet jen kousek před něj
      }
      const u = rozdil(k, od) * Math.PI / 180, ot = u <= Math.PI / 4 ? 0.9 : u <= Math.PI / 2 ? 0.9 - 0.35 * (u - Math.PI / 4) / (Math.PI / 4) : Math.max(0.15, 0.55 - 0.4 * (u - Math.PI / 2) / (Math.PI / 3));
      a = ['jed', String(k), String(Math.round(ot * 10)), String(s)];
    }
    o = J.tah(S, W, a[0], a.slice(1), ZIMA); log.push(`> ${a.join('/')}\n${o.text}`);
    assert.doesNotThrow(() => structuredClone(S), 'sezení musí jít uložit');
  }
  return { o, S, log };
}
const a = zavod(3, true), b = zavod(3, true);
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed, stejný závod');
let ch = 0, na = 0, dojel = 0;
for (let s = 1; s <= 24; s++) { const c = zavod(s, true); ch += c.o.skore; dojel += /Cíl!/.test(c.o.text); na += zavod(s, false).o.skore; }
console.log(`lední jachta za 24 závodů: křižuje ${ch} (dojel ${dojel}×) / jede rovně ${na}`);
console.log(a.log.slice(-2).join('\n'));
assert(ch > na && dojel >= 12, 'křižovat a hlídat led se má vyplatit');
// neplatné tahy nic nerozbijí, vzdání = konec
const S = J.start(1, ZIMA, W); J.tah(S, W, 'start', [], ZIMA);
for (const [p, ...x] of [['jed', '400', '5', '5'], ['jed', '90', '11', '5'], ['jed', '90', '5', '0'], ['plachta'], ['jed', '90']]) assert(/Takový tah nejde/.test(J.tah(S, W, p, x, ZIMA).text), `${p}/${x}: neplatný`);
const kon = J.tah(S, W, 'konec', [], ZIMA), po = J.tah(S, W, 'jed', ['90', '5', '10'], ZIMA);
assert(kon.konec && po.konec && po.skore === kon.skore && po.text === kon.text, 'po konci už jen výsledek');
const c3 = zavod(4, true); assert(/Cíl!/.test(c3.o.text) && J.tah(c3.S, W, 'jed', ['90', '5', '10'], ZIMA).skore === c3.o.skore, 'cíl zůstane');
console.log('agent-hry lední jachta OK');
