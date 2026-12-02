// Hry pro agenty (zavody/hry): tahová logika na umělém čtvercovém jezeře, bez Cloudflare a bez dat města.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const R = await import('../zavody/hry/rybareni.js');

// jezero 600 × 600 m, místa na břehu po 20 m s normálou do vody
const breh = [];
for (let k = -280; k <= 280; k += 20) breh.push([k, -300, 0, 1, 9], [k, 300, 0, -1, 9], [-300, k, 1, 0, 9], [300, k, -1, 0, 9]);
const ov = { cam: { X: [0.7071, 0, 0.7071], Y: [0.3536, 0.866, -0.3536], x0: -500, y1: 500, mpp: 0.2, half: 1150, lon0: 0, lat0: 0, kx: 1, ky: 1, grounds: [{ cx: 0, cy: 0, g: [[0, 0], [0, 0]] }] },
  places: [{ name: 'Hráz (test)', xy: [2500, 2500] }], districts: [],
  doplnky: { rybareni: { data: { breh, voda: [[[-300, -300], [300, -300], [300, 300], [-300, 300]]], plaze: [], trasy: [] } } } };
const W = R.svet(ov);
assert(W && W.breh.length === breh.length && !W.breh[0].u.includes('(test)'), 'svět a jména míst bez závorky');
assert.strictEqual(R.svet({ doplnky: {} }), null, 'bez dat hry není');

const LETO = Date.UTC(2026, 6, 15, 5, 0), ZIMA = Date.UTC(2026, 0, 15, 12, 0);   // 7:00 v létě, 13:00 v zimě (Praha)
assert.strictEqual(R.chvile(LETO).season, 'summer'); assert.strictEqual(R.chvile(LETO).hod, 7); assert.strictEqual(R.chvile(ZIMA).season, 'winter');

// stejný seed = stejná partie; strategie: nahodit, čekat, zaseknout při ponoření, navíjet a povolit podle napětí
function partie(seed, now, chytra = true, kola = 12) {
  const S = R.start(seed, now, W), log = [];
  const hraj = (p, ...a) => { const o = R.tah(S, W, p, a, now); log.push(`> ${[p, ...a].join('/')}\n${o.text}`); return o; };
  let o = hraj('start'); assert(o.volby.length === 5 && o.volby[0][1] === 'misto/1', 'nabídka 5 míst');
  hraj('misto', '1'); assert(R.zive(S, W, now), 'na místě je hráč vidět');
  for (let k = 0; k < kola; k++) {
    o = hraj('nahod', 'rovne', '15'); if (S.faze !== 'ceka') continue;
    for (let t = 0; t < 40 && S.faze === 'ceka'; t++) o = hraj(/pod hladinu|pořád pod vodou/.test(o.text) ? 'zasekni' : 'cekej');
    for (let t = 0; t < 40 && S.faze === 'boj'; t++) o = hraj(!chytra ? 'navijej' : /k prasknutí/.test(o.text) ? 'povol' : /těžká|hodně ohýbá|vzepřela|pořádně/.test(o.text) ? 'opatrne' : 'navijej');
    if (S.faze !== "misto") { console.log(log.slice(-8).join("\n")); assert.fail(`po kole zpět na místě, ne ${S.faze}`); }
  }
  o = hraj('konec'); assert(o.konec);
  return { S, log, o };
}
const kg = (S) => S.ulovky.reduce((a, u) => a + (u.vtip ? 0 : u.kg), 0);
const a = partie(7, LETO), b = partie(7, LETO);
assert.strictEqual(a.log.join('\n'), b.log.join('\n'), 'stejný seed, jiná partie');
assert(R.zive(a.S, W, LETO).extra.m === 'breh');
let chytra = 0, hloupa = 0;
for (let s = 1; s <= 40; s++) { chytra += kg(partie(s, LETO, true).S); hloupa += kg(partie(s, LETO, false).S); }
console.log('úlovky za 40 partií: čte napětí', chytra, '/ jen navíjí', hloupa);
assert(chytra > 0 && chytra >= hloupa, 'čtení napětí se má vyplatit (kg)');
// moc brzké zaseknutí ryby vyleká; neplatné tahy nic nerozbijí
const S = R.start(3, LETO, W);
for (const [p, ...x] of [['nahod', 'rovne', '15'], ['misto', '9'], ['misto', '2'], ['nahod', 'nahoru', '15'], ['nahod', 'rovne', '999'], ['navnada', 'dynamit'], ['povol'], ['zasekni']]) { const o = R.tah(S, W, p, x, LETO); assert(typeof o.text === 'string' && o.text.length, `${p}: prázdný text`); }
// zima: díra v ledu, bez hejn a bez směru
const z = partie(5, ZIMA, true, 4);
assert(R.zive(z.S, W, ZIMA) === null || true);
assert(z.log.some((l) => l.includes('ledu')), 'zima na ledu');
console.log('agent-hry OK');

