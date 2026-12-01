// Rybaření pro agenty: tahová verze minihry doplnky/rybareni. Pravidla (ryby, návnady, pruty, hejna, zdolávání) jsou z její
// logiky (zavody/hry/_gen/rybareni.mjs), tady je jen převod na tahy: co by člověk viděl v reálném čase, agent dostane jako
// popis a rozhodne se. Dovednost je ve čtení stop (šplouchání u hejna, cukání a ponoření splávku, úprk ryby), ne v reakci.
// Stav je čistý JSON (ukládá ho Durable Object), náhoda je seedovaná ve stavu, takže test i opakování jsou stejné.
import { RYBY, NAVNADY, PRUTY, SEZ, ryba, cekani, kluje, area, hejna, sance, dopad, zdolej } from './_gen/rybareni.mjs';

export const ID = 'rybareni', NAZEV = 'Rybaření';
export const POPIS = 'Vyber místo na břehu, návnadu a prut, nahoď, čti splávek, zasekni a zdolej rybu. Ryby berou hlavně u hejn, ráno a večer víc.';

const HOUR = [0, 0, 0, 0, 0.3, 0.8, 1, 1, 0.8, 0.55, 0.45, 0.4, 0.35, 0.35, 0.4, 0.5, 0.7, 0.9, 1, 1, 0.8, 0.4, 0.1, 0];   // jako rybareni.js
const SMERY = { vlevo: 0.9, 'sikmo-vlevo': 0.45, rovne: 0, 'sikmo-vpravo': -0.45, vpravo: -0.9 };   // rad od kolmice na břeh
const SMER_TXT = { vlevo: 'vlevo podél břehu', 'sikmo-vlevo': 'šikmo vlevo', rovne: 'rovně', 'sikmo-vpravo': 'šikmo vpravo', vpravo: 'vpravo podél břehu' };
const KROK = 5;                 // s herního času na jeden tah čekání (převod čekání na záběr na tahy)
const DT = 0.1, BOJ_KROK = 1.5; // zdolávání: krok simulace a s na tah
const NAVIJ = { navijej: 10, opatrne: 3, povol: 0 };   // z 10 kroků po 0,1 s kolik navíjí (člověk v prohlížeči drží a pouští)
const MAX_UL = 30;              // úlovků v jednom sezení, pak konec (ať sezení nežije věčně)

