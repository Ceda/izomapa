// Minihra „Rallye“ doplňku rallye (ilustrační): rychlostní zkouška po skutečných silnicích mapy. Trať (osa po 5 m, povrch
// asfalt/šotolina, kontroly po ~250 m, budovy u trati) vyrobil overlay_hook.py do trate.json. Hráč řídí rallyové auto
// (arkádová fyzika: plyn, brzda, řízení, ruční brzda pro smyk v hajpinách), mimo silnici je tráva a auto zpomalí, náraz do
// budovy stojí 3 s, vynechaná kontrola 5 s. Čas = jízda + penalizace, rekord a žebříček každé trati zvlášť.
// Stahuje se až po Hrát (knihovna minihra, lina); data site/doplnky/rallye/trate.json.
(() => {
  const ID = 'rallye';
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('rallye_hra')) return;

  // ---- logika (bez kreslení, testuje tests/test-rallye.mjs)
  const POLOVINA = 4.0;                                // m od osy trati, kde končí silnice (dál je tráva)
  // ---- fyzika: pevný krok 1/240 s, arkádový model s příčným skluzem (zadní náprava drží, nebo klouže)
  const G = 9.81, KROK = 1 / 240, HMOTNOST = 1390, MOMENT_Z = 2050;   // hmotnost (kg) a moment setrvačnosti kolem svislé osy (nárazy roztáčejí auto)
  const ZPET = 4.2;                                    // nejvyšší rychlost couvání (m/s, ~15 km/h)
  const STUPNE = [15, 23, 31, 39, 47.5];               // rychlost (m/s) na omezovači v 1.–5. stupni (nejvýš 171 km/h)
  const SILA = 400 * 0.9 * 785.4, CDA = 0.85;          // síla na kolech = tah × SILA / rychlost stupně; odpor vzduchu 0,6·CDA·u²
  const REJD = 0.28, BOK = 2.4, DRZ = 18, BRZDY = 1.4, TAH = 0.9;   // křivost plného rejdu (1/m), zatáčení a srovnání skluzu, brzdy a rozjezd (násobek mu·g)
  // povrchy: přilnavost mu, valivý odpor crr, k2 = odpor rostoucí s rychlostí (drny a hrboly: po trávě nejvýš ~110 km/h); asfalt, dlažba, šotolina, tráva
  const POV = { a: { mu: 1.22, crr: 0.014, k2: 0 }, k: { mu: 1.02, crr: 0.02, k2: 0 }, s: { mu: 0.8, crr: 0.035, k2: 0.4 }, t: { mu: 0.54, crr: 0.085, k2: 5.5 } };
  const MOKRO = { a: 0.8, k: 0.68, s: 0.9, t: 0.78 }, ZIMA = { a: 0.6, k: 0.52, s: 0.58, t: 0.72 };   // násobek přilnavosti v dešti a na sněhu podle povrchu
  const MU0 = POV.a.mu;
  // povrch podle období a počasí: sníh na zemi v zimě, sněžení ×0,9 navíc, déšť = mokro
  function povrch(pov, season, weather) {
    const b = POV[pov] || POV.a, zima = season === 'winter', mu = b.mu * (zima ? ZIMA[pov] : weather === 'rain' ? MOKRO[pov] : 1) * (weather === 'snow' ? 0.9 : 1);
    return { mu, crr: b.crr + (zima ? (pov === 't' ? 0.05 : 0.012) : 0), k2: b.k2 };
  }
  const tah = (n) => (n >= 1 ? 0 : (n < 0.45 ? 0.72 + 0.28 * n / 0.45 : n < 0.8 ? 1 : 1 - (n - 0.8)) * (n < 0.25 ? 0.4 + 0.6 * n / 0.25 : 1));   // průběh momentu podle otáček (0–1); na omezovači 0, pod 25 % (vysoký stupeň při nízké rychlosti) slabý tah, ale nikdy nezhasne
  // poškození 0..1: náraz do 6 m/s (škrtnutí o zeď, ťuknutí) se nepočítá, čelní náraz 60 km/h (16,7 m/s) dá +0,2, auto zničí až pět velkých nárazů. v = normálová rychlost nárazu (m/s)
  const POSK_PRAH = 6, POSK_REF = 16.7;
  const poskozeni = (d, v) => (v <= POSK_PRAH ? d : Math.min(1, d + 0.2 * ((v - POSK_PRAH) / (POSK_REF - POSK_PRAH)) ** 1.5));
  const vykon = (d) => 1 - 0.4 * d;                    // poškozený motor: až −40 % výkonu (a strop rychlosti stupňů −20 %, viz krok)
  const zonaNarazu = (c, hit) => { const s = (hit.px - c.x) * Math.cos(c.h) + (hit.py - c.y) * Math.sin(c.h); return s > 0.9 ? 0 : s < -0.9 ? 2 : 1; };   // 0 příď, 1 bok, 2 záď
  const stlac = (x, a, b) => (x < a ? a : x > b ? b : x);
  // jeden krok: c {x, y, h, vx, vy, r (stáčení), n (rychlostní stupeň)}, k {gas, brake, hb, steer −1 vlevo … 1 vpravo}, p z povrch(), sk sklon terénu po směru jízdy (+ do kopce),
  // zg výška terénu pod autem (m; bez ní se nepočítá vzduch). Převodovka je automat: stupeň má rychlostní strop (STUPNE), nahoru za 96 % stropu, dolů pod 78 % nižšího.
  // Rychlost se rozloží na podélnou u a příčnou w. Stáčení je nejvýš REJD·v (rejd) a BOK·mu·g/v (přilnavost); boční skluz w se srovnává
  // rychlostí DRZ, ruční brzda ji sníží (zadek se uvolní a auto se smýká), po povolení se auto samo vyrovná. Brzda držená ve stoje couvá (ZPET). Přes hřbet silnice auto
  // vyletí (c.z nad terénem zg): ve vzduchu nejede, nebrzdí ani nezatáčí, dopad ho zbrzdí (c.dopad = síla).
  function krok(c, k, dt, p, sk = 0, zg) {
    if (c.nr === undefined) { c.n = c.n || 1; c.sw = 0; c.r = c.r || 0; c.nr = 0.15; c.z = null; c.vz = 0; c.let = 0; }
    const cx = Math.cos(c.h), cy = Math.sin(c.h), mg = p.mu * G, hb = !!k.hb;
    let u = c.vx * cx + c.vy * cy, w = -c.vx * cy + c.vy * cx;
    // výška: karoserie letí setrvačností, když jí terén za hřbetem uteče; do 30 cm nad zemí ji kola ještě drží (zlomy v datech silnice auto jen zhoupnou)
    c.dopad = 0;
    if (zg !== undefined) {
      if (c.z === null) { c.z = zg; c.zg = zg; }
      const zf = c.z + c.vz * dt - 0.5 * G * dt * dt; c.vz -= G * dt;
      if (zf <= zg + 0.002) {                          // na zemi: výška i svislá rychlost podle terénu (schod v datech není katapult)
        const vzg = (zg - c.zg) / dt;
        if (c.let > 0.1 && vzg - c.vz > 1.5) { c.dopad = Math.min(15, vzg - c.vz); c.vz = Math.min(vzg, 12); }
        else c.vz = Math.min(vzg, c.vz + G * dt + 25 * dt);   // nahoru nejvýš 25 m/s²: nájezd ano, schod ne
        c.z = zg; c.let = 0;
      } else c.z = zf;
      c.zg = zg;
    }
    const vzduch = c.z !== null && zg !== undefined && c.z - zg > 0.3;
    if (vzduch) c.let += dt;
    c.vzduch = vzduch ? (c.vzduch || 0) + dt : 0;
    // pedály: brzda za jízdy brzdí, držená skoro ve stoje couvá (nejvýš ZPET m/s); při couvání plyn brzdí a po zastavení jede dopředu (k.stop: jen brzdí, třeba v cíli)
    let gas = !!k.gas, brake = !!k.brake, zpet = false;
    if (!k.stop) {
      if (u < -0.5) { zpet = true; [gas, brake] = [brake, gas]; } else if (u <= 0.5 && brake && !gas) { zpet = true; gas = true; brake = false; }
    }
    c.zpet = zpet;
    if (c.man === undefined) c.man = false;
    // převodovka (couvání: zpátečka R)
    c.sw = Math.max(0, c.sw - dt);
    const dm = c.dm || 0, V = STUPNE, vf = 1 - 0.2 * dm, nr = Math.max(0, u) / (V[c.n - 1] * vf);   // dm = poškození auta: nižší strop rychlosti a výkon
    if (c.rq) {                                        // ruční převodovka: žádost o řazení (+1 nahoru, −1 dolů), řazení trvá 0,15 s bez tahu; mimo 1.–5. stupeň a při couvání nic
      if (c.man && !zpet && c.sw <= 0 && c.n + c.rq >= 1 && c.n + c.rq <= 5) { c.n += c.rq; c.sw = 0.15; }
      c.rq = 0;
    }
    if (!c.man && !zpet && c.sw <= 0) {                // automat: nahoru za 96 % stropu stupně, dolů pod 78 % nižšího
      if (c.n < 5 && nr > (gas ? 0.965 : 1.05)) { c.n++; c.sw = 0.06; } else if (c.n > 1 && Math.max(0, u) / (V[c.n - 2] * vf) < 0.78) { c.n--; c.sw = 0.09; }
    }
    c.nr += (stlac(zpet ? 0.3 : Math.max(nr, gas ? (c.n === 1 ? 0.5 : 0) + 0.15 : 0.15), 0.12, 1) - c.nr) * Math.min(1, dt * 14);
    c.rpm = 900 + 6500 * c.nr;
    c.lim = !!c.man && !zpet && gas && nr >= 0.97;     // omezovač: řez a zvuk i otáčky v budíku „drnčí“
    if (c.lim) { c.lt = (c.lt || 0) + dt; c.rpm = 7100 + (c.lt * 24 % 2 < 1 ? 300 : 0); } else c.lt = 0;
    let Fd = 0;
    if (zpet) { if (gas && u > -ZPET) Fd = -4200; }
    else if (c.sw <= 0 && gas) Fd = tah(c.n === 1 ? Math.max(nr, 0.45) : nr) * SILA / (V[c.n - 1] * vf) * vykon(dm);
    if (c.mf > 0) { c.mf -= dt; Fd = 0; }              // zakašlání poškozeného motoru: krátký výpadek tahu (spouští ho hra)
    let a = 0, odpor = 0;                              // a = hnací síla a svah (se znaménkem), odpor jen zpomaluje (nikdy neotočí směr jízdy)
    if (!vzduch) {
      const maxT = TAH * mg * HMOTNOST;                // tah nejvýš tolik, kolik kola přenesou (ruční brzda zadní náprava polovinu)
      a = stlac(Fd * (hb ? 0.5 : 1), -maxT, maxT) / HMOTNOST;
      if (!gas && u > 1) odpor += (0.03 + 0.05 * nr) * G;   // brzdění motorem
      if (c.man && nr > 1.02) odpor += Math.min(8, (nr - 1) * 20);   // přetočený motor po podřazení brzdí navíc
      const sl = stlac(sk, -0.22, 0.22);
      a -= G * sl / Math.sqrt(1 + sl * sl);            // kopec zpomaluje, svah zrychluje (silnice nemá víc než ~20 %, strmější je zlom v datech)
      odpor += p.crr * G * Math.min(1, Math.abs(u) / 0.5) + p.k2 * u * u / HMOTNOST + ((brake ? BRZDY * mg : 0) + (hb ? 0.45 * mg : 0));
    }
    odpor += 0.6 * CDA * u * u / HMOTNOST;
    u += a * dt;
    u = Math.abs(u) <= odpor * dt ? 0 : u - Math.sign(u) * odpor * dt;
    if (Math.abs(u) < 0.35 && !gas && !vzduch) { u = 0; w = 0; c.r = 0; }   // stojící auto drží na místě (i ve svahu), dokud řidič nepřidá
    // stáčení: v malé rychlosti ho omezuje rejd (křivost REJD, poloměr ~4 m), nahoře přilnavost BOK·g·√(mu·mu0)/v (arkáda: sníh zatáčení ubere jen odmocninou); ruční brzda pustí víc (smyk), couvající auto zatáčí opačně.
    // Zatáčka na hraně přilnavosti auto přibrzďuje (dře gumy).
    const ua = Math.abs(u), rk = REJD * ua, rg = BOK * G * Math.sqrt(p.mu * MU0) / Math.max(ua, 1), rMax = hb ? Math.min(rk * 1.3, 2.6) : Math.min(rk, rg);
    if (!vzduch) {
      c.r += (-k.steer * rMax * (u < 0 ? -1 : 1) + (c.ps || 0) * 0.03 * stlac((dm - 0.4) / 0.6, 0, 1) * Math.min(1, ua / 8) - c.r) * Math.min(1, 22 * dt);   // od 0,4 poškození auto lehce táhne na stranu nejhoršího nárazu   // stáčení naběhne za ~0,05 s
      if (rk > rg && !hb) u -= Math.sign(u) * Math.min(ua, 4 * k.steer * k.steer * (1 - rg / rk) * dt);
    } else c.r *= 1 - 0.3 * dt;
    const dh = c.r * dt, co = Math.cos(dh), si = Math.sin(dh);
    c.h += dh;
    const u2 = u * co + w * si; let w2 = -u * si + w * co;                                 // těleso se otočilo, rychlost ve světě ne
    if (!vzduch) {
      // boční skluz se srovná do směru přídě rychlostí DRZ (na kluzkém pomaleji), ruční brzda ji sníží; nejvýš 2,4·mu·g
      const kd = hb ? 1.4 : DRZ * Math.min(1, p.mu / MU0) ** 0.75, dw = w2 * (1 - Math.exp(-kd * dt)), lim = 2.4 * mg * dt;
      w2 -= Math.max(-lim, Math.min(lim, dw));
    }
    const nx = Math.cos(c.h), ny = Math.sin(c.h);
    c.vx = u2 * nx - w2 * ny; c.vy = u2 * ny + w2 * nx; c.u = u2; c.w = w2;
    if (c.dopad) { c.vx *= Math.max(0.8, 1 - 0.012 * c.dopad); c.vy *= Math.max(0.8, 1 - 0.012 * c.dopad); }
    c.x += c.vx * dt; c.y += c.vy * dt;
  }
  // poloha na trati hledaná v okně kolem posledního indexu i0 (smyčka může vést blízko sama sebe, hledání přes celou trať by skočilo):
  // { i nejbližší vzorek, s vzdálenost po trati, d příčná vzdálenost (+ vlevo od směru jízdy), tx, ty směr trati }
  function najdi(T, x, y, i0) {
    let best = null;
    for (let j = Math.max(0, i0 - 8); j < Math.min(T.xy.length - 1, i0 + 40); j++) {
      const [ax, ay] = T.xy[j], [bx, by] = T.xy[j + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), px = ax + dx * t, py = ay + dy * t, e = Math.hypot(x - px, y - py);
      if (!best || e < best.e) { const l = Math.sqrt(l2); best = { e, i: j + (t > 0.5 ? 1 : 0), s: T.S[j] + t * l, d: (dx * (y - py) - dy * (x - px)) / l, tx: dx / l, ty: dy / l }; }
    }
    return best || { e: 0, i: i0, s: T.S[i0], d: 0, tx: 1, ty: 0 };
  }
  // budovy: [{ bb, p }] z plochých polí [x, y, x, y, …]; bod uvnitř některé
  const budovy = (flat) => flat.map((p) => { const X = p.filter((_, i) => i % 2 === 0), Y = p.filter((_, i) => i % 2); return { bb: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], p }; });
  const kdeBudova = (B, x, y) => B.find(({ bb, p }) => {                    // budova, v jejímž půdorysu bod leží
    if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) return false;
    let in_ = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) in_ = !in_;
    return in_;
  });
  const vBudove = (B, x, y) => !!kdeBudova(B, x, y);
  // bod (x, y) uvnitř budovy b: nejbližší hrana, její vnější normála a hloubka průniku
  function vystup(b, x, y) {
    const p = b.p; let best = null;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j], ay = p[j + 1], dx = p[i] - ax, dy = p[i + 1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(x - qx, y - qy);
      if (!best || d < best.d) best = { d, qx, qy, dx, dy };
    }
    const l = Math.hypot(best.dx, best.dy) || 1; let nx = -best.dy / l, ny = best.dx / l;
    if (kdeBudova([b], best.qx + nx * 0.05, best.qy + ny * 0.05)) { nx = -nx; ny = -ny; }
    return { nx, ny, depth: best.d };
  }
  const BODY = [[1.85, 0.8], [1.85, -0.8], [-1.85, 0.8], [-1.85, -0.8], [1.85, 0], [-1.85, 0], [0, 0.8], [0, -0.8]];   // body skříně auta (podél, napříč), 3,7 × 1,6 m (jako kresba s KV 0,9, ať se vejde do úzkých ulic)
  // narazilo auto do budovy? Nejhlubší z osmi bodů dá normálu a hloubku, jinak null
  function naraz(B, c) {
    const cx = Math.cos(c.h), cy = Math.sin(c.h); let best = null;
    for (const [s, t] of BODY) {
      const x = c.x + cx * s - cy * t, y = c.y + cy * s + cx * t, b = kdeBudova(B, x, y);
      if (b) { const v = vystup(b, x, y); if (!best || v.depth > best.depth) best = { ...v, px: x, py: y }; }
    }
    return best;
  }
  // vytlačí auto z budovy po normále a dá mu impuls v místě dotyku (odraz 0,2, tření o zeď omezené 35 % normálového impulsu): čelní náraz zastaví,
  // šikmý škrtne a roztočí. Vrací rychlost nárazu (m/s).
  function odraz(c, hit) {
    c.x += hit.nx * (hit.depth + 0.05); c.y += hit.ny * (hit.depth + 0.05);
    const px = hit.px + hit.nx * (hit.depth + 0.05), py = hit.py + hit.ny * (hit.depth + 0.05);
    const rx = px - c.x, ry = py - c.y, r = c.r || 0, vx = c.vx - r * ry, vy = c.vy + r * rx, vn = vx * hit.nx + vy * hit.ny;
    if (vn >= 0) return 0;
    const rn = rx * hit.ny - ry * hit.nx, j = -1.2 * vn / (1 / HMOTNOST + rn * rn / MOMENT_Z);
    const tx = -hit.ny, ty = hit.nx, vt = vx * tx + vy * ty, rt = rx * ty - ry * tx;
    const jt = stlac(-vt / (1 / HMOTNOST + rt * rt / MOMENT_Z), -0.35 * j, 0.35 * j), jx = j * hit.nx + jt * tx, jy = j * hit.ny + jt * ty;
    c.vx += jx / HMOTNOST; c.vy += jy / HMOTNOST; c.r = stlac(r + (rx * jy - ry * jx) / MOMENT_Z, -4, 4);
    return -vn;
  }
  const fmt = (v) => { const d = Math.round(v * 10), m = Math.floor(d / 600), s = (d % 600) / 10; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };   // totéž v rallye.js
  // rozpis zatáček (spolujezdec): z osy trati po 5 m; směr kurzu po 20 m úsecích, zakřivení = změna kurzu na 20 m. Zatáčka = souvislý úsek s poloměrem
  // pod 120 m a změnou kurzu aspoň 20°. { s, s1 (m po trati), dir +1 vlevo / −1 vpravo, g stupeň 1 (nejpomalejší) … 6, vracak, r nejmenší poloměr (m) }
  function zatacky(xy) {
    const n = xy.length, hd = [];
    for (let i = 0; i < n; i++) { const a = xy[Math.max(0, i - 2)], b = xy[Math.min(n - 1, i + 2)]; let h = Math.atan2(b[1] - a[1], b[0] - a[0]); if (i) while (h - hd[i - 1] > Math.PI) h -= 2 * Math.PI; if (i) while (h - hd[i - 1] < -Math.PI) h += 2 * Math.PI; hd.push(h); }
    const kz = hd.map((_, i) => (hd[Math.min(n - 1, i + 2)] - hd[Math.max(0, i - 2)]) / (4 * 5)), out = [];
    let a = -1, last = -9, mx = 0;
    const zavri = () => {
      if (a < 0) return; const ang = hd[Math.min(n - 1, last + 2)] - hd[Math.max(0, a - 2)], r = 1 / mx;
      if (Math.abs(ang) > 0.35) out.push({ s: a * 5, s1: last * 5, dir: ang > 0 ? 1 : -1, g: r < 14 ? 1 : r < 25 ? 2 : r < 40 ? 3 : r < 65 ? 4 : r < 100 ? 5 : 6, vracak: Math.abs(ang) > 2.3 || r < 12, r: Math.round(r) });
      a = -1; mx = 0;
    };
    for (let i = 0; i < n; i++) {
      if (Math.abs(kz[i]) > 1 / 120) { if (a < 0) a = i; last = i; mx = Math.max(mx, Math.abs(kz[i])); } else if (a >= 0 && i - last > 3) zavri();
    }
    zavri(); return out;
  }
  const zatText = (z) => `${z.vracak ? 'Vracák' : z.g} ${z.dir > 0 ? 'vlevo' : 'vpravo'}`;
  // klávesy: řízení se k cíli blíží rychlostí 5/s, ať šipka netrhá
  // postup po trati roste nejvýš rychlostí jízdy (+ 5 m/s rezerva, ať cíl dojede i stojící auto): zkratka přes trávu nepřeskočí kontroly
  const pokrok = (sMax, s, sp, dt) => Math.max(sMax, Math.min(s, sMax + (1.5 * sp + 5) * dt));
  const hladce = (s, cil, dt) => s + Math.max(-(cil ? 12 : 16) * dt, Math.min((cil ? 12 : 16) * dt, cil - s));   // plný rejd za 1/12 s, zpět rychleji

  // ---- hra
  const NDIR = 32, DELKA = 3.7, SIRKA = 1.6, KOLIZE = 3, MIMO = 5, RESET = 10, RESET_R = 5, ODPOCET = 3;   // s penalizace
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const E = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };

  function start(J) {
    const { api, D } = J, toImg = api.toImg, gz = api.gz;
    let skryte = null, rek = null, panelH = 0, panelT = 0, TR = null, T = null, st = null, nacita = null, env = { season: 'summer', weather: 'clear', night: 0 }, envT = 0;
    const rekKlic = (id) => `izomapa-minihra-rallye-${id}`;
    const rekord = (id) => { try { const v = +localStorage.getItem(rekKlic(id)); return v > 0 ? v : null; } catch { return null; } };
    const rekordZapis = (id, t) => { const r = rekord(id); if (r === null || t < r) try { localStorage.setItem(rekKlic(id), String(t)); } catch {} };
    // přízrak nejlepší jízdy: {t, mezi: [čas na kontrolách], s: [x·10, y·10, h·100 po 0,1 s]}, nejvýš 6 tratí (nejstarší se maže)
    const DUCH = 'izomapa-rallye-duch';
    const duchNacti = () => { try { return JSON.parse(localStorage.getItem(DUCH)) || {}; } catch { return {}; } };
    const duchZapis = (id, o) => { try { const d = duchNacti(); delete d[id]; d[id] = o; const ids = Object.keys(d); while (ids.length > 6) delete d[ids.shift()]; localStorage.setItem(DUCH, JSON.stringify(d)); } catch {} };
    let duch = null;
    // postup přízraku po trati (kumulativně přes kola), ať jde spočítat odstup: kdy byl přízrak tam, kde jsem teď
    function duchPrip(d) {
      const n = Math.floor(d.s.length / 3), S = new Float32Array(n), konecT = T.S[T.S.length - 1]; let i0 = 0, off = 0, lap = 0;
      for (let i = 0; i < n; i++) {
        const q = najdi(T, d.s[3 * i] / 10, d.s[3 * i + 1] / 10, i0); i0 = q.i;
        S[i] = Math.max(i ? S[i - 1] : 0, q.s + off);
        if (q.s > konecT - 6 && lap < T.kola - 1) { lap++; off += konecT; i0 = 0; }
      }
      d.S = S; return d;
    }
    const duchCas = (d, s) => {                          // čas, kdy přízrak dojel na postup s (m); za koncem jízdy její čas
      const S = d.S; if (!S.length || s >= S[S.length - 1]) return d.t;
      let a = 0, b = S.length - 1; while (a < b) { const m = (a + b) >> 1; if (S[m] < s) a = m + 1; else b = m; }
      return a * 0.1;
    };
    if (new URLSearchParams(location.search).get('hra') === ID) window.izoRallye = () => ({ st, T, api, sprite });   // zkoušení: stav hry (jde i měnit)

    const hra = api.getLib('minihra').create(api, {
      id: ID, ikona: '🏁', nazev: 'Rallye', napoveda: 'Šipky řídí, ↑ plyn, ↓ brzda, mezerník ruční brzda (smyk v hajpinách). Esc konec.',
      klavesy: { left: 'řízení', right: 'řízení', up: 'plyn', down: 'brzda', action: 'ruční brzda' },
      zebricek: { nizsi: true, fmt, tabulky: D.trate.map((t) => [`rallye-${t.id}`, t.nazev]) },
      popis: () => { const r = T && rekord(T.id); return `Rychlostní zkouška po skutečných silnicích.${r ? ` Rekord ${fmt(r)}.` : ''}`; },
      souhrn: () => (st && T ? `${T.nazev}: ${st.faze === 'cil' ? fmt(st.t + st.pen) : 'nedojeto'}${rekord(T.id) ? `, rekord ${fmt(rekord(T.id))}` : ''}.` : ''),
      onStart() {
        st = null; hra.hud('Načítám trať…'); vrstvy(true);
        (TR ? Promise.resolve(TR) : nacita || (nacita = fetch(`doplnky/${ID}/trate.json?${D.otisk}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => (TR = d.trate)))).then((t) => {
          if (hra.active && !st) nastav(Math.max(0, t.findIndex((x) => x.id === T?.id)));
        }).catch(() => { nacita = null; hra.hud('Trať se nepodařilo načíst.'); hra.hint('Zkus to znovu později. Esc konec.'); });
      },
      onStop() { st = null; if (au) { au.eg.gain.value = 0; au.sg.gain.value = 0; au.x.suspend(); } vrstvy(false); },
    });

    // trať: kumulativní vzdálenosti, výška terénu, budovy; auto na startu zády k čáře
    function nastav(idx) {
      T = TR[idx]; T.idx = idx;
      if (!T.S) {
        T.S = [0]; for (let i = 1; i < T.xy.length; i++) T.S.push(T.S[i - 1] + Math.hypot(T.xy[i][0] - T.xy[i - 1][0], T.xy[i][1] - T.xy[i - 1][1]));
        const k = T.S[T.S.length - 1] / T.L; T.cp = T.cp.map((q) => q * k);   // vzorky po 5 m zkracují zatáčky: kontroly na délku lomené čáry, cíl na posledním vzorku
        T.zat = zatacky(T.xy); T.z = T.xy.map(([x, y]) => gz(x, y)); T.oc = new Int8Array(T.xy.length).fill(-1); T.B = budovy(T.budovy);
      }
      const n = najdi(T, T.xy[0][0], T.xy[0][1], 0);
      rek = rekord(T.id); const dd = duchNacti()[T.id]; duch = dd && dd.s?.length > 30 ? duchPrip(dd) : null;
      st = { faze: 'priprava', c: { x: T.xy[0][0] + n.tx * 2.5, y: T.xy[0][1] + n.ty * 2.5, h: Math.atan2(n.ty, n.tx), vx: 0, vy: 0, u: 0, w: 0, r: 0, n: 1, sw: 0, dm: 0, dz: [0, 0, 0], ps: 0, mf: 0 }, acc: 0, shake: 0, mezi: [], tr: [], trT: 0, delta: null, cap: 250, stopy: [], sl: [null, null], cam: null, i: 0, sMax: 0, k: 0, kolo: 1, t: 0, pen: 0, steer: 0, cd: 0, narazT: 0, mimoT: 0, msg: '', msgT: 0, castice: [], posl: null, pov: 'a', d: 0 };
      hra.hint(`${T.nazev}, ${(T.L / 1000).toFixed(1).replace('.', ',')} km${T.kola > 1 ? `, ${T.kola} kola` : ''}. Stiskni Start, po odpočtu jeď. Esc konec.`);
    }
    const zprava = (m, t = 2.5) => { st.msg = m; st.msgT = t; hra.hint(m); };
    const zacatek = () => { zvukInit(); st.faze = 'odpocet'; st.cd = ODPOCET; st.msgT = 0; hra.hint('Připrav se…'); };
    const znovu = () => nastav(T.idx);
    const reset = (pen = RESET) => {                     // zpět na poslední místo na trati (automaticky po 3 s daleko, ručně R nebo tlačítkem za 5 s)
      const [x, y] = T.xy[st.i], n = najdi(T, x, y, st.i);
      Object.assign(st.c, { x, y, h: Math.atan2(n.ty, n.tx), vx: 0, vy: 0, u: 0, w: 0, r: 0, n: 1, z: null, vz: 0, let: 0, zpet: false }); st.pen += pen; st.stojiT = 0; st.protiT = 0; st.mimoT = 0; zprava(`Zpět na trať, +${pen} s.`);
    };
    addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && hra.active && !e.repeat) zvukPrepni(); if ((e.key === 'r' || e.key === 'R') && hra.active && st?.faze === 'jede' && !e.repeat) reset(RESET_R); });

    // ---- zvuk (volitelný, výchozí vypnuto, pamatuje se): Web Audio bez souborů; motor = 2 pily přes dolní propust, kvílení gum = pásmově propuštěný šum, náraz = šum a sinus
    const ZV = 'izomapa-rallye-zvuk';
    let zvOn = false, au = null; try { zvOn = localStorage.getItem(ZV) === '1'; } catch {}
    function zvukInit() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!zvOn || !AC) return;
      if (au) { au.x.resume(); return; }
      const x = new AC(), out = x.createGain(); out.gain.value = 0.6; out.connect(x.destination);
      const lp = x.createBiquadFilter(), eg = x.createGain(), o1 = x.createOscillator(), o2 = x.createOscillator(); lp.type = 'lowpass'; lp.frequency.value = 600; eg.gain.value = 0;
      o1.type = o2.type = 'sawtooth'; o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(out); o1.start(); o2.start();
      const buf = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const sz = x.createBufferSource(), bp = x.createBiquadFilter(), sg = x.createGain(); sz.buffer = buf; sz.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1250; bp.Q.value = 2.5; sg.gain.value = 0;
      sz.connect(bp); bp.connect(sg); sg.connect(out); sz.start();
      au = { x, o1, o2, lp, eg, sg, buf, out };
    }
    function zvukUpd(c, jede, plyn, slip, pevny) {       // motor podle otáček, kvílení podle příčné rychlosti (na pevném povrchu)
      if (!au || au.x.state !== 'running') return; const t = au.x.currentTime, hz = (c.rpm || 900) / 30;
      au.o1.frequency.setTargetAtTime(hz, t, 0.03); au.o2.frequency.setTargetAtTime(hz * 0.502, t, 0.03); au.lp.frequency.setTargetAtTime(400 + (c.rpm || 900) * 0.12, t, 0.05);
      au.eg.gain.setTargetAtTime(jede ? (0.05 + (plyn ? 0.08 : 0.02)) * ((c.lim && (c.lt * 24) % 2 < 1) || c.mf > 0 ? 0.3 : 1) : 0.02, t, 0.05);   // omezovač: motor krátce přerušuje
      au.sg.gain.setTargetAtTime(pevny ? Math.min(0.09, Math.max(0, slip - 1.5) / 6 * 0.09) : 0, t, 0.04);
    }
    function zvukRana(v) {
      if (!au || au.x.state !== 'running') return; const x = au.x, t = x.currentTime, g = x.createGain(), src = x.createBufferSource(), lp = x.createBiquadFilter(), o = x.createOscillator();
      src.buffer = au.buf; lp.type = 'lowpass'; lp.frequency.value = 500; g.gain.setValueAtTime(Math.min(1, v / 12) * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.3); src.connect(lp); lp.connect(g); o.connect(g); g.connect(au.out); src.start(t, 0, 0.4); o.start(t); o.stop(t + 0.4);
    }
    const zvukPrepni = () => {
      zvOn = !zvOn; try { localStorage.setItem(ZV, zvOn ? '1' : '0'); } catch {}
      if (zvOn) zvukInit(); else if (au) { au.eg.gain.value = 0; au.sg.gain.value = 0; au.x.suspend(); }
      snd.textContent = zvOn ? '🔊 Zvuk' : '🔇 Zvuk'; snd.setAttribute('aria-pressed', zvOn);
    };
    document.addEventListener('visibilitychange', () => { if (au) { if (document.hidden) au.x.suspend(); else if (zvOn && hra.active) au.x.resume(); } });

    // při hře se vypnou vrstvy Doprava a Lidé (auta a chodci by zaplnili trať), po konci se vrátí, jak je měl návštěvník
    function vrstvy(skryt) {
      if (skryt && !skryte) { skryte = ['l-traffic', 'l-people'].map((id) => document.getElementById(id)).filter(Boolean).map((el) => [el, el.checked]); for (const [el] of skryte) { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); } }
      else if (!skryt && skryte) { for (const [el, v] of skryte) { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })); } skryte = null; }
    }

    // ---- pult: volant (táhnout), přístroje, brzda a plyn (drž), velké tlačítko vpravo = ruční brzda / Start / Znovu
    const BOX = 'background:var(--panel,#232d42);border:2px solid var(--edge,#3a4762);box-sizing:border-box';
    const pult = E('div', 'display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;touch-action:none'); pult.className = 'rl-pult';
    const volant = E('div', `position:relative;width:150px;height:64px;${BOX};touch-action:none;cursor:pointer;display:flex;justify-content:center;align-items:center`); volant.className = 'rl-volant';
    volant.title = 'Volant: táhni doleva nebo doprava (←→)'; volant.setAttribute('role', 'group'); volant.setAttribute('aria-label', 'Volant');
    volant.innerHTML = '<svg viewBox="-26 -26 52 52" width="52" height="52" aria-hidden="true" shape-rendering="crispEdges"><g><circle r="20" fill="none" stroke="#1b1c22" stroke-width="7"/><circle r="20" fill="none" stroke="#c8ccd0" stroke-width="4"/>'
      + '<path d="M-19 0h38M0 0v19" stroke="#1b1c22" stroke-width="6"/><path d="M-19 0h38M0 0v19" stroke="#c8ccd0" stroke-width="3"/><rect x="-3" y="-23" width="6" height="7" fill="#d8352a"/><circle r="4" fill="#d4a64a" stroke="#1b1c22"/></g></svg>'
      + '<span style="position:absolute;left:8px;top:22px;color:var(--muted,#a9b3c4);font-size:.8rem">◀</span><span style="position:absolute;right:8px;top:22px;color:var(--muted,#a9b3c4);font-size:.8rem">▶</span>';
    const volG = volant.querySelector('g');
    let wId = null, wVal = null;                         // vlastní prst na volantu (pointerId), −1 … 1 podle polohy prstu
    const volantX = (e) => { const r = volant.getBoundingClientRect(); wVal = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width / 2 - 14))); };
    volant.addEventListener('pointerdown', (e) => { e.preventDefault(); if (wId !== null) return; wId = e.pointerId; try { volant.setPointerCapture(wId); } catch {} volantX(e); });
    volant.addEventListener('pointermove', (e) => { if (e.pointerId === wId) volantX(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) volant.addEventListener(ev, (e) => { if (e.pointerId === wId) { wId = null; wVal = null; } });
    // přístroje: budík 0–200 km/h (ručička, po obvodu otáčky, uprostřed rychlost a stupeň) a vedle něj čas, kontrola, odstup proti přízraku a postup po trati
    const DILKY = Array.from({ length: 11 }, (_, i) => {
      const ang = (-135 + 27 * i) * Math.PI / 180, bod = (r) => [(100 + r * Math.sin(ang)).toFixed(1), (100 - r * Math.cos(ang)).toFixed(1)], [x1, y1] = bod(84), [x2, y2] = bod(i % 2 ? 74 : 68);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${i % 2 ? '#7d8aa3' : '#e8ecf4'}" stroke-width="${i % 2 ? 4 : 6}"/>`;
    }).join('');
    const info = E('div', `position:relative;display:flex;align-items:center;gap:6px;padding:2px 14px 2px 6px;${BOX};width:210px;font-size:.7rem;line-height:1.15`); info.className = 'rl-info';
    info.innerHTML = `<svg class="rl-bud" viewBox="0 0 200 200" width="60" height="60" aria-hidden="true" style="flex:none"><circle cx="100" cy="100" r="96" fill="#141a28" stroke="#3a4762" stroke-width="6"/>`
      + `<circle data-o cx="100" cy="100" r="90" fill="none" stroke="#6fae5a" stroke-width="9" pathLength="360" stroke-dasharray="0 360" transform="rotate(135 100 100)"/>${DILKY}`
      + `<text data-v x="100" y="150" text-anchor="middle" font-size="58" font-weight="700" fill="#e8ecf4">0</text><text x="100" y="176" text-anchor="middle" font-size="24" fill="#a9b3c4">km/h</text>`
      + `<line data-r x1="100" y1="112" x2="100" y2="22" stroke="#ff6a4a" stroke-width="7" stroke-linecap="round" transform="rotate(-135 100 100)"/><circle cx="100" cy="100" r="9" fill="#e8ecf4"/></svg>`
      + `<div style="display:grid;gap:1px;min-width:0;flex:1"><div class="rl-cas" style="font-size:.85rem;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap">0:00.0</div>`
      + `<div style="display:flex;align-items:baseline;gap:4px;white-space:nowrap"><b class="rl-st" style="font-size:1.4rem;line-height:1;color:#d4a64a;min-width:.7em;text-align:center">1</b><span class="rl-ot" style="font-size:.85rem;font-weight:700;font-variant-numeric:tabular-nums">0.9k</span><span class="rl-ol" style="font-size:.55rem;color:var(--muted,#a9b3c4)">ot/min</span></div>`
      + `<div class="rl-led" style="display:flex;gap:2px;height:6px">${'<i style="flex:1;background:#2a3348"></i>'.repeat(5)}</div>`
      + `<div style="display:flex;gap:6px;white-space:nowrap;color:var(--muted,#a9b3c4)"><span class="rl-kp"></span><b class="rl-od" style="min-height:1.15em"></b></div>`
      + `<div style="height:3px;background:#141a28;position:relative"><i class="rl-pr" style="position:absolute;left:0;top:0;bottom:0;background:#d4a64a;width:0"></i></div></div>`
      + `<div class="rl-dmb" title="Poškození auta" role="img" aria-label="Poškození auta" style="position:absolute;right:3px;top:4px;bottom:4px;width:6px;background:#141a28;border:1px solid #3a4762;display:flex;align-items:flex-end"><i style="width:100%;height:0;background:#6fae5a"></i></div>`;
    const [rV, rR, rO, rCas, rSt, rOt, rKp, rOd, rB] = ['[data-v]', '[data-r]', '[data-o]', '.rl-cas', '.rl-st', '.rl-ot', '.rl-kp', '.rl-od', '.rl-pr'].map((q) => info.querySelector(q)), rLed = [...info.querySelectorAll('.rl-led i')], rDm = info.querySelector('.rl-dmb i');
    const tlac = (txt, k, title, cls) => {
      const b = E('button', 'min-height:0;height:56px;padding:0 10px;font-size:.85rem;touch-action:none;white-space:nowrap', txt); b.type = 'button'; b.className = `px-btn ${cls}`; b.title = title;
      let id = null;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; hra.drz(k, true); try { b.setPointerCapture(id); } catch {} });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { if (e.pointerId === id) { id = null; hra.drz(k, false); } });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const brzda = tlac('▼ Brzda', 'down', 'Brzda (↓), ve stoje couvání', 'rl-brzda'), plyn = tlac('▲ Plyn', 'up', 'Plyn (↑)', 'rl-plyn'), hb = tlac('Ruční brzda', 'action', 'Ruční brzda: smyk v zatáčce, jinde Start a Znovu (mezerník)', 'rl-hb');
    hb.style.minWidth = '132px'; hb.style.fontWeight = '700';
    const vyber = E('div', 'display:flex;align-items:center;gap:4px;font-size:.7rem'); vyber.className = 'rl-vyber';
    if (D.trate.length > 1) {
      for (const [txt, d] of [['◀', -1], ['▶', 1]]) { const b = E('button', 'min-height:44px;min-width:44px', txt); b.type = 'button'; b.className = 'px-btn'; b.setAttribute('aria-label', d < 0 ? 'Předchozí trať' : 'Další trať'); b.addEventListener('click', () => { if (st?.faze === 'priprava' || st?.faze === 'cil') nastav((T.idx + d + TR.length) % TR.length); }); vyber.append(b); }
      vyber.insertBefore(E('span', 'max-width:110px', ''), vyber.lastChild);
    }
    // převodovka: automat (výchozí), nebo manuál (Shift/E nahoru, Ctrl/Q dolů, na telefonu tlačítka ▼ ▲); volba se pamatuje
    const PV = 'izomapa-rallye-prevodovka'; let manual = false; try { manual = localStorage.getItem(PV) === 'man'; } catch {}
    const rad = (d) => { if (st?.faze === 'jede') st.c.rq = d; };
    const gbtn = (txt, d, title, cls) => { const b = E('button', 'min-height:0;min-width:44px;height:56px;padding:0 4px;font-size:1rem;touch-action:none;font-weight:700', txt); b.type = 'button'; b.className = `px-btn ${cls}`; b.title = title; b.hidden = !manual; b.setAttribute('aria-label', title); b.addEventListener('pointerdown', (e) => { e.preventDefault(); rad(d); }); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; };
    const gDol = gbtn('▼', -1, 'Podřadit (Ctrl, Q)', 'rl-gd'), gHor = gbtn('▲', 1, 'Zařadit výš (Shift, E)', 'rl-gu');
    const prev = E('button', 'min-height:44px;min-width:44px;font-size:.75rem'); prev.type = 'button'; prev.className = 'px-btn'; prev.title = 'Převodovka: automat, nebo manuál (Shift/E výš, Ctrl/Q níž)';
    const prevUkaz = () => { prev.textContent = manual ? '⚙ Manuál' : '⚙ Automat'; prev.setAttribute('aria-pressed', manual); pult.classList.toggle('rl-man', manual); gDol.hidden = gHor.hidden = !manual; if (st) st.c.man = manual; };
    prev.addEventListener('click', () => { manual = !manual; try { localStorage.setItem(PV, manual ? 'man' : 'aut'); } catch {} prevUkaz(); });
    addEventListener('keydown', (e) => {
      if (!hra.active || !manual || e.repeat) return;
      if (e.key === 'Shift' || e.key === 'e' || e.key === 'E') rad(1); else if (e.key === 'Control' || e.key === 'q' || e.key === 'Q') rad(-1);
    });
    const snd = E('button', 'min-height:44px;min-width:44px;font-size:.75rem', zvOn ? '🔊 Zvuk' : '🔇 Zvuk'); snd.type = 'button'; snd.className = 'px-btn'; snd.title = 'Zvuk (M): motor, kvílení gum, náraz'; snd.setAttribute('aria-pressed', zvOn); snd.addEventListener('click', zvukPrepni); vyber.append(prev, snd);
    const css = E('style'); css.textContent = `.rl-pult .px-btn.on{filter:brightness(1.3)}.rl-pult .minihra-kl{flex-basis:100%;display:flex;justify-content:center;gap:14px;padding:0}
@media (max-width:640px){
.rl-pult{display:grid!important;grid-template-columns:repeat(12,minmax(0,1fr));gap:6px!important}
.rl-volant{grid-column:1/8;width:auto!important;height:70px!important}.rl-info{grid-column:8/13;width:auto!important;height:70px;overflow:hidden}.rl-ol{display:none}
.rl-brzda{grid-column:1/4}.rl-plyn{grid-column:4/9}.rl-hb{grid-column:9/13;min-width:0!important}.rl-vyber{grid-column:1/-1;justify-content:center}
.rl-man .rl-brzda{grid-column:1/4}.rl-man .rl-plyn{grid-column:4/7}.rl-man .rl-gd{grid-column:7/9}.rl-man .rl-gu{grid-column:9/11}.rl-man .rl-hb{grid-column:11/13;white-space:normal!important;font-size:.7rem!important;line-height:1.1}
.rl-pult .px-btn{height:56px!important;min-width:44px;padding:0 4px!important}.rl-pult .minihra-kl{display:none}}`;
    const rst = E('button', 'min-height:44px;grid-column:1/-1;background:#8a2a22;color:#fff', '↩ Na trať (R), +5 s'); rst.type = 'button'; rst.className = 'px-btn rl-reset'; rst.hidden = true;
    rst.addEventListener('click', () => { if (st?.faze === 'jede') reset(RESET_R); });
    pult.append(css, volant, info, brzda, plyn, gDol, gHor, hb, vyber, rst); hra.ovladani(pult); prevUkaz();
    let pultSt = '';
    const ukazPult = () => {                             // DOM jen při změně (volá se každý snímek)
      const k = hra.keys, f = st?.faze, sp = Math.round(Math.hypot(st?.c.vx || 0, st?.c.vy || 0) * 3.6), t = st ? st.t + st.pen : 0;
      rst.hidden = !(f === 'jede' && (Math.abs(st.d) > 10 || st.stojiT > 2));
      const rpmB = Math.round((st?.c.rpm || 900) / 100), pr = st && T ? ((st.kolo - 1) * T.L + Math.min(T.L, st.sMax)) / (T.kola * T.L) : 0, od = duch && f === 'jede' ? odstupD() : null, blik = Math.floor(Date.now() / 110) % 2;
      const s = `${f}|${sp}|${st?.c.zpet ? 'R' : st?.c.n}|${rpmB}|${rpmB >= 71 ? blik : ''}|${t.toFixed(1)}|${st?.steer.toFixed(1)}|${k.up}${k.down}${k.action}|${st?.k}|${Math.round(pr * 200)}|${od === null ? '' : od.toFixed(1)}|${manual}|${Math.round((st?.c.dm || 0) * 40)}`;
      if (s === pultSt) return; pultSt = s;
      const rpm = st?.c.rpm || 900;
      rV.textContent = sp; rSt.textContent = st?.c.zpet ? 'R' : st?.c.n || 1; rR.setAttribute('transform', `rotate(${-135 + 1.35 * Math.min(200, sp)} 100 100)`);
      rO.setAttribute('stroke-dasharray', `${Math.max(0, Math.min(270, (rpm - 900) / 6500 * 270))} 360`); rO.setAttribute('stroke', rpm > 7000 ? '#d8352a' : '#6fae5a');
      rOt.textContent = `${(rpm / 1000).toFixed(1)}k`;
      const MEZE = [5000, 5700, 6300, 6800], lim = rpm >= 7100;                 // řadicí světla: 2 zelená, 2 oranžová, červená; u omezovače vše červeně bliká
      rLed.forEach((l, i) => { const on = lim ? blik : i < 4 ? rpm > MEZE[i] : false; l.style.background = !on ? '#2a3348' : lim || i === 4 ? '#e03a2a' : i < 2 ? '#6fae5a' : '#e8a23a'; });
      if (!lim && rpm > 7000) rLed[4].style.background = '#e03a2a';
      const dmg = st?.c.dm || 0; rDm.style.height = `${Math.round(dmg * 100)}%`; rDm.style.background = dmg >= 0.65 ? '#e03a2a' : dmg >= 0.3 ? '#e8c23a' : '#6fae5a'; info.title = `Poškození auta ${Math.round(dmg * 100)} %`;
      rCas.textContent = fmt(t); rKp.textContent = `⚑ ${st?.k ?? 0}/${T?.cp.length ?? 0}${T && T.kola > 1 ? ` · ${st?.kolo}/${T.kola}` : ''}`; rB.style.width = `${Math.min(100, pr * 100)}%`;
      rOd.textContent = od === null ? '' : `${od > 0 ? '+' : '−'}${Math.abs(od).toFixed(1)}`; rOd.style.color = od === null ? '' : od > 0 ? '#e0705f' : '#6fae5a';
      volG.setAttribute('transform', `rotate(${Math.round((st?.steer || 0) * 100)})`);
      brzda.classList.toggle('on', k.down); plyn.classList.toggle('on', k.up); hb.classList.toggle('on', k.action);
      hb.textContent = f === 'priprava' ? '▶ Start' : f === 'cil' || f === 'odpis' ? '↺ Znovu' : f === 'odpocet' ? '…' : 'Ruční brzda'; vyber.hidden = f !== 'priprava' && f !== 'cil' && f !== 'odpis';
      if (T && (f === 'priprava' || f === 'cil') && D.trate.length > 1) vyber.querySelector('span').textContent = T.nazev;
    };

    // ---- auto: hatchback soutěžní třídy Rally2 složený z ploch (karoserie z řezů, kabina, kola, křídlo, polepy), 32 směrů. Každá plocha se
    // zastíní sluncem map (po 4 stupních, jako pixel art) a vykreslí do plátna s hloubkovým bufferem, takže se díly kryjí správně z každého úhlu.
    // Plátno je SC× jemnější než pixel mapy (1 bod = 8 cm) a kreslí se zmenšené, takže na obrazovce je 1 bod ≈ 1 pixel a drží ostré hrany.
    const SPR = new Map(), SC = 2.5, KV = 0.9;           // KV: velikost kresby proti skutečnosti (menší, ať se vejde do úzkých ulic; kolize BODY stejně)
    const SEKCE = [[-2.0, 0.78, 0.3, 0.9], [-1.85, 0.88, 0.26, 1.0], [-1.1, 0.9, 0.24, 1.02], [0.7, 0.9, 0.24, 0.98], [1.45, 0.88, 0.26, 0.86], [1.95, 0.78, 0.34, 0.72]];   // [s, půlšířka, spodek, vršek]
    const mezi = (s, i) => { for (let k = 1; k < SEKCE.length; k++) if (s <= SEKCE[k][0] || k === SEKCE.length - 1) { const a = SEKCE[k - 1], b = SEKCE[k], f = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))); return a[i] + (b[i] - a[i]) * f; } };
    const pul = (s) => mezi(s, 1), horni = (s) => mezi(s, 3);
    const BIL = [238, 238, 232], MOD = [34, 74, 170], CER = [208, 44, 40], DK = [30, 30, 34], SK = [54, 66, 88], SKL = [128, 156, 192], GUMA = [22, 22, 26], RAF = [206, 210, 214], ZLU = [244, 200, 60], KAR = [58, 60, 68], SVE = [250, 236, 160], ZAD = [150, 24, 24];
    function modelAuta(qf = 0, qs = 0, qr = 0) {         // qf, qs, qr = stav poškození přídě, boku a zádě (0 nic, 1 škrábance, 2 těžké)                                // plochy v souřadnicích vozu [s vpřed, t vlevo, h nahoru] (m): { p: body, rgb, b: příklon hloubky u polepů, c: střed dílu (ven) }
      const F = [], ST = [0, 0, 0.6];
      const add = (p, rgb, b = 0, c = ST) => F.push({ p, rgb, b, c });
      const box = (s0, s1, t0, t1, h0, h1, rgb, top) => {
        const c = [(s0 + s1) / 2, (t0 + t1) / 2, (h0 + h1) / 2];
        add([[s1, t0, h0], [s1, t1, h0], [s1, t1, h1], [s1, t0, h1]], rgb, 0, c); add([[s0, t0, h0], [s0, t1, h0], [s0, t1, h1], [s0, t0, h1]], rgb, 0, c);
        add([[s0, t1, h0], [s1, t1, h0], [s1, t1, h1], [s0, t1, h1]], rgb, 0, c); add([[s0, t0, h0], [s1, t0, h0], [s1, t0, h1], [s0, t0, h1]], rgb, 0, c);
        add([[s0, t0, h1], [s1, t0, h1], [s1, t1, h1], [s0, t1, h1]], top || rgb, 0, c);
      };
      const bok = (z, pts, rgb, b = 0.04) => add(pts.map(([s, h]) => [s, z * (pul(s) + 0.012), h]), rgb, b);      // polep na boku karoserie: body [s, h]
      // karoserie z řezů
      for (let i = 0; i < SEKCE.length - 1; i++) {
        const [s0, w0, a0, b0] = SEKCE[i], [s1, w1, a1, b1] = SEKCE[i + 1];
        for (const z of [1, -1]) add([[s0, z * w0, a0], [s1, z * w1, a1], [s1, z * w1, b1], [s0, z * w0, b0]], BIL);
        add([[s0, -w0, b0], [s1, -w1, b1], [s1, w1, b1], [s0, w0, b0]], BIL);
      }
      for (const [k, sd] of [[0, SEKCE[0]], [SEKCE.length - 1, SEKCE[SEKCE.length - 1]]]) { const [s, w, a, b] = sd; add([[s, -w, a], [s, w, a], [s, w, b], [s, -w, b]], k ? BIL : CER); }
      const hl = (s, t, d = 0.014) => [s, t, horni(s) + d];                       // bod na vršku karoserie
      for (const z of [1, -1]) {
        bok(z, [[-1.95, 0.27], [1.4, 0.27], [1.4, 0.43], [-1.95, 0.43]], MOD);   // modrý práh
        bok(z, [[-1.95, 0.43], [1.4, 0.43], [1.4, 0.47], [-1.95, 0.47]], CER);
        bok(z, [[-1.98, 0.55], [-1.2, 0.55], [-1.55, 0.99], [-1.98, 0.99]], CER);   // šikmý přechod na zádi
        bok(z, [[-1.2, 0.55], [-1.05, 0.55], [-1.4, 0.99], [-1.55, 0.99]], MOD);
        for (const ws of [1.3, -1.3]) {                                           // blatníky kolem kol: tmavý oblouk nad kolem
          const o = []; for (let k = 0; k <= 8; k++) { const u = Math.PI * k / 8; o.push([ws + Math.cos(u) * 0.46, 0.34 + Math.sin(u) * 0.46]); }
          bok(z, o, DK, 0.06);
        }
        // startovní číslo 7 na dveřích: bílý štítek s číslicí (osa písma jde k −s na levém boku a k +s na pravém, ať se čte správně)
        const U = (u, h) => [-0.17 - z * u, h];
        bok(z, [U(-0.3, 0.5), U(0.3, 0.5), U(0.3, 0.93), U(-0.3, 0.93)], BIL, 0.08);
        bok(z, [U(-0.2, 0.84), U(0.2, 0.84), U(0.2, 0.9), U(-0.2, 0.9)], DK, 0.12); bok(z, [U(0.2, 0.84), U(0.2, 0.9), U(-0.04, 0.6), U(-0.08, 0.6)], DK, 0.12);
        bok(z, [[0.5, 0.6], [0.95, 0.6], [0.95, 0.72], [0.5, 0.72]], ZLU, 0.08); bok(z, [[0.95, 0.6], [1.3, 0.6], [1.3, 0.72], [0.95, 0.72]], CER, 0.08);   // sponzoři na blatníku
        bok(z, [[-0.9, 0.66], [-0.5, 0.66], [-0.5, 0.78], [-0.9, 0.78]], DK, 0.08); bok(z, [[0.4, 0.5], [0.5, 0.5], [0.5, 0.93], [0.4, 0.93]], KAR, 0.05);
      }
      // kapota a víko kufru: modrý pruh, černé sání, sponzorské bloky
      for (const [a, b] of [[0.72, 1.9], [-1.95, -1.15]]) add([hl(a, -0.17), hl(b, -0.17), hl(b, 0.17), hl(a, 0.17)], MOD, 0.04);
      add([hl(1.0, -0.45), hl(1.3, -0.45), hl(1.3, -0.28), hl(1.0, -0.28)], DK, 0.06); add([hl(1.0, 0.28), hl(1.3, 0.28), hl(1.3, 0.45), hl(1.0, 0.45)], DK, 0.06);
      add([hl(1.45, 0.3), hl(1.7, 0.3), hl(1.7, 0.6), hl(1.45, 0.6)], ZLU, 0.06); add([hl(1.45, -0.6), hl(1.7, -0.6), hl(1.7, -0.3), hl(1.45, -0.3)], CER, 0.06);
      // příď: světlomety, maska, nárazník; záď: světla, tabulka
      const n = SEKCE[SEKCE.length - 1][0] + 0.012, z0 = -SEKCE[0][0] + 0.012;
      add([[n, -0.76, 0.5], [n, -0.4, 0.5], [n, -0.4, 0.66], [n, -0.7, 0.68]], SVE, 0.06); add([[n, 0.4, 0.5], [n, 0.76, 0.5], [n, 0.7, 0.68], [n, 0.4, 0.66]], SVE, 0.06);
      add([[n, -0.36, 0.38], [n, 0.36, 0.38], [n, 0.36, 0.58], [n, -0.36, 0.58]], DK, 0.06); add([[n, -0.76, 0.34], [n, 0.76, 0.34], [n, 0.76, 0.42], [n, -0.76, 0.42]], KAR, 0.06);
      add([[-z0, -0.74, 0.66], [-z0, -0.36, 0.66], [-z0, -0.36, 0.82], [-z0, -0.7, 0.82]], ZAD, 0.06, ST); add([[-z0, 0.36, 0.66], [-z0, 0.74, 0.66], [-z0, 0.7, 0.82], [-z0, 0.36, 0.82]], ZAD, 0.06);
      add([[-z0, -0.3, 0.42], [-z0, 0.3, 0.42], [-z0, 0.3, 0.54], [-z0, -0.3, 0.54]], ZLU, 0.06); add([[-z0, -0.76, 0.3], [-z0, 0.76, 0.3], [-z0, 0.76, 0.38], [-z0, -0.76, 0.38]], KAR, 0.06);
      box(1.9, 2.12, -0.8, 0.8, 0.22, 0.32, KAR);                                   // přední splitter
      // kabina: sklon předního a zadního okna, boční okna s odleskem
      const Bz = -1.55, Bp = 0.55, Rz = -1.1, Rp = 0.0, wh = 0.98, rh = 1.46, bw = 0.8, rw = 0.62, kc = [-0.5, 0, 1.2];
      const Pk = (s, t, h) => [s, t, h];
      add([Pk(Bp, -bw, wh), Pk(Bp, bw, wh), Pk(Rp, rw, rh), Pk(Rp, -rw, rh)], SK, 0, kc);   // čelní sklo
      add([Pk(Bz, bw, wh), Pk(Bz, -bw, wh), Pk(Rz, -rw, rh), Pk(Rz, rw, rh)], SK, 0, kc);     // zadní okno
      add([Pk(Rz, -rw, rh), Pk(Rp, -rw, rh), Pk(Rp, rw, rh), Pk(Rz, rw, rh)], BIL, 0, kc);    // střecha
      add([Pk(0.3, -0.3, rh + 0.001), Pk(0.0, -0.3, rh + 0.001), Pk(0.0, 0.3, rh + 0.001), Pk(0.3, 0.3, rh + 0.001)], DK, 0.05, kc);   // maska u čelního skla
      add([Pk(-0.5, -0.12, rh), Pk(0.0, -0.12, rh), Pk(0.0, 0.12, rh), Pk(-0.5, 0.12, rh)], MOD, 0.04, kc);
      for (const [r, c] of [[0, 0], [0, 1], [0, 2], [1, 2], [2, 1], [3, 1], [4, 1]]) { const s = -0.95 + (r === 0 ? 0 : 0) + r * 0.2; add([Pk(s - 0.1, (c - 1) * 0.18 - 0.09, rh + 0.002), Pk(s + 0.1, (c - 1) * 0.18 - 0.09, rh + 0.002), Pk(s + 0.1, (c - 1) * 0.18 + 0.09, rh + 0.002), Pk(s - 0.1, (c - 1) * 0.18 + 0.09, rh + 0.002)], CER, 0.06, kc); }
      for (const z of [1, -1]) {
        const q = [Pk(Bz, z * bw, wh), Pk(Bp, z * bw, wh), Pk(Rp, z * rw, rh), Pk(Rz, z * rw, rh)];      // bok kabiny: rám bílý, okno vložené
        add(q, BIL, 0, kc);
        const L = (u, v) => q[0].map((_, i) => (q[0][i] * (1 - u) + q[1][i] * u) * (1 - v) + (q[3][i] * (1 - u) + q[2][i] * u) * v);
        const oknoCast = (u0, u1) => add([L(u0, 0.1), L(u1, 0.1), L(u1, 0.8), L(u0, 0.8)].map((p) => [p[0], p[1] + z * 0.006, p[2]]), SK, 0.05, kc);
        oknoCast(0.06, 0.46); oknoCast(0.52, 0.92);
        add([L(0.06, 0.1), L(0.2, 0.1), L(0.34, 0.8), L(0.2, 0.8)].map((p) => [p[0], p[1] + z * 0.008, p[2]]), SKL, 0.07, kc);   // odlesk
        if (!(qs >= 1 && z > 0)) box(0.42, 0.56, z * 0.9, z * 1.05, 0.98, 1.1, DK);                      // zrcátko (po nárazu do boku chybí)
      }
      add([Pk(0.45, -0.5, wh + 0.002), Pk(0.3, -0.45, wh + 0.28), Pk(0.28, -0.1, wh + 0.4), Pk(0.4, -0.2, wh + 0.05)], SKL, 0.08, kc);   // odlesk na čelním skle
      // zadní křídlo: dvě nohy, list a koncové desky (po těžkém nárazu zádě chybí)
      if (qr < 2) {
        for (const z of [1, -1]) box(-1.85, -1.7, z * 0.5 - 0.04, z * 0.5 + 0.04, 0.98, 1.24, KAR);
        box(-2.0, -1.65, -0.8, 0.8, 1.22, 1.27, MOD, MOD);
        for (const z of [1, -1]) box(-2.0, -1.65, z * 0.8 - (z > 0 ? 0 : 0.04), z * 0.8 + (z > 0 ? 0.04 : 0), 1.1, 1.36, KAR);
      }
      // kola: tmavá pneumatika, disk s hvězdou, vnitřní a vnější strana, běhoun
      for (const ws of [1.3, -1.3]) for (const z of [1, -1]) {
        const R0 = 0.35, cy = 0.35, to = z * (pul(ws) + 0.05), ti = z * (pul(ws) - 0.22), c = [ws, z * (pul(ws) - 0.08), cy];
        const ring = (r, t) => Array.from({ length: 12 }, (_, k) => [ws + Math.cos(k / 12 * 2 * Math.PI) * r, t, cy + Math.sin(k / 12 * 2 * Math.PI) * r]);
        add(ring(R0, to), GUMA, 0.02, c); add(ring(R0, ti), GUMA, 0, c);
        for (let k = 0; k < 12; k++) { const a = ring(R0, to), b = ring(R0, ti), k2 = (k + 1) % 12; add([a[k], a[k2], b[k2], b[k]], GUMA, 0, c); }
        add(ring(0.22, to + z * 0.005), RAF, 0.06, c); add(ring(0.09, to + z * 0.01), DK, 0.1, c);
        add([[ws - 0.2, to + z * 0.008, cy - 0.03], [ws + 0.2, to + z * 0.008, cy - 0.03], [ws + 0.2, to + z * 0.008, cy + 0.03], [ws - 0.2, to + z * 0.008, cy + 0.03]], DK, 0.08, c);
        add([[ws - 0.03, to + z * 0.008, cy - 0.2], [ws + 0.03, to + z * 0.008, cy - 0.2], [ws + 0.03, to + z * 0.008, cy + 0.2], [ws - 0.03, to + z * 0.008, cy + 0.2]], DK, 0.08, c);
      }
      // poškození: škrábance a promáčklina na kapotě, prasklé čelní sklo a vyražený světlomet, škrábance na bocích, zadní nárazník visí
      const dh = (s0, t0, s1, t1, rgb, b = 0.07) => add([hl(s0, t0), hl(s1, t0 + 0.02), hl(s1, t1), hl(s0, t1 - 0.02)], rgb, b);
      if (qf >= 1) {
        dh(1.1, -0.5, 1.55, 0.1, [150, 152, 150]); dh(1.2, -0.35, 1.5, -0.3, [58, 58, 64], 0.09); dh(1.3, -0.1, 1.6, -0.04, [58, 58, 64], 0.09);
        add([[n, -0.5, 0.34], [n, 0.2, 0.34], [n, 0.3, 0.44], [n, -0.4, 0.46]], [70, 70, 76], 0.09);
      }
      if (qf >= 2) {
        const Lw = (u, v) => [0, 1, 2].map((i) => { const a = Pk(Bp, -bw, wh)[i] * (1 - u) + Pk(Bp, bw, wh)[i] * u, b = Pk(Rp, -rw, rh)[i] * (1 - u) + Pk(Rp, rw, rh)[i] * u; return a * (1 - v) + b * v; });
        const ln = (u0, v0, u1, v1) => add([Lw(u0 - 0.025, v0), Lw(u1 - 0.025, v1), Lw(u1 + 0.025, v1), Lw(u0 + 0.025, v0)], [226, 233, 240], 0.1, kc);
        ln(0.55, 0.3, 0.2, 0.9); ln(0.55, 0.3, 0.85, 0.85); ln(0.55, 0.3, 0.5, 0.05); ln(0.55, 0.3, 0.95, 0.35); ln(0.55, 0.3, 0.1, 0.25);
        add([[n, -0.76, 0.5], [n, -0.4, 0.5], [n, -0.4, 0.66], [n, -0.7, 0.68]], DK, 0.1);
        dh(1.0, 0.1, 1.45, 0.55, [40, 40, 46], 0.08);
      }
      for (const z of [1, -1]) if (qs >= 1) {
        bok(z, [[-0.6, 0.52], [1.25, 0.46], [1.25, 0.5], [-0.6, 0.56]], [66, 66, 72], 0.11); bok(z, [[-0.2, 0.7], [1.0, 0.62], [1.0, 0.65], [-0.2, 0.73]], [66, 66, 72], 0.11);
        if (qs >= 2) bok(z, [[0.2, 0.55], [1.0, 0.4], [1.0, 0.85], [0.2, 0.9]], [120, 122, 124], 0.1);
      }
      if (qr >= 1) {
        add([[-z0, -0.5, 0.45], [-z0, 0.1, 0.45], [-z0, 0.2, 0.6], [-z0, -0.4, 0.62]], [66, 66, 72], 0.09);
        box(-2.16, -1.98, -0.55, 0.72, 0.1, 0.28, KAR);                                                 // visící zadní nárazník
      }
      if (qr >= 2) add([[-z0, 0.36, 0.66], [-z0, 0.74, 0.66], [-z0, 0.7, 0.82], [-z0, 0.36, 0.82]], DK, 0.1);
      return F;
    }
    const MODELY = new Map(), qd = (x) => (x < 0.08 ? 0 : x < 0.25 ? 1 : 2);   // stav poškození zóny 0–2: do mezipaměti jdou jen tyto tři stavy
    function sprite(dir, dz = [0, 0, 0]) {
      const qf = qd(dz[0]), qs = qd(dz[1]), qr = qd(dz[2]), mk3 = `${qf}${qs}${qr}`, key = `${dir}|${mk3}`;
      if (SPR.has(key)) return SPR.get(key);
      if (!MODELY.has(mk3)) MODELY.set(mk3, modelAuta(qf, qs, qr));
      const MODEL = MODELY.get(mk3);
      const a = dir / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), O = toImg(0, 0, 0);
      const W3 = (s, t, h) => [KV * (fx * s - fy * t), KV * (fy * s + fx * t), KV * h];                   // souřadnice vozu -> svět (m)
      const V = (p) => { const [wx, wy, wh] = W3(p[0], p[1], p[2]), q = toImg(wx, wy, wh); return [(q[0] - O[0]) * SC, (q[1] - O[1]) * SC, -(0.612 * wx + 0.612 * wy - 0.5 * wh)]; };
      const faces = MODEL.map((f) => {
        const P = f.p, u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (n[0] * (P[0][0] - f.c[0]) + n[1] * (P[0][1] - f.c[1]) + n[2] * (P[0][2] - f.c[2]) < 0) n = n.map((q) => -q);
        const l = Math.hypot(...n) || 1, ns = n[0] / l, nt = n[1] / l, nh = n[2] / l;
        const d = (fx * ns - fy * nt) * SUNV[0] + (fy * ns + fx * nt) * SUNV[1] + nh * SUNV[2], q = Math.round(Math.max(0, d) * 3) / 3, k = (0.58 + 0.48 * q) / 0.88;   // 4 stupně
        return { v: P.map(V), rgb: f.rgb.map((x) => Math.min(255, Math.round(x * k))), b: f.b };
      });
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const f of faces) for (const [x, y] of f.v) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      x0 = Math.floor(x0) - 2; y0 = Math.floor(y0) - 2;
      const cw = Math.ceil(x1) - x0 + 3, chh = Math.ceil(y1) - y0 + 3, zb = new Float32Array(cw * chh).fill(-1e9), col = new Uint8ClampedArray(cw * chh * 4);
      for (const f of faces) for (let k = 1; k < f.v.length - 1; k++) {
        const A = f.v[0], B = f.v[k], C = f.v[k + 1], det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(det) < 1e-9) continue;
        for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]) - y0)); y <= Math.min(chh - 1, Math.ceil(Math.max(A[1], B[1], C[1]) - y0)); y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]) - x0)); x <= Math.min(cw - 1, Math.ceil(Math.max(A[0], B[0], C[0]) - x0)); x++) {
          const px = x + x0 + 0.5, py = y + y0 + 0.5, l1 = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / det, l2 = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / det, l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          const dz = l1 * A[2] + l2 * B[2] + l3 * C[2] + f.b, i = y * cw + x;
          if (dz > zb[i]) { zb[i] = dz; col.set([f.rgb[0], f.rgb[1], f.rgb[2], 255], i * 4); }
        }
      }
      const sol = (i) => zb[i] > -1e8;                                                                     // tmavý obrys 1 bod, jako vozidla mapy
      const out = new Uint8ClampedArray(col), ob = new Uint8ClampedArray(cw * chh * 4);
      for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
        const i = y * cw + x; if (sol(i)) continue;
        if ((x > 0 && sol(i - 1)) || (x < cw - 1 && sol(i + 1)) || (y > 0 && sol(i - cw)) || (y < chh - 1 && sol(i + cw))) { out.set([27, 28, 34, 255], i * 4); ob.set([242, 198, 109, 255], i * 4); }
      }
      for (let i = 0; i < cw * chh; i++) if (sol(i) && ((i % cw === 0 || !sol(i - 1)) || (i % cw === cw - 1 || !sol(i + 1)) || i < cw || i >= cw * (chh - 1) || !sol(i - cw) || !sol(i + cw))) ob.set([242, 198, 109, 255], i * 4);
      const mk = (data) => { const cv = document.createElement('canvas'); cv.width = cw; cv.height = chh; cv.getContext('2d').putImageData(new ImageData(data, cw, chh), 0, 0); return cv; };
      const spr = { c: mk(out), o: mk(ob), x0: x0 / SC, y0: y0 / SC, w: cw / SC, h: chh / SC }; SPR.set(key, spr); return spr;
    }

    // jiskry a úlomky při tvrdém nárazu (do stejného seznamu částic, mimo strop se nepřidávají)
    function jiskry(c, v, hit) {
      const n = Math.min(14, Math.round(v));
      for (let q = 0; q < n && st.castice.length < st.cap; q++) {
        const jis = q % 3 !== 2, an = Math.random() * 6.28, sp = 2 + Math.random() * 5;
        st.castice.push({ x: hit.px, y: hit.py, z: 0.5 + Math.random() * 0.5, vx: Math.cos(an) * sp + hit.nx * 3, vy: Math.sin(an) * sp + hit.ny * 3, vz: 1 + Math.random() * 3, a: jis ? 0.9 : 0.7, da: jis ? 2.2 : 1.2, col: jis ? 'rgba(255,200,80,' : 'rgba(70,70,76,', mal: 1 });
      }
    }
    // kouř z motoru: od 0,3 poškození světle šedé chuchvalce, od 0,6 tmavý hustý kouř, s plynem víc
    function koure(c, jede, plyn) {
      const d = c.dm; if (d < 0.3 || !(jede || st.faze === 'odpis') || st.castice.length >= st.cap) return;
      const tmavy = d >= 0.6, sance = (tmavy ? 1.4 : 0.5) * (plyn ? 1.5 : 0.8);
      for (let q = tmavy ? 2 : 1; q > 0; q--) if (Math.random() < sance * 0.6) st.castice.push({ x: c.x + Math.cos(c.h) * 1.4 + (Math.random() - 0.5) * 0.4, y: c.y + Math.sin(c.h) * 1.4 + (Math.random() - 0.5) * 0.4, z: 0.9, vx: c.vx * 0.5 + (Math.random() - 0.5) * 0.8, vy: c.vy * 0.5 + (Math.random() - 0.5) * 0.8, vz: 1.2 + Math.random(), a: tmavy ? 0.65 : 0.4, da: 0.45, fum: 1, col: tmavy ? 'rgba(38,38,42,' : 'rgba(205,205,210,' });
    }
    // ---- krok hry
    const KRAJ = { a: 'rgba(200,200,205,', k: 'rgba(190,190,195,', s: 'rgba(196,170,120,', t: 'rgba(110,130,70,' };   // prach a kouř podle povrchu
    function update(dt) {
      const c = st.c, f = st.faze;
      if ((envT -= dt) <= 0) { envT = 0.5; env = api.getEnvironment(); }
      if (f === 'priprava' && hra.pressed('action')) zacatek();
      else if ((f === 'cil' || f === 'odpis') && Date.now() - st.cilT > 1500 && hra.pressed('action')) znovu();
      if (f === 'odpocet' && (st.cd -= dt) <= 0) { st.faze = 'jede'; zprava('Jeď!', 1.5); hra.pressed('action'); }
      if (st.msgT > 0 && (st.msgT -= dt) <= 0) hra.hint(st.faze === 'jede' ? `${T.nazev}: kontrola ${st.k + 1}/${T.cp.length}. Esc konec.` : '');
      const jede = st.faze === 'jede', k = hra.keys; c.man = manual;
      st.steer = wVal !== null ? wVal : hladce(st.steer, (k.right ? 1 : 0) - (k.left ? 1 : 0), dt);
      const n = najdi(T, c.x, c.y, st.i); st.i = n.i; st.d = n.d;
      st.pov = Math.abs(n.d) > POLOVINA ? 't' : T.pov[n.i];
      const p = povrch(st.pov, env.season, env.weather);
      if (jede || st.faze === 'cil' || st.faze === 'odpis') {
        const kon = st.faze !== 'jede', kk = { gas: jede && k.up, brake: kon || k.down, stop: kon, hb: jede && k.action, steer: jede ? st.steer : 0 };
        const fx = Math.cos(c.h), fy = Math.sin(c.h), sk = (gz(c.x + fx * 3, c.y + fy * 3) - gz(c.x - fx * 3, c.y - fy * 3)) / 6;
        st.acc += dt;
        for (let q = 0; st.acc >= KROK && q < 10; q++, st.acc -= KROK) {            // pevný krok fyziky, zbytek času se přenáší
          krok(c, kk, KROK, p, sk, gz(c.x, c.y));
          if (c.dopad > 2) { zvukRana(c.dopad); st.shake = Math.max(st.shake, Math.min(1, c.dopad / 12)); }   // dopad po skoku
          const hit = naraz(T.B, c);
          if (hit) {
            const v = odraz(c, hit);
            let zpPosk = null;
            if (jede && v > POSK_PRAH) {                                            // poškození podle nárazu: zóna (příď, bok, záď) a strana pro tah řízení
              const d0 = c.dm, d1 = poskozeni(d0, v), z = zonaNarazu(c, hit), t = -(hit.px - c.x) * Math.sin(c.h) + (hit.py - c.y) * Math.cos(c.h);
              c.dz[z] += d1 - d0; c.dm = Math.min(1, c.dz[0] + c.dz[1] + c.dz[2]); c.ps = t >= 0 ? 1 : -1;
              jiskry(c, v, hit);
              if (c.dm >= 1) { st.faze = 'odpis'; st.cilT = Date.now(); zprava('Auto je na odpis! Znovu: mezerník nebo tlačítko.', 60); }
              else if (d1 - d0 >= 0.12) zpPosk = c.dm >= 0.7 ? 'Motor kašle, auto je rozbité!' : c.dm >= 0.3 ? 'Poškozený motor, kouří!' : 'Poškozené auto!';
            }
            if (v > 2) { zvukRana(v); st.shake = Math.min(1, v / 12); if (st.narazT <= 0 && jede) { st.pen += KOLIZE; st.narazT = 1.5; zprava(`Náraz do budovy, +${KOLIZE} s.`); } }
            if (zpPosk) zprava(zpPosk, 2.5);
          }
        }
        if (st.acc > KROK) st.acc = 0;
        if (st.narazT > 0) st.narazT -= dt;
        st.shake = Math.max(0, st.shake - dt * 3);
        if (jede) {
          st.t += dt;
          while (st.t >= st.trT) { st.tr.push(Math.round(c.x * 10), Math.round(c.y * 10), Math.round(c.h * 100)); st.trT += 0.1; }   // stopa jízdy po 0,1 s pro přízrak
          if (Math.abs(n.d) > 35) { if ((st.mimoT += dt) > 3) reset(RESET); } else st.mimoT = 0;
          // protisměr (jede proti trati do 16 m od ní) a zaseknuté auto (plyn drží, stojí: opřené o strom nebo zeď) dostanou výzvu jako v Liberci
          const vv = Math.hypot(c.vx, c.vy);
          st.protiT = Math.abs(n.d) <= 16 && vv > 4 && (c.vx * n.tx + c.vy * n.ty) / vv < -0.3 && !c.zpet ? (st.protiT || 0) + dt : 0;
          st.stojiT = vv < 1 && k.up ? (st.stojiT || 0) + dt : 0;
          const vyz = st.protiT > 1.2 ? 'Protisměr!' : st.stojiT > 2 ? `Auto stojí? Zacouvej, nebo ${innerWidth < 640 ? 'ťukni na Na trať' : 'R = zpět na trať'} (+5 s).` : null;
          if (vyz && st.msg !== vyz) zprava(vyz, 1.5);
          st.sMax = pokrok(st.sMax, n.s, Math.hypot(c.vx, c.vy), dt);
          while (st.k < T.cp.length && st.sMax >= T.cp[st.k] - 3) {   // kontrola: vynechaná (příliš daleko od trati) stojí 5 s
            const mimo = Math.abs(n.d) > 14, last = st.k === T.cp.length - 1;
            if (mimo) { st.pen += MIMO; st.mezi.push(st.t + st.pen); zprava(`Vynechaná kontrola ${st.k + 1}, +${MIMO} s.`); }
            else {
              const cas = st.t + st.pen, ref = duch?.mezi?.[st.mezi.length];
              st.mezi.push(cas); st.delta = ref == null ? null : cas - ref;
              if (!last) zprava(`Kontrola ${st.k + 1}/${T.cp.length}: ${fmt(cas)}${st.delta == null ? '' : ` (${st.delta > 0 ? '+' : '−'}${Math.abs(st.delta).toFixed(1)})`}`, 2.5);
            }
            st.k++;
            if (last) {
              if (st.kolo < T.kola) { st.kolo++; st.k = 0; st.sMax = 0; st.i = 0; zprava(`Kolo ${st.kolo}/${T.kola}`, 2); }
              else { st.faze = 'cil'; st.cilT = Date.now(); konec(); }
            }
          }
        }
      }
      // prach, kouř a sníh od kol: při smyku, ruční brzdě a jízdě mimo silnici
      const sp = Math.hypot(c.vx, c.vy), slip = Math.abs(c.w);
      if ((jede || st.faze === 'cil' || st.faze === 'odpis') && sp > 3 && (slip > 2.5 || (k.action && jede) || st.pov === 't' || (st.pov === 's' && sp > 8) || (k.down && sp > 14)) && st.castice.length < st.cap) {
        const zim = env.season === 'winter' && st.pov !== 't';
        for (let q = 0; q < 2; q++) st.castice.push({ x: c.x - Math.cos(c.h) * 1.8 + (Math.random() - 0.5), y: c.y - Math.sin(c.h) * 1.8 + (Math.random() - 0.5), z: 0.2, vx: c.vx * 0.15 + (Math.random() - 0.5) * 2, vy: c.vy * 0.15 + (Math.random() - 0.5) * 2, vz: 0.6 + Math.random(), a: 0.5, col: zim ? 'rgba(245,248,250,' : env.weather === 'rain' && st.pov !== 't' ? 'rgba(170,190,215,' : KRAJ[st.pov] || KRAJ.a });
      }
      // stopy pneumatik: při smyku, ruční brzdě a prudkém brzdění, na zpevněném povrchu; bod za domem čáru přeruší, nejvýš 500 bodů
      const stopa = (jede || f === 'cil' || f === 'odpis') && sp > 4 && st.pov !== 't' && (slip > 2 || (k.action && jede && sp > 6) || (k.down && sp > 14));
      for (let e = 0; e < 2; e++) {
        if (!stopa) { st.sl[e] = null; continue; }
        const o = e ? 0.8 : -0.8, x = c.x - Math.cos(c.h) * 1.4 - Math.sin(c.h) * o, y = c.y - Math.sin(c.h) * 1.4 + Math.cos(c.h) * o, z = gz(x, y), cur = st.sl[e];
        if (cur && Math.hypot(x - cur.p[cur.p.length - 1][0], y - cur.p[cur.p.length - 1][1]) < 0.8) continue;
        if (api.occluded(x, y, z, 0.3, 0)) { st.sl[e] = null; continue; }
        if (!cur) { st.sl[e] = { p: [], col: env.season === 'winter' ? 'rgba(120,130,150,.55)' : st.pov === 's' ? 'rgba(90,70,45,.5)' : 'rgba(18,18,22,.5)' }; st.stopy.push(st.sl[e]); }
        st.sl[e].p.push([x, y, z]);
      }
      for (let tot = st.stopy.reduce((a, q) => a + q.p.length, 0); tot > 500 && st.stopy.length; tot -= st.stopy.shift().p.length);
      for (const q of st.castice) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.a -= dt * (q.da || 0.7); if (q.mal) q.vz -= 9 * dt; }
      st.castice = st.castice.filter((q) => q.a > 0);
      koure(c, jede, k.up);
      if (jede && c.dm > 0.7 && k.up && c.mf <= 0 && Math.random() < dt * (c.dm - 0.6) * 2.5) c.mf = 0.18;   // motor občas zakašle
      zvukUpd(c, jede, k.up, slip, st.pov !== 't');
    }
    const konec = () => {                               // cíl: čas, rekord, zápis do žebříčku
      const celkem = Math.round((st.t + st.pen) * 10) / 10, nej = rek === null || celkem < rek;
      if (duch?.mezi) st.delta = celkem - (duch.mezi[st.mezi.length - 1] ?? celkem);
      rekordZapis(T.id, celkem); rek = rekord(T.id);
      if (nej) duchZapis(T.id, { t: st.t, mezi: st.mezi.map((q) => Math.round(q * 10) / 10), s: st.tr });
      zprava(`Cíl! ${fmt(celkem)}${st.pen ? ` (penalizace ${st.pen} s)` : ''}${st.delta != null ? ` (${st.delta > 0 ? '+' : '−'}${Math.abs(st.delta).toFixed(1)} proti nejlepšímu)` : ''}${nej ? ' – nový rekord' : ''}.`, 600);
      setTimeout(() => { if (hra.active && st?.faze === 'cil') hra.vysledek(celkem, { tabulka: `rallye-${T.id}`, nadpis: T.nazev, text: fmt(celkem) }); }, 1200);
    };

    // ---- kreslení
    const ZEM = (x, y, i) => { const z = T.z[Math.min(T.z.length - 1, Math.max(0, i))]; return toImg(x, y, z); };
    let ocRozpocet = 0;                                   // výpočtů zakrytí na snímek
    const ocl = (i) => {                                  // 1 = bod trati je za budovou nebo stromem (počítá se líně a pamatuje)
      if (T.oc[i] < 0) { if (ocRozpocet-- <= 0) return 0; T.oc[i] = api.occluded(T.xy[i][0], T.xy[i][1], T.z[i], 1, 0.3) ? 1 : 0; }
      return T.oc[i];
    };
    function cara(ctx, view, pts, barva, sirka) {         // čára po terénu z bodů trati; kde ji zakrývá dům, jen slabě čárkovaně
      let run = [], skryt = null;
      const flush = () => {
        if (run.length < 2) return;
        ctx.setLineDash(skryt ? [6, 6] : []); ctx.globalAlpha = skryt ? 0.6 : 1; ctx.strokeStyle = barva; ctx.lineWidth = sirka; ctx.beginPath();
        run.forEach(([X, Y], j) => (j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y))); ctx.stroke();
      };
      for (const [i] of pts) {
        const [ix, iy] = ZEM(T.xy[i][0], T.xy[i][1], i), q = [view.ox + ix * view.sx, view.oy + iy * view.sx], h = ocl(i);
        if (h !== skryt) { flush(); run = run.length ? [run[run.length - 1]] : []; skryt = h; }
        run.push(q);
      }
      flush(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    const indexKontroly = (kk) => { const i = T.S.findIndex((s) => s >= T.cp[kk] - 0.1); return i < 0 ? T.xy.length - 1 : i; };
    // brána se kreslí do pomocného plátna (3 px na pixel mapy) a přes api.drawOccluded, takže ji dům nebo strom před ní zakryje
    const BR = document.createElement('canvas'); BR.width = 240; BR.height = 270;
    function brana(ctx, view, i, cil, barva) {            // dva sloupky a stuha přes silnici v bodě trati i; cil = šachovnice; vrací bod stuhy na obrazovce
      const [x, y] = T.xy[i];
      const j = Math.min(T.xy.length - 1, i + 1), k = Math.max(0, i - 1), tx = T.xy[j][0] - T.xy[k][0], ty = T.xy[j][1] - T.xy[k][1], l = Math.hypot(tx, ty) || 1, px = -ty / l * 5, py = tx / l * 5, z = T.z[i];
      const [gx, gy] = toImg(x, y, z), ox = gx - 40, oy = gy - 70, M = 3;      // výřez mapy 80 × 90 px kolem paty brány
      const P = (s, h) => { const [ix, iy] = toImg(x + px * s, y + py * s, z + h); return [(ix - ox) * M, (iy - oy) * M]; };
      const g = BR.getContext('2d'), q = Math.max(1, view.sx * 1.2) / view.sx * M;
      g.clearRect(0, 0, BR.width, BR.height);
      if (cil) {
        for (let s = 0; s < 10; s++) { const a = P(-1 + s * 0.2, 0.05), b = P(-1 + (s + 1) * 0.2, 0.05); g.strokeStyle = s % 2 ? '#111' : '#fff'; g.lineWidth = q * 3; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
      }
      g.strokeStyle = '#1b1c22'; g.lineWidth = q * 2.4; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(...P(s, 0)); g.lineTo(...P(s, 3.2)); } g.stroke();
      g.strokeStyle = barva; g.lineWidth = q * 1.4; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(...P(s, 0)); g.lineTo(...P(s, 3.2)); } g.stroke();
      g.lineWidth = q * 2.2; g.beginPath(); g.moveTo(...P(-1, 3.0)); g.lineTo(...P(1, 3.0)); g.stroke();
      api.drawOccluded(BR, ox, oy, BR.width / M, BR.height / M, x, y, z, view);
      const [mx, my] = toImg(x, y, z + 1.5); return [view.ox + mx * view.sx, view.oy + my * view.sx];
    }
    function draw(ctx, view, dt) {
      const c = st.c, sx = view.sx, zt = gz(c.x, c.y), z = c.z != null ? c.z : zt, sp = Math.hypot(c.vx, c.vy);   // z = výška auta (nad terénem zt, když letí)
      ctx.save(); ocRozpocet = 60;
      if (sx > 0.12) {
        if (st.faze === 'priprava') cara(ctx, view, T.xy.map((_, i) => [i]), 'rgba(255,210,60,.55)', Math.max(1.5, sx * 1.4));
        else { const a = Math.max(0, st.i - 2), b = Math.min(T.xy.length - 1, st.i + 50); cara(ctx, view, Array.from({ length: b - a + 1 }, (_, j) => [a + j]), 'rgba(255,210,60,.14)', Math.max(6, sx * 10)); cara(ctx, view, Array.from({ length: b - a + 1 }, (_, j) => [a + j]), 'rgba(255,255,255,.35)', Math.max(1, sx * 0.9)); }   // kousek trati před autem
        brana(ctx, view, 0, true, '#c9583b');                                       // start (šachovnice na čáře)
        let cp = null;
        for (const [kk, al] of [[st.k, 1], [st.k + 1, 0.4]]) if (kk < T.cp.length) { ctx.globalAlpha = al; const last = kk === T.cp.length - 1; const P = brana(ctx, view, indexKontroly(kk), last, last ? '#e9e9e9' : '#ffd23c'); if (kk === st.k) cp = P; }
        ctx.globalAlpha = 1;
        if (cp && (cp[0] < 20 || cp[0] > view.cw - 20 || cp[1] < 20 || cp[1] > view.ch - 150) && st.faze !== 'priprava') {   // šipka na okraji k další kontrole
          const ax = view.cw / 2, ay = view.ch / 2 - 40, an = Math.atan2(cp[1] - ay, cp[0] - ax), r = Math.min((view.cw / 2 - 26) / Math.abs(Math.cos(an) || 1e-6), (view.ch / 2 - 90) / Math.abs(Math.sin(an) || 1e-6));
          ctx.save(); ctx.translate(ax + Math.cos(an) * r, ay + Math.sin(an) * r); ctx.rotate(an); ctx.fillStyle = '#ffd23c'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-9, -10); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        }
        const dir = ((Math.round(c.h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(dir, c.dz), [ix, iy] = toImg(c.x, c.y, z);
        if (!api.occluded(c.x, c.y, z + 0.7)) {                                     // měkký stín na zemi pod autem (od slunce), ve vzduchu menší a světlejší
          const fx = Math.cos(c.h), fy = Math.sin(c.h), v = z - zt, al = Math.max(0.12, 0.3 - v * 0.04), k = 1 / (1 + v * 0.15);
          for (const [kk, aa] of [[1, al * 0.55], [0.72, al * 0.6]]) {
            ctx.fillStyle = `rgba(0,0,0,${aa})`; ctx.beginPath();
            for (let q = 0; q < 20; q++) { const an = q / 20 * Math.PI * 2, ss = Math.cos(an) * 2.4 * kk * k, tt = Math.sin(an) * 1.15 * kk * k, [gx, gy] = toImg(c.x + fx * ss - fy * tt - SUNV[0] * 0.5, c.y + fy * ss + fx * tt - SUNV[1] * 0.5, zt); q ? ctx.lineTo(view.ox + gx * sx, view.oy + gy * sx) : ctx.moveTo(view.ox + gx * sx, view.oy + gy * sx); }
            ctx.closePath(); ctx.fill();
          }
        }
        if (view.night > 0.3) {                                                     // světlomety: kužel před přídí
          const a = Math.min(1, (view.night - 0.3) / 0.4), fx = Math.cos(c.h), fy = Math.sin(c.h), P = (s, t, h) => { const q = toImg(c.x + fx * s - fy * t, c.y + fy * s + fx * t, z + h); return [view.ox + q[0] * sx, view.oy + q[1] * sx]; };
          ctx.globalAlpha = a * 0.35; ctx.fillStyle = '#ffe7a3'; ctx.beginPath(); [P(2, -0.7, 0.5), P(20, -5, 0.1), P(20, 5, 0.1), P(2, 0.7, 0.5)].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill(); ctx.globalAlpha = 1;
        }
        if (duch && st.faze === 'jede') {                                           // přízrak nejlepší jízdy: poloprůhledné auto, zakryté domy a stromy
          const gi = Math.min(duch.s.length / 3 - 2, Math.floor(st.t / 0.1)), fr = Math.min(1, st.t / 0.1 - gi);
          if (gi >= 0 && st.t < duch.t + 0.5) {
            const L = (q) => duch.s[3 * gi + q] + (duch.s[3 * gi + 3 + q] - duch.s[3 * gi + q]) * fr, gx = L(0) / 10, gy = L(1) / 10, gh = L(2) / 100, gdir = ((Math.round(gh / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, gs = sprite(gdir), gz0 = gz(gx, gy), [gix, giy] = toImg(gx, gy, gz0);
            ctx.globalAlpha = 0.45; api.drawOccluded(gs.c, gix + gs.x0, giy + gs.y0, gs.w, gs.h, gx, gy, gz0, view); ctx.globalAlpha = 1;
          }
        }
        api.drawOccluded(spr.c, ix + spr.x0, iy + spr.y0, spr.w, spr.h, c.x, c.y, z, view);   // dům nebo strom před autem ho zakryje, auto se nikdy nekreslí přes střechu
        if (api.occluded(c.x, c.y, z + 0.7)) {                                      // střed auta pod korunou nebo za domem: obrys jako vybraný dům (89-kresleni.js #f2c66d)
          const X = Math.round(view.ox + (ix + spr.x0) * sx), Y = Math.round(view.oy + (iy + spr.y0) * sx), W = Math.round(spr.w * sx), H = Math.round(spr.h * sx);
          const hl = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) ctx.drawImage(spr.o, X + dx, Y + dy, W, H);
          ctx.imageSmoothingEnabled = hl;
        }
        const brz = (hra.keys.down && c.u > 0.5 && !c.zpet) || (st.faze !== 'jede' && c.u > 0.5);
        if ((brz || c.zpet) && Math.abs(c.u) > 0.2 && !api.occluded(c.x, c.y, z + 0.7)) {   // zadní světla: červená při brzdění, bílá při couvání (záře vidět z každé strany)
          const fx = Math.cos(c.h), fy = Math.sin(c.h);
          for (const e of [-1, 1]) {
            const [lx, ly] = toImg(c.x - fx * DELKA / 2 - fy * e * 0.6, c.y - fy * DELKA / 2 + fx * e * 0.6, z + 0.55), X = view.ox + lx * sx, Y = view.oy + ly * sx, r = Math.max(3, sx * 2.4);
            const gr = ctx.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, brz ? 'rgba(255,70,50,.95)' : 'rgba(255,255,235,.95)'); gr.addColorStop(1, brz ? 'rgba(255,70,50,0)' : 'rgba(255,255,235,0)');
            ctx.fillStyle = gr; ctx.fillRect(X - r, Y - r, 2 * r, 2 * r);
          }
        }
        ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5, sx * 1.6);
        for (const q of st.stopy) {                                                 // stopy pneumatik po zemi
          if (q.p.length < 2) continue;
          ctx.strokeStyle = q.col; ctx.beginPath();
          q.p.forEach(([x, y, zz], i) => { const [mx, my] = toImg(x, y, zz); if (i) ctx.lineTo(view.ox + mx * sx, view.oy + my * sx); else ctx.moveTo(view.ox + mx * sx, view.oy + my * sx); });
          ctx.stroke();
        }
        for (const q of st.castice) {                                               // prach, kouř, sníh; za domem nebo pod korunou schované (zakrytí se přepočítá jen každý 8. snímek)
          if ((q.n = (q.n || 0) + 1) % 8 === 1) q.oc = api.occluded(q.x, q.y, z + q.z);
          if (q.oc) continue;
          const [qx, qy] = toImg(q.x, q.y, z + q.z), s = q.mal ? Math.max(1.5, sx * 0.6) : q.fum ? sx * (2 + (0.65 - q.a) * 7) : Math.max(2, sx * (1.6 + (0.5 - q.a) * 3));
          ctx.fillStyle = `${q.col}${Math.max(0, q.a).toFixed(2)})`; ctx.fillRect(Math.round(view.ox + qx * sx - s / 2), Math.round(view.oy + qy * sx - s / 2), Math.round(s), Math.round(s));
        }
      }
      if (st.faze === 'jede' && Math.abs(st.d) > 16) {                              // mimo trať: červené blikání a výzva k návratu
        const bl = 0.5 + 0.5 * Math.sin(Date.now() / 120);
        ctx.strokeStyle = `rgba(255,60,50,${0.35 + 0.5 * bl})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(view.ox + toImg(c.x, c.y, z)[0] * sx, view.oy + toImg(c.x, c.y, z)[1] * sx, 34, 0, 7); ctx.stroke();
        ctx.font = '700 22px "Atkinson Hyperlegible", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#ff5a4f';
        ctx.strokeText('MIMO TRAŤ · R = zpět (+5 s)', view.cw / 2, view.ch / 5); ctx.fillText('MIMO TRAŤ · R = zpět (+5 s)', view.cw / 2, view.ch / 5);
      }
      if (st.faze === 'odpocet' || (st.faze === 'jede' && st.t < 1.2)) {            // startovní světla: 3 červená po sekundě, pak zelená
        const x0 = view.cw / 2 - 66, y0 = Math.max(60, view.ch / 5), zel = st.faze === 'jede', svit = Math.max(0, 4 - Math.ceil(st.cd));
        ctx.fillStyle = '#1b1c22'; ctx.fillRect(x0 - 12, y0 - 24, 156, 48);
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x0 + 20 + i * 44, y0, 17, 0, 7); ctx.fillStyle = zel ? '#5fd38d' : i < svit ? '#ff3b2f' : '#3a1c1c'; ctx.fill(); }
      }
      if (st.faze === 'jede') {                                                     // spolujezdec: dvě nejbližší zatáčky před autem
        const sNow = st.sMax, dal = T.zat.filter((q) => q.s1 > sNow).slice(0, 2);
        dal.forEach((q, i) => {
          const d = Math.max(0, Math.round(q.s - sNow)), x = view.cw / 2 + (i ? 78 : -34), y = view.cw < 640 ? 34 : 86, sc = i ? 0.7 : 1;
          ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.globalAlpha = i ? 0.75 : 1;
          ctx.fillStyle = 'rgba(27,28,34,.82)'; ctx.fillRect(-64, -22, 128, 44);
          ctx.fillStyle = q.g <= 2 ? '#ff5a4f' : q.g <= 4 ? '#ffd23c' : '#9be37a'; ctx.font = '700 28px "Atkinson Hyperlegible", system-ui, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(q.dir > 0 ? '↰' : '↱', -42, 10); ctx.fillText(q.vracak ? 'V' : String(q.g), -10, 10);
          ctx.fillStyle = '#e8ecf4'; ctx.font = '600 16px "Atkinson Hyperlegible", system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillText(`${d} m`, 58, 6);
          ctx.restore();
        });
      }
      ctx.restore();
      // kamera: kousek (0,7 s jízdy) před autem, s rychlostí se oddaluje. Šířka záběru: na počítači 100 m v klidu až 160 m v plné rychlosti;
      // na telefonu 33 až 68 m přes kratší stranu displeje (na šířku 45 až 80 m), jinak je auto moc malé. Po nárazu se obraz zatřese.
      const kam = st.cam || (st.cam = { x: c.x, y: c.y }), kd = Math.min(1, 2.2 * dt);
      kam.x += (c.x + c.vx * 0.7 - kam.x) * kd; kam.y += (c.y + c.vy * 0.7 - kam.y) * kd;
      st.cv = (st.cv || 0) + (sp - (st.cv || 0)) * Math.min(1, dt * 1.4);
      const [ix, iy] = toImg(kam.x, kam.y, gz(kam.x, kam.y)), tres = st.shake * 6;   // otřes v pixelech obrazu
      st.cap = view.cw < 640 ? 100 : 250;
      const mob = view.cw < 640, sirka = mob ? ((view.cw > view.ch ? 45 : 33) + st.cv * 0.7) * view.cw / Math.min(view.cw, view.ch) : 100 + st.cv * 1.3;   // šířka záběru v metrech
      api.panTo(ix + (Math.random() - 0.5) * tres, iy + panelH / 2 / sx + (Math.random() - 0.5) * tres, hra.zoomM(sirka * 0.45 / 420, dt), false);   // na telefonu panel zakrývá spodek obrazovky: auto výš nad něj
    }
    const odstupD = () => (st.t - duchCas(duch, (st.kolo - 1) * T.S[T.S.length - 1] + st.sMax));
    const odstup = () => {                                // živý odstup proti přízraku: + jsem pozadu, − vedu
      const d = odstupD();
      return `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s`;
    };
    api.onFrame((ctx, view) => {
      if (!hra.active || !st || !T) return;
      const dt = Math.min(0.05, view.dt || 0);
      update(dt); draw(ctx, view, dt); ukazPult();
      hra.hud(`${T.nazev} · kontrola ${Math.min(st.k + 1, T.cp.length)}/${T.cp.length}${st.pen ? ` · +${st.pen} s` : ''}${rek ? ` · rekord ${fmt(rek)}` : ''}${duch && st.faze === 'jede' ? ` · ${odstup()}` : ''}`);
    }, { layer: 'world' });
  }

  const J = Izomapa.getLib(ID);
  if (!J) return;
  Izomapa.registerLib('rallye_hra', { start });
  start(J);
})();
