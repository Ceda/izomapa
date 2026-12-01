// Penalty pro agenty: tahová verze minihry penalty (pravidla z doplnky/penalty, oddíl logika). Pět kopů z pokutové značky,
// každý tah jeden kop kop/<směr>/<výška>/<síla>. Brankář má v sezení oblíbenou stranu (jinak skáče jako u lidí), kdo
// sleduje jeho skoky, dá víc gólů.
import { brany, kop, LVL, GW, GH } from './_gen/penalty.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'penalty', NAZEV = 'Penalty';
export const POPIS = 'Pět penalt z 11 m na fotbalovém hřišti na mapě. Vyber směr, výšku a sílu kopu; brankář má svou oblíbenou stranu.';
const SMER = { 'levy-roh': -3.2, vlevo: -1.8, stred: 0, vpravo: 1.8, 'pravy-roh': 3.2 };   // m od středu brány, kladně vpravo z pohledu kopáče
const VYSKA = { zem: 0, pul: 1, sibenice: 2 };
const VYSL = { gol: 'GÓL!', chycen: 'Brankář chytil.', tyc: 'Tyč!', vedle: 'Vedle.' };
const KOPU = 5;

// svět: velká hřiště z hooku doplňku penalty ([cx, cy, natočení, délka, šířka]) s názvem podle nejbližšího místa
export function svet(ov) {
  const D = ov?.doplnky?.penalty?.data;
  if (!D?.hriste?.length) return null;
  const jm = pojmenovani(ov);
  return { hriste: D.hriste.map((p) => ({ p, u: jm(p[0], p[1], 'hřiště za městem') })) };
}
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě je hřiště pod sněhem, hraje se od jara do podzimu' : den(now) ? '' : 'hraje se jen ve dne');

export function start(seed, now, W) {
  const S = { seed: seed | 0, r: seed | 0, hriste: W.hriste.length === 1 ? 0 : null, kopy: [], goly: 0 };
  S.oblibena = Math.floor(nahoda(S) * 3);   // 0 vlevo, 1 zůstane, 2 vpravo (index do skoků brankáře v kop())
  return S;
}

export function zive(S, W) {
  if (S.hriste === null || S.kopy.length >= KOPU) return null;
  const b = brany(W.hriste[S.hriste].p)[0];
  return { hra: ID, x: b.x - 11 * b.o[0], y: b.y - 11 * b.o[1], smer: Math.atan2(b.o[1], b.o[0]), v: 0 };
}

const kam = (s, z) => (Math.abs(s) < 1 ? 'doprostřed' : s < 0 ? (s < -2.6 ? 'k levé tyči' : 'vlevo') : (s > 2.6 ? 'k pravé tyči' : 'vpravo'))
  + (z > GH + 0.11 ? ', nad břevno' : z > 1.6 ? ', vysoko' : z > 0.7 ? ', do půl výšky' : ', po zemi') + (Math.abs(s) > GW + 0.2 ? ', mimo bránu' : '');
const skok = (ks) => (ks < -1 ? 'doleva' : ks > 1 ? 'doprava' : 'zůstal stát uprostřed');

function volby(S) {
  const v = [['kop do levého rohu do půl výšky, síla 7', 'kop/levy-roh/pul/7'], ['kop do pravého rohu po zemi, síla 7', 'kop/pravy-roh/zem/7'],
    ['kop doprostřed pod břevno, síla 6', 'kop/stred/sibenice/6'], ['skončit', 'konec']];
  return { volby: v, vzor: ['kop/<levy-roh|vlevo|stred|vpravo|pravy-roh>/<zem|pul|sibenice>/<síla 1–10>'] };
}

export function tah(S, W, prikaz, args, now) {
  const txt = [];
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se penalty nekopou: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    txt.push(`Penalty: pět kopů z pokutové značky 11 m. Brána je 7,32 × 2,44 m. Síla 6–8 je jistá; slabý kop brankář snáz chytí, moc silný letí přes nebo vedle a do rohu je to riskantní. Brankář skáče podle sebe a občas podle tvého míření.`);
    if (S.hriste === null) {
      txt.push('', 'Na mapě je víc hřišť, vyber si:');
      return { text: txt.join('\n'), volby: W.hriste.slice(0, 6).map((h, k) => [`hřiště ${k + 1}, ${h.u}`, `hriste/${k + 1}`]) };
    }
    txt.push('', `Stojíš u míče na hřišti (${W.hriste[0].u}).`);
    return { text: txt.join('\n'), ...volby(S) };
  }
  if (prikaz === 'konec') return { text: `Odcházíš ze hřiště. Góly: ${S.goly} z ${S.kopy.length}.`, konec: true, skore: S.goly };
  if (prikaz === 'hriste' && S.hriste === null) {
    const k = +args[0] - 1;
    if (!(k >= 0 && k < Math.min(6, W.hriste.length))) return { text: 'Takové hřiště tu není.', volby: W.hriste.slice(0, 6).map((h, i) => [`hřiště ${i + 1}, ${h.u}`, `hriste/${i + 1}`]) };
    S.hriste = k;
    return { text: `Stojíš u míče na hřišti (${W.hriste[k].u}). Brankář se rozcvičuje na čáře.`, ...volby(S) };
  }
  if (prikaz !== 'kop' || S.hriste === null || !(args[0] in SMER) || !(args[1] in VYSKA) || !(+args[2] >= 1 && +args[2] <= 10)) {
    return { text: 'Takový kop nejde. Směr: levy-roh, vlevo, stred, vpravo, pravy-roh; výška: zem, pul, sibenice; síla celé číslo 1–10.', ...(S.hriste === null ? { volby: W.hriste.slice(0, 6).map((h, i) => [`hřiště ${i + 1}, ${h.u}`, `hriste/${i + 1}`]) } : volby(S)) };
  }
  // brankář: polovinu skoků na oblíbenou stranu, jinak náhodně (kop() bere skok z r4, 20 % uhádne podle míření z r3)
  const r4 = nahoda(S) < 0.5 ? (S.oblibena + 0.5) / 3 : nahoda(S);
  const K = kop(SMER[args[0]], LVL[VYSKA[args[1]]], Math.round(+args[2]) / 10, nahoda(S), nahoda(S), nahoda(S), r4);
  S.kopy.push(K.vysledek); if (K.vysledek === 'gol') S.goly++;
  txt.push(`Kop ${S.kopy.length}/${KOPU}: míč letí ${kam(K.s, K.z)}. Brankář ${skok(K.ks)}. ${VYSL[K.vysledek]}`, `Góly ${S.goly} z ${S.kopy.length}.`);
  txt.push(`Dosavadní kopy: ${S.kopy.map((v) => ({ gol: '⚽', chycen: '🧤', tyc: '|', vedle: '✗' })[v]).join(' ')}`);
  if (S.kopy.length >= KOPU) {
    txt.push('', S.goly === 5 ? 'Čisté konto, pět z pěti!' : S.goly >= 3 ? 'Slušná série.' : 'Brankář měl dnes svůj den.');
    return { text: txt.join('\n'), konec: true, skore: S.goly };
  }
  return { text: txt.join('\n'), ...volby(S) };
}
