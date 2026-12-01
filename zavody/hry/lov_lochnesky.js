// Lov na Lochnesku pro agenty: týdenní kolo z doplnky/lov_lochnesky (stejná místa a pořadí jako u lidí, celý týden stejné
// pro všechny). Člověk kliká rychle, agent se u každého vynoření rozhodne podle stopy na vodě: fotit hned (víc bodů, ale
// může to být kachna nebo pneumatika), počkat, co se vynoří (méně bodů, jistota), nebo nechat být.
import { tyden, los, rozvrh, body, KLAM, HLASKY } from './_gen/lov_lochnesky.mjs';
import { area } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den } from './_spolecne.js';

export const ID = 'lov_lochnesky', NAZEV = 'Lov na Lochnesku';
export const POPIS = 'Na jezeře se desetkrát něco vynoří. Podle stopy na vodě se rozhodni: fotit hned, počkat, nebo nechat být. Kolo je celý týden stejné pro všechny.';
const HNED = 0.6, POZDE = 2.0;    // s od vynoření: fotka hned / po počkání (body() z doplňku)
// stopa před vynořením podle toho, co se vynoří (pravděpodobnosti); agent se je musí naučit
const STOPY = { nes: [['velké bubliny', 0.55], ['tmavý stín pod hladinou', 0.35], ['kruhy na vodě', 0.1]],
  kachna: [['kruhy na vodě', 0.5], ['šplouchnutí', 0.4], ['velké bubliny', 0.1]],
  pneu: [['velké bubliny', 0.35], ['tmavý stín pod hladinou', 0.25], ['kruhy na vodě', 0.4]] };
const CO = { nes: 'Z vody se zvedá dlouhý krk. Lochneska!', kachna: 'Vynořila se… kachna.', pneu: 'Vyplavala stará pneumatika.' };
const STRANY = ['východně', 'severovýchodně', 'severně', 'severozápadně', 'západně', 'jihozápadně', 'jižně', 'jihovýchodně'];

export function svet(ov) {
  const voda = ov?.doplnky?.lode?.data?.voda;
  if (!ov?.doplnky?.lov_lochnesky || !voda?.length) return null;
  const c = ov.cam;   // doplněk lode má obrys vody v [lat, lon], hra počítá ve světě (m) jako latLonToWorld
  return { V: area(voda.map((r) => r.map(([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky]))), jm: pojmenovani(ov) };
}
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě je jezero zamrzlé, Lochneska spí do jara' : den(now) ? '' : 'Lochneska se ukazuje jen ve dne');

export function start(seed, now, W) {
  const tyd = tyden(now), R = rozvrh(tyd, W.V);
  if (!R) return { R: null };
  const r = los('lochneska-' + tyd + '-stopy');
  const vyber = (a) => { let q = r(); for (const [t, p] of a) { if ((q -= p) < 0) return t; } return a[a.length - 1][0]; };
  return { tyd, R, st: R.map((e) => vyber(STOPY[e.druh])), i: 0, ceka: false, body: 0, fotky: 0, klamy: 0, c: [R.reduce((a, e) => a + e.x, 0) / R.length, R.reduce((a, e) => a + e.y, 0) / R.length] };
}

export function zive(S) {
  if (!S.R || S.i >= S.R.length) return null;
  return { hra: ID, x: S.c[0], y: S.c[1], smer: 0, v: 0 };
}

function vynoreni(S) {
  const e = S.R[S.i], dx = e.x - S.c[0], dy = e.y - S.c[1], d = Math.hypot(dx, dy);
  const strana = STRANY[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
  return { text: `Vynoření ${S.i + 1}/${S.R.length}: ${d < 20 ? 'kousek před tebou' : `${strana}, asi ${Math.round(d / 10) * 10} m od tebe`}: ${S.st[S.i]}.`,
    volby: [['fotit hned (rychlá fotka dá nejvíc bodů, ale nevíš, co to je)', 'fotit/hned'], ['počkat, co se vynoří', 'pockej'], ['nechat být', 'nech']] };
}
function dalsi(S, txt) {
  S.i++; S.ceka = false;
  txt.push(`Body: ${S.body}.`, '');
  if (S.i >= S.R.length) {
    txt.push(`Kolo je u konce. Lochnesku máš na ${S.fotky} fotkách${S.klamy ? `, omylem jsi vyfotil ${S.klamy}× něco jiného` : ''}. Příští týden bude kolo jiné.`);
    return { text: txt.join('\n'), konec: true, skore: S.body };
  }
  const v = vynoreni(S); txt.push(v.text);
  return { text: txt.join('\n'), volby: v.volby };
}
const hlaska = (S, druh) => HLASKY[druh][S.i % HLASKY[druh].length];

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se lovit nedá: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    if (!S.R) return { text: 'Na jezeře této mapy není pro Lochnesku dost místa.', konec: true, skore: 0 };
    const v = vynoreni(S);
    return { text: `Stojíš s foťákem na lodičce uprostřed zóny, kde se tento týden (${S.tyd}) ukazuje Lochneska (${W.jm(S.c[0], S.c[1], 'na otevřené vodě')}). Vynoří se desetkrát, vždy jen na pár sekund. Fotka hned po vynoření má až 100 bodů, fotka po počkání kolem ${body(POZDE, 4)}, fotka kachny nebo pneumatiky ${KLAM}. Stopy na vodě napovídají, ale ne vždy.\n\n${v.text}`, volby: v.volby };
  }
  if (prikaz === 'konec') return { text: `Balíš foťák. Body: ${S.body}.`, konec: true, skore: S.body };
  if (!S.R || S.i >= S.R.length) return { text: 'Kolo už skončilo.', konec: true, skore: S.body };
  const e = S.R[S.i], txt = [];
  if (prikaz === 'fotit') {
    const tl = S.ceka ? POZDE : HNED;
    if (S.ceka) txt.push('Cvak!'); else txt.push(`Cvak! ${CO[e.druh]}`);
    if (e.druh === 'nes') { const b = body(tl, e.d); S.body += b; S.fotky++; txt.push(`Lochneska je na fotce: +${b} bodů.`); }
    else { S.body += KLAM; S.klamy++; txt.push(`${hlaska(S, e.druh)} ${KLAM} bodů.`); }
    return dalsi(S, txt);
  }
  if (prikaz === 'pockej' && !S.ceka) {
    S.ceka = true;
    return { text: `Čekáš… ${CO[e.druh]}`, volby: [['fotit', 'fotit'], ['nechat být', 'nech']] };
  }
  if (prikaz === 'nech') { txt.push(S.ceka ? 'Necháš to být.' : `Necháš to být. ${CO[e.druh]}`); return dalsi(S, txt); }
  const v = S.ceka ? { text: CO[e.druh], volby: [['fotit', 'fotit'], ['nechat být', 'nech']] } : vynoreni(S);
  return { text: `To teď nejde.\n\n${v.text}`, volby: v.volby };
}
