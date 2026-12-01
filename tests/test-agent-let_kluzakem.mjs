// Let kluzákem pro agenty (zavody/hry/let_kluzakem.js): tahová logika na umělé rovné mapě 3 × 3 čtverce, bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const K = await import('../zavody/hry/let_kluzakem.js');

// lon0 = lat0 = 0, kx = ky = 1: svět = [lon, lat]; jezero 1,2 × 1,2 km uprostřed, 6 cílů střídavě u západního a východního
// okraje (úseky ~5 km: rovnou bez termik se nedoletí)
const grounds = [];
for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) grounds.push({ cx: i * 2300, cy: j * 2300, g: [[200, 200], [200, 200]] });
const cile = Array.from({ length: 6 }, (_, k) => [`Cíl ${k + 1}`, 2400 - k * 960, k % 2 ? 2600 : -2600]);
const ov = { cam: { half: 1150, grounds, lon0: 0, lat0: 0, kx: 1, ky: 1 },
  doplnky: { let_kluzakem: { data: { cile, teplo: [], voda: [[[-600, -600], [600, -600], [600, 600], [-600, 600]]] } } } };
const W = K.svet(ov);
assert(W && W.cile.length === 6 && W.gz(100, 100) === 200, 'svět: cíle a terén');
assert.strictEqual(K.svet({ cam: ov.cam, doplnky: {} }), null, 'bez doplňku hra není');
assert.strictEqual(K.svet({ cam: ov.cam, doplnky: { let_kluzakem: { data: { cile: [['daleko', 9000, 9000]] } } } }), null, 'bez cíle uvnitř mapy hra není');

const DEN = Date.UTC(2026, 6, 15, 10), NOC = Date.UTC(2026, 6, 15, 22), ZIMA = Date.UTC(2026, 0, 15, 11);
assert(K.dostupna(DEN) === '' && K.dostupna(NOC) && K.dostupna(ZIMA), 'jen ve dne a mimo zimu');
for (const t of [NOC, ZIMA]) { const S = K.start(1, t, W), o = K.tah(S, W, 'start', [], t); assert(o.konec && o.skore === 0, 'mimo dobu letu konec hned'); assert.strictEqual(K.zive(S, W), null); }

// naivní agent letí pořád rovnou k cíli; chytrý v termice krouží do 900 m a k termice odbočí, když na cíl nemá výšku
const cislo = (re, t) => +(re.exec(t) || [, NaN])[1];
function let_(seed, now, chytry) {
  const S = K.start(seed, now, W), log = [];
  let o = K.tah(S, W, 'start', [], now);
  assert(o.volby.length >= 3 && o.volby.length <= 5 && o.vzor.length, 'volby a vzor');
  assert.strictEqual(o.volby[0][1], 'cil/60', 'první volba vede k cíli');
  while (!o.konec) {
    const h = cislo(/Výška nad terénem (\d+) m/, o.text), need = cislo(/potřebuješ asi (\d+) m/, o.text);
    const kTermice = o.volby.find((v) => v[0].includes('termice'));
    let p = o.volby[0][1];
    if (chytry && /Jsi v termice|Vletěl jsi do termiky/.test(o.text) && h < 900) p = 'krouz/vlevo/30';
    else if (chytry && h < need + 150 && kTermice) p = kTermice[1];
    const [cmd, ...a] = p.split('/');
    o = K.tah(S, W, cmd, a, now); log.push(`> ${p}\n${o.text}`);
    assert.doesNotThrow(() => structuredClone(S), 'sezení musí jít uložit');
    if (!o.konec) assert(K.zive(S, W)?.extra.z >= 0, 'za letu je kluzák na mapě');
  }
  assert.strictEqual(K.zive(S, W), null, 'po přistání zmizí');
  return { skore: o.skore, log, S };
}
const a = let_(3, DEN, true), b = let_(3, DEN, true);
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed a hodina, stejný let');
let ch = 0, na = 0, chC = 0, naC = 0;
for (let h = 0; h < 7; h++) for (let s = 1; s <= 4; s++) {
  const t = DEN + h * 3600e3, c = let_(s, t, true), n = let_(s, t, false);
  ch += c.skore; na += n.skore; chC += c.S.ci; naC += n.S.ci;
}
console.log(`let kluzákem za 28 letů: krouží v termikách ${ch} b. (${chC} cílů) / letí rovnou ${na} b. (${naC} cílů)`);
assert(ch > na * 1.2, 'kroužit v termikách se má vyplatit');

// neplatné tahy nic nezmění a nezvýší počet tahů
const S = K.start(1, DEN, W); K.tah(S, W, 'start', [], DEN);
const pred = JSON.stringify(S);
for (const [p, ...x] of [['kurz', '400', '30'], ['kurz', '90', '2'], ['kurz', '90', '30', 'turbo'], ['krouz', 'nahoru', '30'], ['krouz', 'vlevo', '30', 'rychle'], ['cil', '30', 'pomalu', 'x'], ['cil'], ['skoc']]) {
  const o = K.tah(S, W, p, x, DEN); assert(/Takový tah nejde/.test(o.text) && !o.konec, `${p}: neplatný tah`);
}
assert.strictEqual(JSON.stringify(S), pred, 'neplatný tah stav nemění');
assert(K.tah(S, W, 'konec', [], DEN).konec, 'vzdát');
console.log('agent-let_kluzakem OK');