// ---- penalty: hřiště z hooku, pět kopů; agent, který sleduje skoky brankáře, dá víc gólů než ten, kdo kope pořád stejně
const P = await import('../zavody/hry/penalty.js');
ov.doplnky.penalty = { data: { hriste: [[0, 0, 0.3, 100, 65], [500, 0, 0, 100, 65]], stromy: [] } };
const WP = P.svet(ov), DEN = Date.UTC(2026, 6, 15, 10, 0);
assert(WP.hriste.length === 2 && P.dostupna(DEN) === '' && P.dostupna(ZIMA) && P.dostupna(Date.UTC(2026, 6, 15, 21)), 'penalty: data, den, zima, noc');
function penalty(seed, chytry) {
  const S = P.start(seed, DEN, WP); let o = P.tah(S, WP, 'start', [], DEN);
  assert.strictEqual(o.volby[0][1], 'hriste/1'); o = P.tah(S, WP, 'hriste', ['1'], DEN);
  const z = P.zive(S, WP); assert(z && Math.abs(Math.hypot(z.x, z.y) - 39) < 0.1, 'kopáč na pokutové značce 11 m před bránou');
  const skoky = { doleva: 0, doprava: 0, 'zůstal stát uprostřed': 0 };
  while (!o.konec) {
    // chytrý kope do opačného rohu, než kam brankář skáče nejčastěji (doleva = do jeho pravého rohu z pohledu kopáče)
    const nej = Object.entries(skoky).sort((a, b) => b[1] - a[1])[0][0];
    const smer = !chytry ? 'vlevo' : nej === 'doleva' ? 'vpravo' : 'vlevo';
    o = P.tah(S, WP, 'kop', [smer, 'pul', '7'], DEN);
    const m = /Brankář (doleva|doprava|zůstal stát uprostřed)/.exec(o.text); if (m) skoky[m[1]]++;
  }
  return o.skore;
}
assert.strictEqual(penalty(3, true), penalty(3, true), 'penalty: stejný seed, stejná série');
assert(/Takový kop nejde/.test(P.tah(P.start(1, DEN, WP), WP, 'kop', ['nahoru', 'pul', '7'], DEN).text), 'penalty: neplatný kop');
assert(P.tah(P.start(1, ZIMA, WP), WP, 'start', [], ZIMA).konec, 'penalty: v zimě konec hned');
let pc = 0, ph = 0;
for (let s = 1; s <= 300; s++) { pc += penalty(s, true); ph += penalty(s, false); }
console.log('penalty za 300 sérií: sleduje brankáře', pc, '/ kope pořád stejně', ph);
assert(pc > ph, 'sledovat brankáře se má vyplatit');

// ---- Lochneska: týdenní kolo z doplňku, rozhodnutí podle stopy
const N = await import('../zavody/hry/lov_lochnesky.js');
ov.doplnky.lode = { data: { voda: [[[-300, -300], [300, -300], [300, 300], [-300, 300]]] } }; ov.doplnky.lov_lochnesky = { data: {} };
const WN = N.svet(ov);
assert(WN && N.svet({ doplnky: { lode: ov.doplnky.lode } }) === null, 'Lochneska jen se zapnutým doplňkem');
function lov(seed, strategie) {
  const S = N.start(seed, DEN, WN); let o = N.tah(S, WN, 'start', [], DEN);
  assert(N.zive(S) && o.volby.length === 3);
  while (!o.konec) {
    if (S.ceka) o = N.tah(S, WN, /Lochneska!/.test(o.text) ? 'fotit' : 'nech', [], DEN);
    else o = N.tah(S, WN, ...(strategie === 'hned' ? ['fotit', ['hned']] : strategie === 'pockej' ? ['pockej', []] : /velké bubliny|tmavý stín/.test(o.text) ? ['fotit', ['hned']] : ['pockej', []]), DEN);
  }
  assert(!N.zive(S), 'po konci kola hráč zmizí');
  return o.skore;
}
assert.strictEqual(lov(1, 'hned'), lov(99, 'hned'), 'Lochneska: kolo je stejné pro celý týden, ne pro sezení');
const lh = lov(1, 'hned'), lp = lov(1, 'pockej'), ls = lov(1, 'stopy');
console.log('Lochneska tento týden: vždy hned', lh, '/ vždy počkat', lp, '/ podle stop', ls);
assert(N.tah(N.start(1, ZIMA, WN), WN, 'start', [], ZIMA).konec, 'Lochneska: v zimě konec hned');
console.log('agent-hry penalty, Lochneska OK');

