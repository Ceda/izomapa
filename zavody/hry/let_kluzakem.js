// Let kluzákem pro agenty: tahová verze minihry let_kluzakem (fyzika z doplnky/let_kluzakem, oddíl logika). Kluzák startuje
// 400 m nad středem mapy a obletí cíle v pořadí. Agent v tahu zadá kurz (kompas ve °) nebo kroužení a dobu 5–60 s, modul
// let simuluje po 0,1 s stejnou fyzikou jako prohlížeč. Bez termiky kluzák jen klesá: kdo nabírá výšku kroužením
// v termikách, doletí dál a do cíle doletí výš (bonus) než ten, kdo letí rovnou.
import { termiky, krok, stoupani, klesani, naVode, VNOR } from './_gen/let_kluzakem.mjs';
import { obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'let_kluzakem', NAZEV = 'Let kluzákem';
export const POPIS = 'Kluzák startuje 400 m nad mapou a má obletět cíle: každý tah zadáš kurz nebo kroužení na 5–60 s, výšku nabereš jen kroužením v termikách.';
const DT = 0.1, TAHU = 60, CIL = 80, START = 400, KLOUZ = 25;   // krok simulace s, nejvíc tahů, poloměr cíle m, start m nad terénem, klouzavost při VNOR
const KOMPAS = ['sever', 'severovýchod', 'východ', 'jihovýchod', 'jih', 'jihozápad', 'západ', 'severozápad'];
const slovo = (deg) => KOMPAS[Math.round(deg / 45) % 8];
// svět (x východ, y sever) ↔ kompas (0° sever, 90° východ)
const kurzZ = (h) => (Math.round(90 - h * 180 / Math.PI) % 360 + 360) % 360;
const hZ = (deg) => (90 - deg) * Math.PI / 180;
const azimut = (dx, dy) => kurzZ(Math.atan2(dy, dx));
const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const cislo = (v) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1).replace('.', ',')}`;
const VZOR = ['cil/<sekundy 5–60>[/rychle|pomalu]', 'kurz/<kurz 0–359>/<sekundy 5–60>[/rychle|pomalu]', 'krouz/<vlevo|vpravo>/<sekundy 5–60>[/pomalu]'];

export function svet(ov) {
  const D = ov?.doplnky?.let_kluzakem?.data, cam = ov?.cam;
  if (!D?.cile?.length || !cam?.grounds?.length) return null;
  const CTV = cam.grounds.map((q) => [q.cx, q.cy]), HALF = cam.half;
  const uvnitr = (x, y) => CTV.some(([cx, cy]) => Math.abs(x - cx) <= HALF && Math.abs(y - cy) <= HALF);
  const gz = (x, y) => {           // výška terénu jako pojmenovani() v _spolecne.js (web/js/20-souradnice.js)
    const G = cam.grounds.find((q) => Math.abs(x - q.cx) <= HALF && Math.abs(y - q.cy) <= HALF) || cam.grounds[0];
    const g = G.g, n = g.length - 1; x -= G.cx; y -= G.cy;
    const fx = Math.min(Math.max((x + HALF) / (2 * HALF) * n, 0), n - 0.001), fy = Math.min(Math.max((HALF - y) / (2 * HALF) * n, 0), n - 0.001);
    const c = Math.floor(fx), r = Math.floor(fy), tx = fx - c, ty = fy - r;
    return g[r][c] * (1 - tx) * (1 - ty) + g[r][c + 1] * tx * (1 - ty) + g[r + 1][c] * (1 - tx) * ty + g[r + 1][c + 1] * tx * ty;
  };
  const cile = D.cile.map(([nazev, la, lo]) => ({ nazev, x: (lo - cam.lon0) * cam.kx, y: (la - cam.lat0) * cam.ky })).filter((c) => uvnitr(c.x, c.y));
  if (!cile.length) return null;
  const stred = CTV.reduce((a, c) => [a[0] + c[0] / CTV.length, a[1] + c[1] / CTV.length], [0, 0]);
  return { cile, teplo: D.teplo || [], voda: D.voda || [], CTV, HALF, uvnitr, gz, stred };
}
// shortcut: agent nemá počasí; zima se bere jako sníh (výchozí zimní počasí mapy), jinak jasno
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě se nelétá, je sníh' : den(now) ? '' : 'létá se jen ve dne');

export function start(seed, now, W) {
  const S = { r: seed | 0, hod: Math.floor(now / 3600e3), n: 0, body: 0, ci: 0, konec: null };
  const [x, y] = W.stred;
  S.s = { x, y, z: W.gz(x, y) + START, hdg: nahoda(S) * Math.PI * 2, v: VNOR, bank: 0, vz: 0, te: 0 };
  S.T = termiky(S.hod, W.teplo, W.CTV, W.HALF, W.voda);   // termiky hodiny startu, jako prohlížeč při startu letu
  const d = (c) => Math.hypot(c.x - x, c.y - y), k = W.cile.indexOf(W.cile.reduce((a, b) => (d(b) < d(a) ? b : a)));
  S.poradi = W.cile.map((_, i) => (i + k) % W.cile.length);   // začni nejbližším cílem jako v prohlížeči
  return S;
}

const agl = (S, W) => S.s.z - W.gz(S.s.x, S.s.y);
export function zive(S, W) {
  if (S.konec) return null;
  // v = 0: mezi tahy agenta uběhne víc reálného času než simulovaného, diváci by kluzák dopočítávali jinam
  return { hra: ID, x: S.s.x, y: S.s.y, smer: S.s.hdg, v: 0, extra: { z: Math.round(Math.max(0, agl(S, W)) / 5) * 5 } };
}

const cil = (S, W) => W.cile[S.poradi[S.ci]];
const nejblizsi = (S) => [...S.T].map((t) => ({ t, d: Math.hypot(t.x - S.s.x, t.y - S.s.y) })).sort((a, b) => a.d - b.d);

function popis(S, W) {
  const s = S.s, h = agl(S, W), r = [];
  const vzduch = stoupani(S.T, s.x, s.y, h);
  r.push(`Výška nad terénem ${Math.round(h)} m, kurz ${kurzZ(s.hdg)}° (${slovo(kurzZ(s.hdg))}), rychlost ${Math.round(s.v * 3.6)} km/h, variometr ${cislo(s.te)} m/s.`);
  if (vzduch > 0) r.push(vzduch > klesani(VNOR, Math.PI / 4) ? 'Jsi v termice: když budeš kroužit, stoupáš.' : 'Jsi na okraji termiky, stoupání je slabé: blíž ke středu je silnější.');
  const c = cil(S, W);
  if (c) {
    const d = Math.hypot(c.x - s.x, c.y - s.y);
    r.push(`Cíl ${S.ci + 1}/${W.cile.length}: ${c.nazev}, ${km(d)}, kurz ${azimut(c.x - s.x, c.y - s.y)}° (${slovo(azimut(c.x - s.x, c.y - s.y))}). Na přímý let potřebuješ asi ${Math.round(Math.max(0, d - CIL) / KLOUZ)} m výšky.`);
  }
  const T = nejblizsi(S).slice(0, 3).map(({ t, d }) => `${km(d)} na ${azimut(t.x - s.x, t.y - s.y)}° (${t.w < 2.7 ? 'slabá' : t.w < 3.4 ? 'střední' : 'silná'}, poloměr ${Math.round(t.r / 10) * 10} m)`);
  if (T.length) r.push(`Nejbližší termiky: ${T.join('; ')}.`);
  r.push(`Body ${S.body}, tah ${S.n}/${TAHU}.`);
  return r.join('\n');
}
function volby(S, W) {
  const s = S.s, v = [], c = cil(S, W);
  if (c) v.push([`letět k cíli ${c.nazev}, autopilot míří sám (60 s)`, 'cil/60']);
  const t = nejblizsi(S)[0];
  if (t && t.d > t.t.r / 2) v.push(['letět k nejbližší termice (tah skončí, až začneš stoupat)', `kurz/${azimut(t.t.x - s.x, t.t.y - s.y)}/60`]);
  v.push(['kroužit vlevo 30 s', 'krouz/vlevo/30'], ['letět rovně 20 s', `kurz/${kurzZ(s.hdg)}/20`], ['skončit', 'konec']);
  return v;
}

// let na `sek` s: cilH = kurz ve světě (rad), 'cil' (míří na cíl) nebo null a krouz = 'left'|'right'; rych = klávesa up/down nebo null
function prolet(S, W, cilH, krouz, rych, sek) {
  const s = S.s, ud = [], z0 = agl(S, W);
  let v = stoupani(S.T, s.x, s.y, z0) > klesani(s.v, s.bank), okraj = false, t = 0;
  for (; t < sek - 1e-9 && !S.konec; t += DT) {
    let k;
    if (!W.uvnitr(s.x + Math.cos(s.hdg) * 200, s.y + Math.sin(s.hdg) * 200)) {   // u okraje mapy otočí zpátky sám jako v prohlížeči
      const a = Math.atan2(W.stred[1] - s.y, W.stred[0] - s.x) - s.hdg, d = Math.atan2(Math.sin(a), Math.cos(a));
      k = { left: d > 0, right: d <= 0, up: false, down: true }; okraj = true;
    } else if (krouz) k = { [krouz]: true, [rych]: !!rych };
    else {           // autopilot na kurz: náklon se mění pomalu, proto zatáčku ukončí s předstihem podle náklonu
      const c = cil(S, W), h = cilH === 'cil' ? Math.atan2(c.y - s.y, c.x - s.x) : cilH;
      const d = Math.atan2(Math.sin(h - s.hdg), Math.cos(h - s.hdg)) - s.bank * 0.6;
      k = { left: d > 0.03, right: d < -0.03, [rych]: !!rych };
    }
    const h = krok(s, k, DT, S.T, W.gz), c = cil(S, W);
    if (c && Math.hypot(c.x - s.x, c.y - s.y) < CIL) {
      S.body += 100; S.ci++; ud.push(`✓ Cíl ${c.nazev} splněn! +100 b.`);
      if (S.ci >= W.cile.length) { const b = Math.round(h / 2); S.body += b; S.konec = `Všechny cíle obletěny! Bonus za zbylou výšku +${b} b.`; }
      else if (!krouz) { t += DT; break; }   // přímý let končí v cíli, ať agent zamíří k dalšímu
    }
    if (h <= 0 || (h < 3 && naVode(W.voda, s.x, s.y))) { s.z = W.gz(s.x, s.y); S.konec = naVode(W.voda, s.x, s.y) ? 'Přistání do vody.' : 'Přistání v poli.'; }
    const ted = stoupani(S.T, s.x, s.y, h) > klesani(s.v, s.bank);
    if (!krouz && ted && !v) { ud.push('Vletěl jsi do termiky, vzduch stoupá. Krouž v ní a naber výšku.'); t += DT; break; }
    v = ted;
  }
  if (okraj) ud.push('⚠ Okraj mapy: kluzák sám otočil zpátky.');
  const dz = agl(S, W) - z0;
  ud.unshift(`Letíš ${Math.max(1, Math.round(t))} s, výška ${dz >= 0 ? '+' : '−'}${Math.round(Math.abs(dz))} m.`);
  return ud;
}

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) { S.konec = ne; return { text: `Teď se nelétá: ${ne}. Zkus to jindy.`, konec: true, skore: 0 }; }
    const uvod = `Letíš kluzákem ${START} m nad mapou a máš obletět ${W.cile.length} cílů v pořadí (proletět do ${CIL} m od bodu, 100 b. za cíl; po posledním bonus půl metru výšky = 1 b.). Kluzák bez motoru klesá asi 1 m/s, přímo urazí asi ${KLOUZ} m na 1 m výšky. Výšku nabereš jen v termice: vleť do ní a krouž (stoupáš 1–3 m/s, nad 1200 m nad terénem termika slábne). Kurz je kompas: 0 sever, 90 východ. Příkazy: cil/<sekundy> letí k dalšímu cíli (autopilot míří sám), kurz/<kurz>/<sekundy> letí tím směrem (kluzák se stočí sám), krouz/<vlevo|vpravo>/<sekundy> krouží na místě; doba 5–60 s. Volitelně na konci rychle (potlačit: rychleji, ale víc klesá) nebo pomalu (přitáhnout: užší kruh). Přímý let skončí dřív, když proletíš cílem nebo vletíš do termiky. Přistání v poli nebo do vody let ukončí. Nejvíc ${TAHU} tahů.`;
    return { text: `${uvod}\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  }
  if (prikaz === 'konec') { S.konec = 'Vzdáno.'; return { text: `Končíš let. Body ${S.body} (${S.ci}/${W.cile.length} cílů).`, konec: true, skore: S.body }; }
  if (prikaz === 'cil') args = ['', ...args];   // cil/<sekundy>[/rychle|pomalu] = kurz na cíl, který se průběžně opravuje
  const sek = +args[1], rych = { rychle: 'down', pomalu: 'up' }[args[2]] ?? (args[2] === undefined ? null : undefined);
  let ud = null;
  if (prikaz === 'cil' && args.length <= 3 && sek >= 5 && sek <= 60 && rych !== undefined) ud = prolet(S, W, 'cil', null, rych, sek);
  if (prikaz === 'kurz' && /^\d+$/.test(args[0] || '') && +args[0] < 360 && sek >= 5 && sek <= 60 && rych !== undefined) ud = prolet(S, W, hZ(+args[0]), null, rych, sek);
  else if (prikaz === 'krouz' && ['vlevo', 'vpravo'].includes(args[0]) && sek >= 5 && sek <= 60 && rych !== 'down' && rych !== undefined) ud = prolet(S, W, null, args[0] === 'vlevo' ? 'left' : 'right', rych, sek);
  if (!ud) return { text: `Takový tah nejde. Piš cil/<sekundy 5–60>, kurz/<kurz 0–359>/<sekundy 5–60>[/rychle|pomalu] nebo krouz/<vlevo|vpravo>/<sekundy 5–60>[/pomalu], celá čísla.\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  S.n++;
  if (S.konec) return { text: `${ud.join('\n')}\n\n${S.konec} ${S.ci}/${W.cile.length} cílů, body ${S.body}.`, konec: true, skore: S.body };
  if (S.n >= TAHU) { S.konec = 'Došel čas.'; return { text: `${ud.join('\n')}\n\nDošel čas letu, přistáváš. ${S.ci}/${W.cile.length} cílů, body ${S.body}.`, konec: true, skore: S.body }; }
  return { text: `${ud.join('\n')}\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
}
