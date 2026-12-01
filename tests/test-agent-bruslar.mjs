// Hry pro agenty: bruslař na umělém čtvercovém jezeře (bez dat města). Chytrý agent jezdí osmičky a utíká od hloučků
// a břehu, naivní jen jezdí rovně nebo se točí na místě bez ohledu na lidi.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const B = await import('../zavody/hry/bruslar.js');

// jezero 600 × 600 m (lat = y, lon = x); u startu hlouček 6 lidí v poloměru 14 m, kolem 40 bruslařů
const cam = { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] };
const zima = { bruslari: [{ nazev: 'hlouček', q: [0, 0], pocet: 6, radius: 14 }, { nazev: 'střed', q: [0, 0], pocet: 40, radius: 150 }] };
const ov = { cam, places: [{ name: 'Hráz', xy: [2500, 2500] }], districts: [], doplnky: { lode: { data: { voda: [[[-300, -300], [300, -300], [300, 300], [-300, 300]]], zima } } } };
assert.strictEqual(B.svet(ov), null, 'jen se zapnutým doplňkem');
ov.doplnky.bruslar = { data: {} };
const W = B.svet(ov);
assert(W && W.sk.length === 2, 'svět');
const ZIMA = Date.UTC(2026, 0, 15, 10), LETO = Date.UTC(2026, 6, 15, 10), NOC = Date.UTC(2026, 0, 15, 21);
assert(B.dostupna(ZIMA) === '' && B.dostupna(LETO) && B.dostupna(NOC), 'jen v zimě ve dne');
assert(B.tah(B.start(1, LETO, W), W, 'start', [], LETO).konec, 'mimo zimu konec hned');

const nej = (o) => o.volby[0][1];   // první volba = jízda směrem s nejvíc volným ledem
function partie(seed, strategie) {
  const S = B.start(seed, ZIMA, W), log = [];
  let o = B.tah(S, W, 'start', [], ZIMA); log.push(o.text);
  assert(B.zive(S) && o.volby.length >= 3 && o.vzor.length, 'start');
  let i = 0;
  while (!o.konec) {
    let p;
    if (strategie === 'rovne') p = 'jed/90/6';
    else if (strategie === 'piruety') p = 'piruet/3';
    else {   // chytrý: od hloučku a břehu pryč, jinak osmičky
      const blizko = /do 8 m: ([1-9])/.exec(o.text), breh = /Břeh: (\d+) m/.exec(o.text);
      if (/PRASKÁ/.test(o.text) || (blizko && +blizko[1] >= 1) || +breh[1] < 15) p = nej(o).replace(/\/4$/, '/3');
      else p = i++ % 2 ? 'kruh/vpravo' : 'kruh/vlevo';
    }
    o = B.tah(S, W, ...((x) => [x[0], x.slice(1)])(p.split('/')), ZIMA); log.push(`> ${p}\n${o.text}`);
    assert.doesNotThrow(() => structuredClone(S), 'sezení musí jít uložit');
    assert(typeof o.text === 'string' && o.text.length);
  }
  return { S, o, log, propad: /propadl/.test(o.text) };
}
const a = partie(3, 'chytra'), b = partie(3, 'chytra');
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed, stejná partie');
assert(!B.zive(a.S), 'po konci hráč zmizí');
console.log(a.log.slice(0, 3).join('\n\n'));

let sum = { chytra: 0, rovne: 0, piruety: 0 }, pad = { chytra: 0, rovne: 0, piruety: 0 };
for (let s = 1; s <= 20; s++) for (const k of Object.keys(sum)) { const p = partie(s, k); sum[k] += p.o.skore; pad[k] += p.propad; }
console.log('body za 20 partií', sum, 'propadnutí', pad);
assert(sum.chytra > sum.rovne && sum.chytra > sum.piruety, 'chytrá strategie má vyhrát');
assert(pad.piruety > pad.chytra, 'kdo se točí v hloučku, propadne se');

// neplatné příkazy nic nerozbijí a tah nezapočítají
const S = B.start(5, ZIMA, W); B.tah(S, W, 'start', [], ZIMA);
for (const [p, ...x] of [['jed', '400', '3'], ['jed', '90', '99'], ['kruh', 'nahoru'], ['piruet', '9'], ['letet']]) assert(/neznám/.test(B.tah(S, W, p, x, ZIMA).text), p);
assert.strictEqual(S.n, 0);
assert(/rozjet/.test(B.tah(S, W, 'skok', [], ZIMA).text));
assert(B.tah(S, W, 'konec', [], ZIMA).konec);
console.log('agent bruslař OK');