// seedovaná náhoda ve stavu (mulberry32 jako rng v doplňku, ale stav je číslo v S.r, ne uzávěr)
function nahoda(S) { S.r = (S.r + 0x6d2b79f5) | 0; let t = Math.imul(S.r ^ (S.r >>> 15), 1 | S.r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const kg = (v) => v.toFixed(2).replace('.', ',');
const m = (v) => `${Math.round(v)} m`;

// svět: data hooku doplňku rybareni (breh [x, y, wx, wy], voda, plaze, trasy), místa a části obce z overlay.json pro jména
export function svet(ov) {
  const D = ov?.doplnky?.rybareni?.data;
  if (!D?.breh?.length || !D.voda?.length) return null;
  const cam = ov.cam, X = cam.X, Y = cam.Y;
  const gz = (x, y) => {           // výška terénu jako web/js/20-souradnice.js (místa v overlay.json jsou v px i s výškou)
    const G = cam.grounds.find((q) => Math.abs(x - q.cx) <= cam.half && Math.abs(y - q.cy) <= cam.half) || cam.grounds[0];
    const g = G.g, n = g.length - 1; x -= G.cx; y -= G.cy;
    const fx = Math.min(Math.max((x + cam.half) / (2 * cam.half) * n, 0), n - 0.001), fy = Math.min(Math.max((cam.half - y) / (2 * cam.half) * n, 0), n - 0.001);
    const c = Math.floor(fx), r = Math.floor(fy), tx = fx - c, ty = fy - r;
    return g[r][c] * (1 - tx) * (1 - ty) + g[r][c + 1] * tx * (1 - ty) + g[r + 1][c] * (1 - tx) * ty + g[r + 1][c + 1] * tx * ty;
  };
  const px = (x, y) => { const h = gz(x, y); return [((x * X[0] + h * X[1] - y * X[2]) - cam.x0) / cam.mpp, (cam.y1 - (x * Y[0] + h * Y[1] - y * Y[2])) / cam.mpp]; };
  const jmena = [...(ov.places || []).map((p) => ({ n: p.name.replace(/\s*\(.*\)$/, ''), xy: p.xy })), ...(ov.districts || []).map((p) => ({ n: p.name, xy: p.xy, cast: 1 }))];
  const breh = D.breh.map(([x, y, wx, wy]) => {
    const p = px(x, y); let best = null, bd = 1e9;
    for (const j of jmena) { const d = Math.hypot(j.xy[0] - p[0], j.xy[1] - p[1]) * cam.mpp; if (d < bd) { bd = d; best = j; } }
    return { x, y, w: [wx, wy], u: best && bd < 1500 ? `nejblíž ${best.n}${bd < 250 ? '' : ` (${Math.round(bd / 100) * 100} m)`}` : 'odlehlý břeh' };
  });
  return { breh, voda: D.voda, plaze: D.plaze || [], trasy: D.trasy || [], V: area(D.voda) };
}

// roční období a denní doba podle pražského času (všichni vidí totéž jako v prohlížeči)
export function chvile(now) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit', month: '2-digit' }).formatToParts(new Date(now));
  const mes = +f.find((p) => p.type === 'month').value, hod = +f.find((p) => p.type === 'hour').value;
  const season = mes <= 2 || mes === 12 ? 'winter' : mes <= 5 ? 'spring' : mes <= 8 ? 'summer' : 'autumn';
  return { season, hod, tf: HOUR[hod] };
}
const DOBA = (h) => (h < 5 ? 'noc' : h < 9 ? 'ráno' : h < 12 ? 'dopoledne' : h < 17 ? 'odpoledne' : h < 21 ? 'večer' : 'noc');
const OBDOBI = { spring: 'jaro', summer: 'léto', autumn: 'podzim', winter: 'zima' };

// místa k výběru: 5 míst na břehu (v zimě díry v ledu) rozházených po jezeře, stejná pro sezení (seed)
function nabidka(S, W) {
  const out = [], r = { r: S.seed };
  for (let k = 0; k < 400 && out.length < 5; k++) {
    const i = Math.floor(nahoda(r) * W.breh.length), b = W.breh[i];
    if (!out.some((j) => Math.hypot(W.breh[j].x - b.x, W.breh[j].y - b.y) < 200)) out.push(i);
  }
  return out;
}
// na ledu: díra 15–40 m od břehu ve směru k vodě (jako ledova() v doplňku)
function naLedu(b, W) {
  for (let L = 15; L <= 40; L += 2.5) { const x = b.x + b.w[0] * L, y = b.y + b.w[1] * L; if (W.V.inside(x, y) && W.V.dist(x, y) >= 12) return { x, y }; }
  return null;
}

// stopy hejn z místa: šplouchnutí do 45 m ve výseči před hráčem (směr a vzdálenost slovy, ne čísla)
function stopy(S, W, H) {
  const b = W.breh[S.misto], a0 = Math.atan2(b.w[1], b.w[0]), out = [];
  for (const h of H) {
    const d = Math.hypot(h.x - b.x, h.y - b.y); if (d > 45) continue;
    let da = Math.atan2(h.y - b.y, h.x - b.x) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > 1.2) continue;
    const s = Object.entries(SMERY).sort((p, q) => Math.abs(p[1] - da) - Math.abs(q[1] - da))[0][0];
    out.push(`${SMER_TXT[s]}, ${d < 15 ? 'blízko' : d < 28 ? 'tak 20 metrů' : 'daleko'}, občas něco šplouchne`);
  }
  return out;
}

const navnada = (S) => NAVNADY.find((n) => n.id === S.navnada) || NAVNADY[0];
const prut = (S) => PRUTY.find((p) => p.id === S.prut) || PRUTY[1];

export function start(seed, now, W) {
  const S = { seed: seed | 0, r: seed | 0, n: 0, faze: 'vyber', misto: null, navnada: 'zizala', prut: 'feeder', ulovky: [], c: null, b: null, t0: now };
  S.nab = nabidka(S, W);
  return S;
}

// stav pro diváky na mapě ve formátu doplňku rybareni (cizí rybář: extra m breh|led, n nahozeno, d délka)
export function zive(S, W, now) {
  if (S.misto === null) return null;
  const b = W.breh[S.misto], led = chvile(now).season === 'winter', L = led && naLedu(b, W);
  const p = L || b, smer = S.c ? S.c.a : Math.atan2(b.w[1], b.w[0]);
  return { hra: ID, x: p.x, y: p.y, smer, v: 0, extra: { m: led ? 'led' : 'breh', n: S.c || S.b ? 1 : 0, ...(S.c && !led ? { d: Math.round(S.c.L / 5) * 5 } : {}) } };
}

