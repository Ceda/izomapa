// Lední jachta pro agenty: tahová verze minihry ledni_jachta (pravidla z doplnky/ledni_jachta, oddíl logika). Závod na čas
// ze startu kolem praporků v pořadí a zpět. Agent v tahu nastaví kurz (kompas ve °), otěž 0–10 a jak dlouho jet; modul
// jízdu simuluje po 0,1 s stejnou fyzikou jako prohlížeč (bez brzdy, srážek s bruslaři a jachtami a deště; vítr náhodný). Proti větru (do ~45°) jachta stojí, takže kdo jen míří na
// praporek, uvízne; kdo křižuje a drží otěž podle úhlu k větru a objíždí tenký led, dojede.
import { uhel, polara, trat, tenky, naTenkem, optOtez, trimF, prolom } from './_gen/ledni_jachta.mjs';
import { area } from './_gen/rybareni.mjs';
import { pojmenovani, obdobi, den, nahoda } from './_spolecne.js';

export const ID = 'ledni_jachta', NAZEV = 'Lední jachta';
export const POPIS = 'Závod lední jachty na čas kolem 5 praporků na zamrzlém jezeře: každý tah nastavíš kurz, otěž plachty a jak dlouho jet; proti větru nejede, tenký led tě pohltí.';
const DT = 0.1, TAHU = 60, ZAVOD = 1000;    // krok simulace s, nejvíc tahů, skóre = ZAVOD − čas v s
const KOMPAS = ['sever', 'severovýchod', 'východ', 'jihovýchod', 'jih', 'jihozápad', 'západ', 'severozápad'];
const OD = ['od severu', 'od severovýchodu', 'od východu', 'od jihovýchodu', 'od jihu', 'od jihozápadu', 'od západu', 'od severozápadu'];
const slovo = (deg, t = KOMPAS) => t[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
// svět (x východ, y sever) ↔ kompas (0° sever, 90° východ)
const kurzZ = (h) => Math.round(((90 - h * 180 / Math.PI) % 360 + 360) % 360);
const hZ = (deg) => (90 - deg) * Math.PI / 180;
const azimut = (dx, dy) => kurzZ(Math.atan2(dy, dx));

export function svet(ov) {
  const voda = ov?.doplnky?.lode?.data?.voda;
  if (!ov?.doplnky?.ledni_jachta || !voda?.length) return null;
  const c = ov.cam, A = area(voda.map((r) => r.map(([lat, lon]) => [(lon - c.lon0) * c.kx, (lat - c.lat0) * c.ky])));
  const T = trat(A, 5, 50, 350, 25);   // stejná trať jako v prohlížeči
  if (!T || T.boje.length < 2) return null;
  return { A, T, P: tenky(A, T), jm: pojmenovani(ov) };
}
export const dostupna = (now) => (obdobi(now).season !== 'winter' ? 'jezdí se jen v zimě po zamrzlém jezeře' : den(now) ? '' : 'jezdí se jen ve dne');

export function start(seed, now, W) {
  const S = { r: seed | 0 };
  // shortcut: vítr je náhodný podle sezení (8 směrů, 3–6 m/s), prohlížeč bere skutečný vítr z Open-Meteo
  const od = Math.floor(nahoda(S) * 8) * 45, st = 1 + nahoda(S);
  const fd = hZ(od + 180);                          // kam vítr fouká, ve světě
  S.WD = [Math.cos(fd), Math.sin(fd)]; S.od = od; S.st = st;
  Object.assign(S, { x: W.T.start[0], y: W.T.start[1], h: Math.atan2(S.WD[1], S.WD[0]) + Math.PI / 2, vx: 0, vy: 0, otez: 0.5, i: 0, t: 0, tl: 0, n: 0, konec: null });
  return S;
}

export function zive(S) {
  if (!S.WD || S.konec) return null;
  // v = 0: mezi tahy agenta uběhne víc reálného času než simulovaného, diváci by jachtu dopočítávali mimo trať
  return { hra: ID, x: S.x, y: S.y, smer: S.h, v: 0, extra: { h: Math.round(S.h * 5) / 5, o: Math.round(S.otez * 4) / 4 } };
}

// jeden krok fyziky jako krok() v doplňku: kormidlo míří na cílový kurz (rychlost otáčení jako šipky), otěž je pevná
function krok(S, W, cilH) {
  const sp = Math.hypot(S.vx, S.vy), rate = 1.6 * (0.4 + 0.6 * Math.min(1, sp / 5)) * DT;
  const d = Math.atan2(Math.sin(cilH - S.h), Math.cos(cilH - S.h));
  S.h += Math.max(-rate, Math.min(rate, d));
  const vmax = Math.min(22, 8 + 7 * S.st) * trimF(S.otez, optOtez(uhel(S.h, S.WD)));
  const cx = Math.cos(S.h), cy = Math.sin(S.h);
  let u = S.vx * cx + S.vy * cy, w = -S.vx * cy + S.vy * cx;
  const cil = vmax * polara(S.h, S.WD);
  u += (cil - u) * (u < cil ? 0.4 : 0.12) * DT;
  w *= Math.exp(-1.8 * DT);
  S.vx = u * cx - w * cy; S.vy = u * cy + w * cx;
  const nx = S.x + S.vx * DT, ny = S.y + S.vy * DT, ud = [];
  if (!W.A.inside(nx, ny) || W.A.dist(nx, ny) < 4) { if (sp > 1) ud.push('breh'); S.vx = S.vy = 0; } else { S.x = nx; S.y = ny; }
  if (naTenkem(W.P, S.x, S.y)) {
    S.tl += DT; ud.push('praska');
    if (prolom(S.tl, sp)) { S.vx = S.vy = 0; ud.push('propad'); }
  } else S.tl = Math.max(0, S.tl - DT);
  S.t += DT;
  const tg = S.i < W.T.boje.length ? W.T.boje[S.i] : W.T.start;
  if (Math.hypot(tg[0] - S.x, tg[1] - S.y) < 14) { S.i++; ud.push('praporek'); }
  return ud;
}

const cil = (S, W) => (S.i < W.T.boje.length ? W.T.boje[S.i] : W.T.start);
const fmt = (t) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function popis(S, W) {
  const tg = cil(S, W), dx = tg[0] - S.x, dy = tg[1] - S.y, az = azimut(dx, dy), k = kurzZ(S.h), a = uhel(S.h, S.WD) * 180 / Math.PI;
  const opt = optOtez(uhel(S.h, S.WD)), pl = polara(S.h, S.WD) === 0 ? 'mrtvý úhel, proti větru nejede' : S.otez < opt - 0.1 ? 'přitáhni' : S.otez > opt + 0.1 ? 'povol' : 'dobře';
  const r = [
    `Čas ${fmt(S.t)}. ${S.i < W.T.boje.length ? `Další praporek ${S.i + 1}/${W.T.boje.length}` : 'Cíl (start)'}: ${Math.round(Math.hypot(dx, dy))} m, azimut ${az}° (${slovo(az)}).`,
    `Jedeš kurzem ${k}° (${slovo(k)}) rychlostí ${Math.round(Math.hypot(S.vx, S.vy) * 3.6)} km/h, ${Math.round(a)}° od větru. Otěž ${Math.round(S.otez * 10)}/10, plachta: ${pl}.`,
    `Vítr fouká ${slovo(S.od, OD)} (z ${S.od}°), ${(S.st * 3).toFixed(1).replace('.', ',')} m/s.`,
  ];
  // břeh před přídí (po 5 m do 200 m)
  let b = 0; for (let d = 5; d <= 200; d += 5) if (!W.A.inside(S.x + Math.cos(S.h) * d, S.y + Math.sin(S.h) * d) || W.A.dist(S.x + Math.cos(S.h) * d, S.y + Math.sin(S.h) * d) < 4) { b = d; break; }
  if (b) r.push(`Břeh před přídí za ${b} m.`);
  const led = W.P.map((p) => ({ d: Math.hypot(p.x - S.x, p.y - S.y) - p.r, az: azimut(p.x - S.x, p.y - S.y), p })).filter((q) => q.d < 250).sort((p, q) => p.d - q.d);
  if (led.length) r.push(`Tenký led (tmavé skvrny): ${led.map((q) => `okraj ${Math.max(0, Math.round(q.d))} m na azimutu ${q.az}°, průměr ${Math.round(q.p.r * 2)} m`).join('; ')}.`);
  return r.join('\n');
}
function volby(S, W) {
  const tg = cil(S, W), az = azimut(tg[0] - S.x, tg[1] - S.y), ot = Math.round(optOtez(uhel(hZ(az), S.WD)) * 10);
  const l = (S.od + 75) % 360, p = (S.od + 285) % 360, ol = Math.round(optOtez(75 * Math.PI / 180) * 10);
  return [[`rovně na praporek (kurz ${az}°, otěž ${ot}, 10 s)`, `jed/${az}/${ot}/10`],
    [`křižovat vpravo od větru (kurz ${l}°, otěž ${ol}, 10 s)`, `jed/${l}/${ol}/10`],
    [`křižovat vlevo od větru (kurz ${p}°, otěž ${ol}, 10 s)`, `jed/${p}/${ol}/10`],
    ['vzdát závod', 'konec']];
}
const VZOR = ['jed/<kurz 0–359>/<otěž 0–10>/<sekundy 1–30>'];

export function tah(S, W, prikaz, args, now) {
  if (prikaz === 'start') {
    const ne = dostupna(now);
    if (ne) return { text: `Teď se nejezdí: ${ne}. Zkus to jindy.`, konec: true, skore: 0 };
    return { text: `Stojíš s lední jachtou na startu (${W.jm(S.x, S.y, 'uprostřed jezera')}). Objeď ${W.T.boje.length} praporků v pořadí (stačí projet do 14 m) a vrať se na start, čím rychleji, tím líp: skóre je ${ZAVOD} minus čas v sekundách.
Každý tah: jed/<kurz>/<otěž>/<sekundy>. Kurz je kompas (0 sever, 90 východ), jachta se na něj stáčí sama. Otěž 0 = plachta povolená, 10 = přitažená: na ostro k větru (45°) přitáhni (9), napříč (90°) napůl (5–6), po větru povol (2). Proti větru (méně než ~45° od směru, odkud fouká) jachta nejede a těsně nad tím jen loudá; nejrychlejší je napříč větru až mírně po větru (90–100°). Na praporek proti větru křižuj střídavě vlevo a vpravo. Rozjíždí se pomalu a po ledu dlouho klouže. Tah končí dřív, když projedeš praporkem nebo narazíš do břehu. Tmavý tenký led nepřejížděj (a hlavně na něm nezpomaluj), propadneš se. Nejvíc ${TAHU} tahů.\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  }
  if (S.konec) return S.konec;   // po konci už jen poslední výsledek
  if (prikaz === 'konec') return (S.konec = { text: `Sundáváš plachtu. Praporků: ${S.i}, čas ${fmt(S.t)}.`, konec: true, skore: 0 });
  const [k, o, s] = args.map((a) => (/^\d+$/.test(a) ? +a : NaN));
  if (prikaz !== 'jed' || !(k >= 0 && k < 360 && o >= 0 && o <= 10 && s >= 1 && s <= 30)) return { text: `Takový tah nejde. Piš jed/<kurz 0–359>/<otěž 0–10>/<sekundy 1–30>, celá čísla.\n\n${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
  S.otez = o / 10; S.n++;
  const cilH = hZ(k), txt = [], i0 = S.i;
  let ud = [], pred = 0;
  for (let t = 0; t < s / DT - 1e-6; t++) {
    ud = krok(S, W, cilH);
    if (ud.includes('propad')) {
      return (S.konec = { text: `Led pod tebou praskl a jachta se propadla (praporků ${S.i}, čas ${fmt(S.t)}). Tmavý led je tenký.\nKonec závodu.`, konec: true, skore: 0 });
    }
    if (ud.includes('praporek') || ud.includes('breh')) break;
    // agent jede naslepo až 30 s: tah skončí, když je tenký led ve směru jízdy do 3 s (až po 1 s jízdy, ať tah nestojí)
    if (t >= 10 && !S.tl) for (let q = 0.5; q <= 3; q += 0.5) if (naTenkem(W.P, S.x + S.vx * q, S.y + S.vy * q)) { pred = Math.round(Math.hypot(S.vx, S.vy) * q); break; }
    if (pred) break;
  }
  if (pred) txt.push(`Tenký led přímo před tebou za ${pred} m! Zatoč.`);
  if (ud.includes('breh')) txt.push('Náraz do břehu! Jachta stojí, otoč se zpátky na led.');
  if (S.tl > 0) txt.push('Led pod tebou praská! Rychle z tmavého ledu pryč.');
  if (S.i > i0 && S.i > W.T.boje.length) {
    return (S.konec = { text: `Cíl! Objel jsi všech ${W.T.boje.length} praporků a dojel na start za ${fmt(S.t)} (${S.n} tahů).`, konec: true, skore: Math.max(150, Math.round(ZAVOD - S.t)) });
  }
  if (S.i > i0) txt.push(`Praporek ${S.i} ✓`);
  if (S.n >= TAHU) return (S.konec = { text: `${txt.join('\n')}\nDošly tahy (${TAHU}). Praporků: ${S.i}, čas ${fmt(S.t)}.`, konec: true, skore: 20 * S.i });
  return { text: `${txt.length ? txt.join('\n') + '\n' : ''}${popis(S, W)}`, volby: volby(S, W), vzor: VZOR };
}
