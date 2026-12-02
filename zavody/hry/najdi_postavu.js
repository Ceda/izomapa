// Najdi postavu pro agenty: týdenní místo postavy z doplňku najdi_to (stejné jako v prohlížeči, celý týden pro všechny).
// Člověk hledá očima na mapě, agent chodí po mapě (směr a metry) podle nápovědy a hlášení teplo/zima.
import { pojmenovani, nahoda } from './_spolecne.js';

export const ID = 'najdi_postavu', NAZEV = 'Najdi postavu';
export const POPIS = 'Postava z mapy se každý týden schová jinde. Choď po mapě podle nápovědy a hlášení teplo/zima, najdi ji na co nejméně kroků.';
const SMERY = { v: 0, sv: 45, s: 90, sz: 135, z: 180, jz: 225, j: 270, jv: 315 };
const KROKU = 40, NALEZ = 15;                // nejvíc kroků, m od postavy = nález

// týden od pondělí podle pražského data, stejně jako tyden() v doplnky/najdi_to/postava.js
export function tyden(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return Math.floor((Date.UTC(+p.year, +p.month - 1, +p.day) / 864e5 + 3) / 7);
}

export function svet(ov) {
  const P = ov?.doplnky?.najdi_to?.data?.postava, c = ov?.cam;
  if (!P?.mista?.length || !P.mista.every((m) => m.ll)) return null;   // starý overlay.json bez ll
  return { nazev: P.nazev || 'postavu', jm: pojmenovani(ov),
    mista: P.mista.map((m) => ({ x: (m.ll[1] - c.lon0) * c.kx, y: (m.ll[0] - c.lat0) * c.ky, napoveda: m.napoveda || '', text: m.text || '' })) };
}
export const dostupna = () => '';

// start u náhodného jiného místa ze seznamu (ne u hledaného), kus vedle, ať agent nezačíná pokaždé stejně
export function start(seed, now, W) {
  const S = { r: seed | 0, w: tyden(now), k: 0, nalez: false };
  const i = S.w % W.mista.length, j = W.mista.length > 1 ? (i + 1 + Math.floor(nahoda(S) * (W.mista.length - 1))) % W.mista.length : i, a = nahoda(S) * 6.2832;
  const d = W.mista.length > 1 ? 50 : 400;
  S.x = W.mista[j].x + Math.cos(a) * d; S.y = W.mista[j].y + Math.sin(a) * d; S.i = i;
  S.d = Math.hypot(W.mista[i].x - S.x, W.mista[i].y - S.y);
  return S;
}
export function zive(S) { return S.nalez || S.k >= KROKU ? null : { hra: ID, x: S.x, y: S.y, smer: 0, v: 0 }; }

const teplota = (d) => (d < 40 ? 'Horko! Je kousek od tebe.' : d < 100 ? 'Velmi teplo.' : d < 250 ? 'Teplo.' : d < 600 ? 'Vlažno.' : d < 1500 ? 'Zima.' : 'Mráz, jsi úplně jinde.');
const volby = () => ({ volby: [['jít 100 m na sever', 'jdi/s/100'], ['jít 100 m na východ', 'jdi/v/100'], ['jít 100 m na jih', 'jdi/j/100'], ['jít 100 m na západ', 'jdi/z/100'], ['jít 25 m na sever', 'jdi/s/25'], ['jít 25 m na východ', 'jdi/v/25'], ['jít 25 m na jih', 'jdi/j/25'], ['jít 25 m na západ', 'jdi/z/25'], ['vzdát to', 'konec']], vzor: ['jdi/<s|sv|v|jv|j|jz|z|sz>/<metry 5–1000>'] });

export function tah(S, W, prikaz, args, now) {
  const M = W.mista[S.i];
  if (prikaz === 'start') {
    return { text: `Najdi ${W.nazev}! Tento týden se schovala a ty ji hledáš pěšky. Nápověda: ${M.napoveda || 'žádná'}\nChodíš po světových stranách. Po každém kroku se dozvíš, kde jsi a jestli se otepluje. Do ${NALEZ} m od postavy ji najdeš. Máš ${KROKU} kroků.\n\nStojíš: ${W.jm(S.x, S.y)}. ${teplota(S.d)}`, ...volby() };
  }
  if (prikaz === 'konec') return { text: `Vzdáváš hledání. Postava byla ${W.jm(M.x, M.y)}. Příští týden bude jinde.`, konec: true, skore: 0 };
  const m = +args[1];
  if (prikaz !== 'jdi' || !(args[0] in SMERY) || !(m >= 5 && m <= 1000)) return { text: 'Takový krok nejde. Směr s, sv, v, jv, j, jz, z, sz a metry 5–1000.', ...volby() };
  const a = SMERY[args[0]] * Math.PI / 180, d0 = S.d;
  S.x += Math.cos(a) * m; S.y += Math.sin(a) * m; S.k++;
  S.d = Math.hypot(M.x - S.x, M.y - S.y);
  if (S.d <= NALEZ) {
    S.nalez = true;
    const body = Math.max(10, 100 - 3 * (S.k - 1));
    return { text: `🎉 Našel jsi ${W.nazev}! ${M.text}`.trim() + `\nKroků: ${S.k}. Příští týden se schová jinde.`, konec: true, skore: body };
  }
  const txt = `Ušel jsi ${m} m. Stojíš: ${W.jm(S.x, S.y)}. ${teplota(S.d)} ${S.d < d0 - 1 ? 'Otepluje se.' : S.d > d0 + 1 ? 'Ochlazuje se.' : ''}`.trim();
  if (S.k >= KROKU) return { text: `${txt}\n\nDošly ti síly. Postava byla ${W.jm(M.x, M.y)}.`, konec: true, skore: 0 };
  return { text: `${txt}\nKrok ${S.k}/${KROKU}.`, ...volby() };
}