// jeden tah: prikaz + argumenty → { text, volby: [[popis, 'prikaz/arg…']], konec? }; S se mění na místě
export function tah(S, W, prikaz, args, now) {
  const ch = chvile(now), zima = ch.season === 'winter', H = zima ? [] : hejna(Math.floor(now / 1800000), W.V, W.trasy, W.plaze);
  const txt = [], volby = [], vzor = [];
  const nabidkaVolby = () => S.nab.forEach((i, k) => {
    const sp = zima ? '' : stopy({ misto: i }, W, H).length ? ', na vodě občas šplouchne' : '';   // hejno do 45 m (jako člověk vidí kruhy)
    volby.push([`místo ${k + 1}, ${W.breh[i].u}${sp}`, `misto/${k + 1}`]);
  });
  const vybava = () => {
    if (zima) { for (const n of NAVNADY) if (n.id !== S.navnada && !n.privlac) volby.push([`návnada: ${n.nazev}`, `navnada/${n.id}`]); return; }   // na ledu se prut nevybírá
    for (const n of NAVNADY) if (n.id !== S.navnada) volby.push([`návnada: ${n.nazev}`, `navnada/${n.id}`]);
    for (const p of PRUTY) if (p.id !== S.prut) volby.push([`prut: ${p.nazev} (do ${p.L} m)`, `prut/${p.id}`]);
  };
  const nahozeni = () => {
    if (zima) { volby.push(['spustit nástrahu do díry', 'nahod/rovne/5']); return; }
    const L = Math.min(15, prut(S).L);
    for (const s of Object.keys(SMERY)) volby.push([`nahodit ${SMER_TXT[s]} na ${L} m`, `nahod/${s}/${L}`]);
    vzor.push(`nahod/<směr>/<metry>: směr ${Object.keys(SMERY).join(' | ')}, metry 5–${prut(S).L}`);
  };
  const naMiste = () => { nahozeni(); vybava(); volby.push(['přejít jinam', 'jinam'], ['skončit', 'konec']); };
  const popisMista = () => {
    const b = W.breh[S.misto], st = stopy(S, W, H);
    txt.push(zima ? `Stojíš na ledu u vysekané díry (${b.u}). Je ${DOBA(ch.hod)}, mráz.` : `Stojíš na břehu (${b.u}). Je ${OBDOBI[ch.season]}, ${DOBA(ch.hod)}.`);
    if (!zima) txt.push(st.length ? `Na hladině: ${st.join('; ')}.` : 'Hladina je klidná, nikde nic nešplouchá.');
    txt.push(zima ? `Návnada: ${navnada(S).nazev.toLowerCase()}.` : `V ruce máš ${prut(S).nazev.toLowerCase()} (nahodíš do ${prut(S).L} m), návnada: ${navnada(S).nazev.toLowerCase()}.`);
  };

  if (prikaz === 'konec' || S.ulovky.length >= MAX_UL) {
    S.faze = 'konec';
    const sum = S.ulovky.filter((u) => !u.vtip).reduce((a, u) => a + u.kg, 0), top = S.ulovky.filter((u) => !u.vtip).sort((a, b) => b.kg - a.kg)[0];
    txt.push(S.ulovky.length ? `Balíš prut. Úlovek: ${S.ulovky.map((u) => u.vtip ? u.druh.toLowerCase() : `${u.druh.toLowerCase()} ${kg(u.kg)} kg`).join(', ')}. Celkem ${kg(sum)} kg${top ? `, nejtěžší ${top.druh.toLowerCase()} ${kg(top.kg)} kg` : ''}.` : 'Balíš prut. Dnes nic, ale voda byla krásná.');
    return { text: txt.join(' '), volby: [], konec: true, skore: Math.round(sum * 100) / 100 };
  }

  if (prikaz === 'navnada' || prikaz === 'prut') {
    const L = prikaz === 'navnada' ? NAVNADY : PRUTY, v = L.find((x) => x.id === args[0]);
    if (v && !S.c && !S.b) { S[prikaz] = v.id; txt.push(`${prikaz === 'navnada' ? 'Nasazuješ' : 'Bereš'} ${v.nazev.toLowerCase()}.`); }
    else txt.push(S.c || S.b ? 'Teď ne, máš nahozeno.' : 'To nemáš.');
  }
  if (prikaz === 'jinam') { S.misto = null; S.c = S.b = null; S.faze = 'vyber'; }
  if (prikaz === 'misto') {
    const k = +args[0] - 1;
    if (S.faze === 'vyber' && S.nab[k] !== undefined) { S.misto = S.nab[k]; S.faze = 'misto'; }
    else txt.push('Takové místo nabídnuté nemáš.');
  }

  if (S.faze === 'vyber') {
    txt.push(`Máchovo jezero, ${OBDOBI[ch.season]}, ${DOBA(ch.hod)}. ${zima ? 'Jezero je zamrzlé, rybaří se z ledu.' : 'Kam si sedneš?'}`);
    nabidkaVolby();
    return { text: txt.join(' '), volby };
  }

  if (prikaz === 'nahod' && S.faze === 'misto') {
    const b = W.breh[S.misto], s = zima ? 'rovne' : args[0], L = zima ? 5 : +args[1];
    if (!(s in SMERY) || !(L >= 5 && L <= prut(S).L)) txt.push('Takhle nahodit nejde.');
    else {
      const p = zima ? naLedu(b, W) : null, a = Math.atan2(b.w[1], b.w[0]) + SMERY[s];
      const c = zima ? { x: p.x, y: p.y, L: 5, ok: true } : dopad(b.x, b.y, a, L, W.V, prut(S).L);
      if (!c.ok) txt.push(`Splávek dopadl ${W.V.inside(c.x, c.y) ? 'moc blízko břehu do rákosí' : 'na souš'}. Musíš znovu.`);
      else {
        const n = navnada(S), sa = zima ? 1 : sance(c.x, c.y, H);
        // čekání na záběr jako v doplňku: cekani / šance u hejna, krát návnada; třpytka bez přívlačového prutu 2× déle
        const T = cekani(nahoda(S), ch.season, ch.tf) * (n.cek?.(ch.season) || 1) * (n.privlac && !prut(S).privlac ? 2 : 1) / sa;
        S.c = { x: c.x, y: c.y, L: c.L, a, i: 0, ck: Math.max(1, Math.ceil(T / KROK)), kk: kluje(nahoda(S)) > 1.8 ? 2 : 1 };
        S.faze = 'ceka';
        txt.push(zima ? 'Spouštíš nástrahu do díry, splávek se ustálil.' : `Nahazuješ ${SMER_TXT[s]} na ${m(c.L)}, splávek se ustálil.`);
        if (n.privlac) txt.push('Třpytka bere jen při navíjení, tak navíjej.');
      }
    }
  }

  if (S.faze === 'ceka' && (prikaz === 'cekej' || prikaz === 'navijej' || prikaz === 'zasekni')) {
    // v reálném čase okusování 1–2,5 s a okno záběru 1,5 s; v tazích: čekání ceil(T / KROK) tahů, okusování 1–2 tahy,
    // záběr 1 tah (citlivá plavačka 2). Zaseknout se musí v tahu, kdy je splávek pod vodou.
    const c = S.c, n = navnada(S), zb = prut(S).cit >= 1.3 ? 2 : 1;
    const st = (i) => (i < c.ck ? 'klid' : i < c.ck + c.kk ? 'kluje' : i < c.ck + c.kk + zb ? 'zaber' : 'pryc');
    const pod = st(c.i);
    if (prikaz === 'zasekni') {
      if (pod === 'zaber') {
        const r = ryba(ch.season, () => nahoda(S), n);
        S.b = { d: zima ? 6 : c.L, L: zima ? 6 : c.L, nap: 0.15, sila: r.vtip ? 0.08 : Math.min(1.4, 0.15 + r.kg * 0.12), pev: prut(S).pev, t: 0, r: { druh: r.druh, kg: r.kg, vtip: r.vtip } };
        S.faze = 'boj'; S.c = null;   // síla ryby jako v doplňku (G.s v rybareni.js)
        txt.push(r.vtip ? 'Zasekáváš! Něco tam je, ale netáhne to moc.' : r.kg > 4 ? 'Zasekáváš! Prut se ohnul do oblouku, tohle je těžká ryba.' : r.kg > 1 ? 'Zasekáváš! Prut se pořádně ohnul, ryba je na háčku.' : 'Zasekáváš! Ryba je na háčku, cuká sebou.');
      } else if (pod === 'kluje') {
        txt.push('Zasekl jsi moc brzy, ryba jen okusovala a lekla se. Splávek je zase klidný.');
        c.i = 0; c.ck = Math.max(1, Math.round(c.ck * 1.5));
      } else txt.push('Zasekáváš do prázdna, nic tam není.');
    } else if (prikaz === 'navijej' && !n.privlac) { S.c = null; S.faze = 'misto'; txt.push('Navíjíš nástrahu zpátky.'); }
    else if (prikaz === 'cekej' && n.privlac) txt.push('Třpytka leží na dně. Bez navíjení nic nebere.');
    else {
      // čekání v klidu se slévá do jednoho tahu (až minuta), ať agent neklikne 30× na „nic“; okusování a záběr jsou vždy vlastní tah
      let k = 0; do { c.i++; k++; } while (st(c.i) === 'klid' && k < 12);
      const f = st(c.i);
      if (f !== 'klid' && k > 1) txt.push(`Čekáš ${k * KROK} s.`);
      if (f === 'klid') txt.push(n.privlac ? ['Navíjíš, třpytka se mihne pod hladinou.', 'Navíjíš pomalu, nic.', 'Třpytka se točí, zatím bez ťuknutí.'][Math.floor(nahoda(S) * 3)]
        : ['Splávek stojí.', 'Nic. Jen vítr čeří hladinu.', 'Splávek se lehce pohupuje na vlnkách.', 'Ticho. Někde za tebou zakřičí sojka.'][Math.floor(nahoda(S) * 4)]);
      else if (f === 'kluje') txt.push(n.privlac ? 'Něco ťuklo do třpytky!' : 'Splávek sebou cuká, něco okusuje návnadu.');
      else if (f === 'zaber') txt.push(n.privlac ? 'Prut sebou škubl, něco se do třpytky opřelo!' : pod === 'zaber' ? 'Splávek je pořád pod vodou!' : 'Splávek se prudce ponořil pod hladinu!');
      else { txt.push('Splávek vyskočil nahoru a zůstal ležet. Ryba si vzala návnadu a je pryč.'); S.c = null; S.faze = 'misto'; }
    }
  }

  if (S.faze === 'boj' && prikaz in NAVIJ) {
    const s = S.b; let v = null;
    for (let k = 0; k * DT < BOJ_KROK && !v; k++) { v = zdolej(s, k % 10 < NAVIJ[prikaz], DT, s.t); s.t += DT; }
    const uprk = Math.sin(s.t * 2.1 + s.sila * 7) > 0.55;   // jak se ryba chová teď, na konci tahu (vzorec ze zdolej)
    if (v === 'venku') {
      const r = s.r; S.ulovky.push(r); S.b = null; S.faze = 'misto';
      txt.push(r.vtip ? `Vytahuješ… ${r.druh.toLowerCase()}. No, aspoň je voda čistší.` : `Vytahuješ ${r.druh.toLowerCase()}, ${kg(r.kg)} kg! ${r.kg > 5 ? 'To je kus!' : r.kg < 0.2 ? 'Malý úlovek, ale počítá se.' : 'Pěkný úlovek.'}`);
    } else if (v === 'praskl') { S.b = null; S.faze = 'misto'; txt.push('Prásk! Vlasec to nevydržel a ryba je pryč.'); }
    else if (v === 'utekla') { S.b = null; S.faze = 'misto'; txt.push('Vlasec povolil, ryba se vyvlékla z háčku.'); }
    else {
      const nap = s.nap / s.pev;
      txt.push(uprk ? 'Ryba se vzepřela a táhne do hloubky!' : 'Ryba se na chvíli uklidnila.');
      txt.push(nap > 0.8 ? 'Vlasec je napnutý k prasknutí.' : nap > 0.5 ? 'Prut se hodně ohýbá.' : 'Vlasec je napnutý tak akorát.');
      txt.push(`Ryba je asi ${m(s.d)} od tebe.`);
    }
  }

  if (S.faze === 'boj') { volby.push(['navíjet naplno', 'navijej'], ['navíjet opatrně, s pauzami', 'opatrne'], ['povolit', 'povol'], ['pustit rybu a skončit', 'konec']); return { text: txt.join(' '), volby }; }
  if (S.faze === 'ceka') {
    volby.push(['čekat', 'cekej'], ['zaseknout', 'zasekni'], ['navíjet', 'navijej'], ['skončit', 'konec']);
    return { text: txt.join(' '), volby };
  }
  if (S.faze === 'misto') { if (prikaz !== 'nahod' || !S.c) popisMista(); naMiste(); }
  return { text: txt.join(' '), volby, vzor };
}

export { RYBY, SEZ };
