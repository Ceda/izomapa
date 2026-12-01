// Seskok z An-2 pro agenty: tahová verze minihry seskok (pravidla z doplnky/seskok, oddíl logika). An-2 letí proti větru
// přes kříž ve 700 m. Tahy: kdy vyskočit, jak dlouho padat, pak řidičky na N sekund a nakonec podrážka (obě řidičky naplno
// v posledních ~3 s). Body podle vzdálenosti dopadu od kříže, záložní padák půlí, voda nic, podrážka +10.
import { krok, nalet, body, H0, V_AN2, VPAD, AUTO, OTOC, PADAK } from './_gen/seskok.mjs';
import { area } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'seskok', NAZEV = 'Seskok z An-2';
export const POPIS = 'Vyskoč z An-2 ve 700 m, otevři padák a řidičkami doleť na kříž; těsně nad zemí podrážka. Body podle vzdálenosti od kříže.';
const DT = 0.1, TAHU = 40;
const STRANY = ['východ', 'severovýchod', 'sever', 'severozápad', 'západ', 'jihozápad', 'jih', 'jihovýchod'];
const OD = { východ: 'východu', severovýchod: 'severovýchodu', sever: 'severu', severozápad: 'severozápadu', západ: 'západu', jihozápad: 'jihozápadu', jih: 'jihu', jihovýchod: 'jihovýchodu' };
const strana = (a) => STRANY[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
const uhel = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // do (-π, π]
const cele = (v, a, b) => (/^-?\d+$/.test(v ?? '') && +v >= a && +v <= b ? +v : null);

// svět: kříž (dz z doplňku letiste, [lat, lon]) a voda jezera z doplňku lode (dopad do vody = 0 b.)
export function svet(ov) {
  const dz = ov?.doplnky?.letiste?.data?.dz;
  if (!ov?.doplnky?.seskok || !Array.isArray(dz) || dz.length < 2) return null;
  const c = ov.cam, w = ([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky];
  const voda = ov.doplnky.lode?.data?.voda;
  const DZ = w(dz);
  return { dz: DZ, V: voda?.length ? area(voda.map((r) => r.map(w))) : null, u: pojmenovani(ov)(DZ[0], DZ[1], 'louka za městem') };
}
// shortcut: agent nemá počasí, bere jasno; v zimě je ale na mapě výchozí sníh, proto zima ne (prohlížeč za sněžení nepouští)
export const dostupna = (now) => (obdobi(now).season === 'winter' ? 'v zimě na mapě sněží, skáče se od jara do podzimu' : den(now) ? '' : 'skáče se jen ve dne');

export function start(seed, now, W) {
  const S = { seed: seed | 0, r: seed | 0, n: 0, lt: 0, rt: 0, konec: false };
  // vítr sezení (kam fouká, m/s): 1–6 m/s, směr libovolný; deterministicky ze seedu (prohlížeč bere skutečný vítr)
  const a = nahoda(S) * 2 * Math.PI, v = Math.round((1 + nahoda(S) * 5) * 2) / 2;
  S.W = [Math.cos(a) * v, Math.sin(a) * v];
  S.s = nalet(W.dz, S.W);
  return S;
}

export function zive(S) {
  const s = S.s;
  if (!s || S.konec || s.faze === 'dole') return null;
  // v a vz 0: prohlížeče ostatních polohu i výšku mezi zprávami dopočítávají, agent ale stojí mezi tahy (jako ostatní hry agentů)
  const v = Math.hypot(s.vx, s.vy);
  return { hra: ID, x: s.x, y: s.y, smer: v > 0.3 ? Math.atan2(s.vy, s.vx) : s.h, v: 0, extra: { f: s.faze, z: Math.round(s.z / 10) * 10, vz: 0, ...(s.faze === 'padak' && { h: Math.round(s.h * 4) / 4 }) } };
}

const des = (v) => v.toFixed(1).replace('.', ',');
const vitrText = (W) => `Vítr ${des(Math.hypot(W[0], W[1]))} m/s od ${OD[strana(Math.atan2(-W[1], -W[0]))]}`;
const kriz = (S, W) => { const s = S.s, dx = W.dz[0] - s.x, dy = W.dz[1] - s.y; return { d: Math.hypot(dx, dy), a: Math.atan2(dy, dx) }; };

function stav(S, W) {
  const s = S.s, K = kriz(S, W), r = [];
  if (s.faze === 'letadlo') {
    const pred = (W.dz[0] - s.x) * Math.cos(s.h) + (W.dz[1] - s.y) * Math.sin(s.h);
    r.push(`Sedíš v An-2 ve ${H0} m, letí ${V_AN2} m/s na ${strana(s.h)} (proti větru). Kříž je ${pred >= 0 ? `${Math.round(pred)} m před letadlem, nad ním budeš za ${Math.round(pred / V_AN2)} s` : `${Math.round(-pred)} m za letadlem`}.`);
  } else if (s.faze === 'pad') {
    r.push(`Volný pád: výška ${Math.round(s.z)} m nad terénem, padáš ${Math.round(s.vz)} m/s. Kříž ${Math.round(K.d)} m na ${strana(K.a)}. V ${AUTO} m se sám otevře záložní padák (body napůl).`);
  } else if (s.faze === 'padak') {
    const gv = Math.hypot(s.vx, s.vy), rel = Math.round(uhel(K.a - s.h) * 180 / Math.PI);
    r.push(`Pod padákem: výška ${Math.round(s.z)} m, klesáš ${des(s.vz)} m/s (na zemi asi za ${Math.round(s.z / Math.max(s.vz, PADAK.brzda.vz))} s). Padák míří na ${strana(s.h)}, nad zemí letíš ${des(gv)} m/s na ${strana(Math.atan2(s.vy, s.vx))}.`,
      `Kříž ${Math.round(K.d)} m na ${strana(K.a)}, ${Math.abs(rel) < 8 ? 'přímo před tebou' : `${Math.abs(rel)}° ${rel > 0 ? 'vlevo' : 'vpravo'} od směru padáku`}. Řidičky: levá ${Math.round(S.lt * 10)}, pravá ${Math.round(S.rt * 10)}.${S.s.zalozni ? ' (záložní padák)' : ''}`);
  }
  r.push(`${vitrText(S.W)}.`);
  return r.join('\n');
}

function volby(S) {
  const f = S.s.faze;
  if (f === 'letadlo') return { volby: [['vyskočit hned', 'skoc/0'], ['vyskočit za 15 s', 'skoc/15'], ['vyskočit za 22 s', 'skoc/22'], ['skončit', 'konec']], vzor: ['skoc/<za kolik s 0–50>'] };
  if (f === 'pad') return { volby: [['otevřít padák', 'otevri'], ['padat ještě 3 s a pak otevřít', 'pad/3'], ['skončit', 'konec']], vzor: ['pad/<s 1–15>', 'otevri'] };
  return { volby: [['letět rovně 5 s bez brzdy', 'rid/0/0/5'], ['zatáčet vlevo 2 s', 'rid/10/0/2'], ['zatáčet vpravo 2 s', 'rid/0/10/2'], ['přibrzdit napůl 5 s', 'rid/5/5/5'], ['letět 3 s a pak podrážka', 'podraz/3']],
    vzor: ['rid/<levá 0–10>/<pravá 0–10>/<s 1–30>', 'podraz/<za kolik s 0–30>'] };
}

// simulace po DT; k = řidičky nebo skok; vrací událost (dopad, záložní, …) nebo null
function lec(S, W, t, k, doZeme = false) {
  const s = S.s; let ev = null;
  for (let i = 0; (doZeme || i < Math.round(t / DT)) && s.faze !== 'dole' && i < 6000; i++) {
    const e = krok(s, { ...k, skok: k.skok && i === Math.round(t / DT) - 1 }, DT, S.W, W.dz);
    if (e && e !== 'prelet') { ev = e; if (e === 'skok' || (e === 'zalozni' && !doZeme)) break; }
  }
  return ev;
}

function dopad(S, W, txt) {
  const s = S.s, d = Math.hypot(s.x - W.dz[0], s.y - W.dz[1]), voda = !!W.V?.inside(s.x, s.y), b = body(d, s.zalozni, voda, s.mekke);
  S.konec = true;
  txt.push(voda ? `Žbluňk! Přistál jsi v jezeře ${Math.round(d)} m od kříže. Koupel, 0 b.`
    : `Dopad ${Math.round(d)} m od středu kříže${s.mekke ? ', měkce s podrážkou (+10 b.)' : ', tvrdě bez podrážky'}${s.zalozni ? ', na záložním padáku (body napůl)' : ''}. Body: ${b}.`);
  return { text: txt.join('\n'), konec: true, skore: b };
}

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) { S.konec = true; return { text: `Teď se neskáče: ${ne}. Zkus to jindy.`, konec: true, skore: 0 }; }
    return { text: [`Seskok z An-2 na kříž místa seskoků, ${W.u}. Letadlo letí ${V_AN2} m/s proti větru přímo přes kříž ve ${H0} m.`,
      `1) skoc/<s>: za kolik sekund vyskočit. Po výskoku tě vítr unáší a vodorovnou rychlost letadla brzdí vzduch asi za 2 s.`,
      `2) Volný pád až ${VPAD} m/s: otevri = otevřít hned, pad/<s> = padat s sekund a pak otevřít. V ${AUTO} m se sám otevře záložní padák a body se půlí.`,
      `3) Padák letí vpřed ${PADAK.zaklad.v} m/s a klesá ${PADAK.zaklad.vz} m/s, k tomu tě nese vítr. rid/<levá>/<pravá>/<s>: řidičky 0–10 na s sekund. Rozdíl zatáčí (10 proti 0 = ${Math.round(OTOC * 180 / Math.PI)}°/s, levá víc = doleva), společná část brzdí (obě 10: vpřed ${PADAK.brzda.v} m/s, klesání ${PADAK.brzda.vz} m/s). Řidičky zůstanou, jak je necháš.`,
      `4) podraz/<s>: ještě s sekund letět s řidičkami jako dosud, pak obě naplno až do země. Měkké přistání (+10 b.) je, když plná brzda trvá jen posledních 0,3–3 s (z výšky asi 3–10 m). Obě řidičky 7 a víc se počítají jako plná brzda, proto před podrážkou drž nejvýš 6. Když přistaneš v jiném tahu, je to tvrdé přistání.`,
      `Body: střed kříže 100, za 150 m nic; jezero 0. Nejvýš ${TAHU} tahů. Vítr nad místem drží celé sezení.`,
      '', stav(S, W)].join('\n'), ...volby(S) };
  }
  if (S.konec) return { text: 'Seskok skončil.', konec: true, skore: 0 };
  if (prikaz === 'konec') { S.konec = true; return { text: 'Zůstáváš v letadle a přistáváš s ním. Bez bodů.', konec: true, skore: 0 }; }
  const s = S.s, txt = []; let ok = false, ev = null;
  if (s.faze === 'letadlo' && prikaz === 'skoc') {
    const t = cele(args[0], 0, 50);
    if (t !== null) { ok = true; ev = lec(S, W, t + DT, { skok: true }); txt.push(t ? `Po ${t} s letu vyskakuješ.` : 'Vyskakuješ hned.'); }
  } else if (s.faze === 'pad' && (prikaz === 'otevri' || prikaz === 'pad')) {
    const t = prikaz === 'otevri' ? 0 : cele(args[0], 1, 15);
    if (t !== null) {
      ok = true;
      if (t) ev = lec(S, W, t, {});
      if (s.faze === 'pad') { ev = lec(S, W, DT, { skok: true }); txt.push('Táhneš za výtažník, padák se otevírá.'); }
      else if (ev === 'zalozni') txt.push('Nestihl jsi to, otevřel se záložní padák. Body se půlí.');
    }
  } else if (s.faze === 'padak' && prikaz === 'rid') {
    const l = cele(args[0], 0, 10), r = cele(args[1], 0, 10), t = cele(args[2], 1, 30);
    if (l !== null && r !== null && t !== null) { ok = true; S.lt = l / 10; S.rt = r / 10; ev = lec(S, W, t, { lt: S.lt, rt: S.rt }); }
  } else if (s.faze === 'padak' && prikaz === 'podraz') {
    const t = cele(args[0], 0, 30);
    if (t !== null) {
      ok = true;
      if (t) ev = lec(S, W, t, { lt: S.lt, rt: S.rt });
      if (s.faze !== 'dole') { txt.push('Obě řidičky naplno dolů!'); S.lt = S.rt = 1; ev = lec(S, W, 0, { lt: 1, rt: 1 }, true); }
    }
  }
  if (!ok) return { text: `To teď nejde (argumenty jsou celá čísla v rozsahu ze vzoru).\n\n${stav(S, W)}`, ...volby(S) };
  S.n++;
  if (ev === 'dopad' || s.faze === 'dole') return dopad(S, W, txt);
  if (S.n >= TAHU) {   // došly tahy: padák dosedne s řidičkami, jak jsou
    txt.push('Došly tahy, necháváš padák dosednout.');
    if (s.faze === 'letadlo') { S.konec = true; return { text: `${txt.join('\n')}\nZůstal jsi v letadle. Bez bodů.`, konec: true, skore: 0 }; }
    if (s.faze === 'pad') lec(S, W, 0, {}, true); else lec(S, W, 0, { lt: S.lt, rt: S.rt }, true);
    return dopad(S, W, txt);
  }
  return { text: `${txt.join('\n')}${txt.length ? '\n' : ''}${stav(S, W)}`, ...volby(S) };
}