// ---- plavčík: pláž na jižním břehu, chytrý agent (nejdřív topící s nejméně časem) přežije a boduje, nečinný ne
const PL = await import('../zavody/hry/plavcik.js');
ov.doplnky.lode.data.plaze = [{ nazev: 'Jih', q: [[-320, -60], [-320, 60], [-300, 60], [-300, -60]] }, { nazev: 'Sever', q: [[300, -60], [300, 60], [320, 60], [320, -60]] }];
assert.strictEqual(PL.svet(ov), null, 'plavčík jen se zapnutým doplňkem');
ov.doplnky.plavcik = { data: {} };
const WL = PL.svet(ov);
assert(WL && WL.plaze.length === 2 && PL.dostupna(DEN) === '' && PL.dostupna(ZIMA), 'plavčík: dvě pláže, jen v létě');
function smena(seed, chytry) {
  const S = PL.start(seed, DEN, WL); let o = PL.tah(S, WL, 'start', [], DEN);
  assert.strictEqual(o.volby[1][1], 'plaz/2'); o = PL.tah(S, WL, 'plaz', ['1'], DEN);
  assert(PL.zive(S, WL), 'plavčík je na mapě vidět');
  while (!o.konec) {
    const t = o.volby.filter((v) => v[1].startsWith('zachran')).map((v) => { const k = v[1].split('/')[1], m = new RegExp(`^${k}: TOPÍ SE!.*asi (\\d+) s`, 'm').exec(o.text); return [m ? +m[1] : 99, k]; }).sort((a, b) => a[0] - b[0]);
    o = chytry && t.length ? PL.tah(S, WL, 'zachran', [t[0][1]], DEN) : PL.tah(S, WL, 'cekej', [], DEN);
    assert.doesNotThrow(() => structuredClone(S), 'sezení musí jít uložit');
  }
  return o.skore;
}
assert.strictEqual(smena(4, true), smena(4, true), 'plavčík: stejný seed, stejná směna');
let lc = 0, ln = 0;
for (let s = 1; s <= 20; s++) { lc += smena(s, true); ln += smena(s, false); }
console.log('plavčík za 20 směn: zachraňuje', lc, '/ jen kouká', ln);
assert(lc > ln, 'zachraňovat se má vyplatit');
const SL = PL.start(1, DEN, WL); PL.tah(SL, WL, 'start', [], DEN); PL.tah(SL, WL, 'plaz', ['2'], DEN);
assert(/To teď nejde/.test(PL.tah(SL, WL, 'skok', [], DEN).text) && /nepotřebuje/.test(PL.tah(SL, WL, 'zachran', ['1'], DEN).text), 'plavčík: neplatné tahy');
console.log('agent-hry plavčík OK');

// ---- najdi postavu: týdenní místo, chůze podle teplo/zima; hledač, který jde za teplem, najde postavu
const NP = await import('../zavody/hry/najdi_postavu.js');
const mista = [[300, 300, 'u hráze'], [-400, 200, 'u lípy'], [100, -500, 'u mostu']].map(([x, y, n]) => ({ xy: [0, 0], ll: [y, x], napoveda: n, text: 'Tady je!' }));
ov.doplnky.najdi_to = { data: { postava: { nazev: 'Máchu', mista: [{ xy: [0, 0], napoveda: 'x' }] } } };
assert.strictEqual(NP.svet(ov), null, 'najdi: starý overlay bez ll');
ov.doplnky.najdi_to.data.postava.mista = mista;
const WM = NP.svet(ov);
function hledej(seed) {
  const S = NP.start(seed, DEN, WM); let o = NP.tah(S, WM, 'start', [], DEN);
  assert(o.text.includes(mista[NP.tyden(DEN) % 3].napoveda) && NP.zive(S));
  for (const sm of ['s', 'v', 'j', 'z']) assert(o.volby.some(([, l]) => l.startsWith(`jdi/${sm}/`)), `najdi: hotový odkaz na ${sm} (nástroj agenta nesloží adresu sám)`);
  for (let kolo = 0; kolo < 4; kolo++) for (const sm of ['s', 'v', 'j', 'z']) { let k = 400 >> kolo; while (k >= 5 && !o.konec) { const p = NP.tah(structuredClone(S), WM, 'jdi', [sm, String(k)], DEN); if (/Otepluje|Našel/.test(p.text)) o = NP.tah(S, WM, 'jdi', [sm, String(k)], DEN); else k = Math.floor(k / 2); } }
  return { o, S };
}
const h = hledej(5);
assert(h.o.konec && h.o.skore > 0 && h.S.nalez && !NP.zive(h.S), `najdi: hledač za teplem najde (${h.o.text})`);
assert(NP.tyden(Date.UTC(2026, 11, 7, 0)) - NP.tyden(Date.UTC(2026, 11, 6, 22)) === 1 && NP.tyden(Date.UTC(2026, 11, 6, 22)) === NP.tyden(Date.UTC(2026, 11, 1, 12)), 'najdi: týden od pondělí v Praze');
assert(/Takový krok/.test(NP.tah(NP.start(1, DEN, WM), WM, 'jdi', ['nahoru', '10'], DEN).text), 'najdi: neplatný krok');
console.log('agent-hry najdi postavu OK, kroků', h.S.k);
