// Doplněk „Plachetnice“: letní minihra na jezeře (obdoba lední jachty). Závod na čas: ze startu kolem bójek v pořadí
// a zpátky do cíle na jedné ze tří lodí (Optimist, Laser, Katamarán). Rychlost podle úhlu k větru a otěže, na vodě loď
// nebrzdí, jen zpomalí (povolit plachtu, natočit proti větru); Laser a katamarán se při velkém náklonu převrhnou.
// Voda, vítr a parníky jsou z doplňku lode. Hraje se na jaře, v létě a na podzim ve dne, bez deště, sněhu a mlhy. Ilustrační hra.
(() => {
  const ID = 'plachetnice';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-plachetnice-hra.mjs)
  // shortcut: uhel, polara, optOtez, trimF a trat jsou kopie z doplňku ledni_jachta (doplňky si kód nesdílejí); při třetí hře s plachtou přesunout do knihovny
  // WD = jednotkový vektor ve světě, kam vítr fouká (jako lode.js), h = směr lodi
  const NOGO = 0.8, PEAK = 1.75;
  const uhel = (h, WD) => Math.acos(Math.max(-1, Math.min(1, -(Math.cos(h) * WD[0] + Math.sin(h) * WD[1]))));   // úhel od směru, odkud vítr fouká
  // podíl největší rychlosti 0–1 podle úhlu a: proti větru 0, nejvíc napříč až mírně po větru, přímo po větru zhruba polovina
  const polA = (a) => a < NOGO ? 0 : a < PEAK ? Math.sin((a - NOGO) / (PEAK - NOGO) * Math.PI / 2) : 1 - 0.5 * (a - PEAK) / (Math.PI - PEAK);
  const polara = (h, WD) => polA(uhel(h, WD));
  // otěž 0 = plachta úplně povolená, 1 = přitažená; nejlepší přitažená na ostro (45°), napůl napříč (90°), povolená po větru (od 150°)
  const optOtez = (a) => a <= Math.PI / 4 ? 0.9 : a <= Math.PI / 2 ? 0.9 - 0.35 * (a - Math.PI / 4) / (Math.PI / 4) : Math.max(0.15, 0.55 - 0.4 * (a - Math.PI / 2) / (Math.PI / 3));
  // rychlost podle otěže: v optimu 1, plynule dolů na `min` o půl rozsahu vedle (Optimist odpouští víc)
  const trimF = (o, opt, min = 0.45) => min + (1 - min) * Math.cos(Math.min(1, Math.abs(o - opt) / 0.5) * Math.PI / 2);
  // start a bójky (T.boje) jako praporky lední jachty: mřížka po `krok` m na vodě aspoň `mg` od břehu do `R` od bodu nejblíž těžišti
  // vody, bójky nejvzdálenějším výběrem, seřazené dokola kolem startu. Bez náhody: všichni mají stejnou trať.
  const trat = (A, n, mg, R, krok) => {
    const [x0, y0, x1, y1] = A.box, P = [];
    for (let x = x0 + krok / 2; x < x1; x += krok) for (let y = y0 + krok / 2; y < y1; y += krok) if (A.inside(x, y) && A.dist(x, y) >= mg) P.push([x, y]);
    if (!P.length) return null;
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
    const S = P.reduce((b, p) => (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(b[0] - cx, b[1] - cy) ? p : b));
    const Q = P.filter((p) => Math.hypot(p[0] - S[0], p[1] - S[1]) <= R), B = [S];
    while (B.length <= n) {
      let best = null, bd = 0;
      for (const p of Q) { const d = Math.min(...B.map((b) => Math.hypot(p[0] - b[0], p[1] - b[1]))); if (d > bd) { bd = d; best = p; } }
      if (!best || bd < mg) break;
      B.push(best);
    }
    const boje = B.slice(1).sort((p, q) => Math.atan2(p[1] - S[1], p[0] - S[0]) - Math.atan2(q[1] - S[1], q[0] - S[0]));
    return { start: S, boje };
  };
  // lodě: v = podíl největší rychlosti, otoc = rad/s, obrat = jak rychle ztrácí rychlost v mrtvém úhlu (obrat přes vítr),
  // prevrh = náklon, nad kterým se převrhne, tol = rychlost se špatnou otěží, dosah = násobek na boční kurz (70–140°);
  // tvar: delka a sirka trupu (m), katamarán má dva trupy po stranách (bok); stěžeň M od středu, ráhno L, vršek zt
  const LODE = {
    optimist: { nazev: 'Optimist', popis: 'malá, pomalá, otočí se hned, odpustí špatnou plachtu', v: 0.55, otoc: 2.4, obrat: 0.3, prevrh: Infinity, tol: 0.65,
      delka: 2.3, sirka: 0.6, M: 0.7, L: 2.1, zt: 4.3, trup: [242, 194, 48], plachta: '#f6f6f0', pruh: [47, 111, 209] },
    laser: { nazev: 'Laser', popis: 'rychlá, v silném větru s přitaženou plachtou se převrhne', v: 0.8, otoc: 1.7, obrat: 0.6, prevrh: 1.1, tol: 0.45,
      delka: 4.2, sirka: 0.7, M: 0.9, L: 2.8, zt: 6, trup: [240, 240, 236], plachta: '#f6f6f0', pruh: [214, 64, 40] },
    katamaran: { nazev: 'Katamarán', popis: 'nejrychlejší napříč větru, obrat přes vítr je pomalý', v: 0.85, dosah: 1.3, otoc: 1.1, obrat: 1.6, prevrh: 1.6, tol: 0.45,
      delka: 5, sirka: 0.3, bok: 1.15, M: 0.3, L: 2.4, zt: 7.5, trup: [47, 111, 209], plachta: '#f2c230', pruh: [214, 64, 40] },
  };
  // cílová rychlost (m/s): vítr (síla 1 ≈ 3 m/s), úhel a, otěž o a loď B
  const cilV = (B, windSt, a, o) => Math.min(9, 2.5 + 2.8 * windSt) * B.v * polA(a) * trimF(o, optOtez(a), B.tol) * (B.dosah && a > 1.2 && a < 2.45 ? B.dosah : 1);
  // náklon: síla větru × přitažení × boční složka větru (po větru skoro žádný, v mrtvém úhlu plachta třepotá)
  const naklon = (windSt, a, o) => a < NOGO ? 0 : windSt * o * Math.sin(a);
  // jedna plavba za dt, stejná pro hráče i soupeře: kormidlo kor −1…1 (B.otoc, potřebuje rychlost), rozjezd a zpomalení vodou
  // (brzda není), obrat přes vítr stojí rychlost, kýl drží směr; o = {h, vx, vy, otez}; vrátí [úhel k větru, cílová rychlost]
  const pluj = (o, B, WD, windSt, kor, dt) => {
    const sp = Math.hypot(o.vx, o.vy);
    o.h += kor * B.otoc * (0.25 + 0.75 * Math.min(1, sp / 2)) * dt;
    const cx = Math.cos(o.h), cy = Math.sin(o.h), a = uhel(o.h, WD), cil = cilV(B, windSt, a, o.otez);
    let u = o.vx * cx + o.vy * cy, w = -o.vx * cy + o.vy * cx;   // rychlost podél lodi a napříč (snos)
    u += (cil - u) * (u < cil ? 0.5 : 0.25) * dt;
    if (a < NOGO) u *= Math.exp(-B.obrat * dt);            // katamarán ztrácí nejvíc
    w *= Math.exp(-4 * dt);
    o.vx = u * cx - w * cy; o.vy = u * cy + w * cx;
    return [a, cil];
  };
  // soupeři (regata): d = dovednost (chyba otěže, 0 = přesný), f = fáze chyby; bez náhody, chyba je sinus podle času
  const lod = (x, y, h, d = 0, f = 0) => ({ x, y, h, vx: 0, vy: 0, otez: 0.5, i: 0, t: 0, str: 0, tk: 0, ax: x, ay: y, zt: 0, obj: 0, wp: null, zs: 0, d, f, cas: null });
  const BREH = 8, KRIZ = NOGO + 0.4, uhelR = (d) => Math.atan2(Math.sin(d), Math.cos(d));   // úhel do −π…π
  // objížďka: bod na mřížce po 20 m, odkud je volná voda (aspoň BREH od břehu) k lodi i k cíli, s nejkratší cestou; jinak null
  const volno = (V, a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5); for (let j = 1; j <= n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n; if (!V.inside(x, y) || V.dist(x, y) < BREH) return false; } return true; };
  const objizdka = (V, p, c) => {
    const [x0, y0, x1, y1] = V.box; let best = null, bd = Infinity;
    for (let x = x0 + 10; x < x1; x += 20) for (let y = y0 + 10; y < y1; y += 20) {
      const d = Math.hypot(x - p[0], y - p[1]) + Math.hypot(c[0] - x, c[1] - y);
      if (d < bd && V.inside(x, y) && V.dist(x, y) >= BREH + 12 && volno(V, p, [x, y]) && volno(V, [x, y], c)) { bd = d; best = [x, y]; }
    }
    return best;
  };
  // krok soupeře: míří na další bójku; když je v mrtvém úhlu, křižuje kurzem ±KRIZ od větru (~1,2 rad: podle polA nejrychlejší
  // postup proti větru), za laylinou jede přímo a stranu přehodí, když by sonda před přídí vjela k břehu; otěž = optOtez s chybou,
  // povolená pod mez převržení; k břehu blíž než BREH nevjede
  const aiKrok = (o, B, WD, windSt, V, T, dt) => {
    o.t += dt; o.tk -= dt; o.obj -= dt;
    const cil = o.i < T.boje.length ? T.boje[o.i] : T.start;
    // uvízl (za 20 s neujel 25 m, třeba za ostrovem): nejvýš 40 s jede na objížďku, napodruhé přes start uprostřed jezera
    if ((o.zt += dt) > 20) {
      if (o.cas == null && Math.hypot(o.x - o.ax, o.y - o.ay) < 25) { o.wp = (o.zs++ % 2 ? null : objizdka(V, [o.x, o.y], cil)) || T.start; o.obj = 40; }
      o.zt = 0; o.ax = o.x; o.ay = o.y;
    }
    if (o.wp && (o.obj <= 0 || Math.hypot(o.wp[0] - o.x, o.wp[1] - o.y) < 15)) o.wp = null;
    const tg = o.wp || cil, up = Math.atan2(-WD[1], -WD[0]);   // up = odkud fouká
    const bt = Math.atan2(tg[1] - o.y, tg[0] - o.x), dif = uhelR(bt - up), K = KRIZ + o.d * 0.3, L = 12 + 3 * Math.hypot(o.vx, o.vy);
    const ok = (k) => { const px = o.x + Math.cos(k) * L, py = o.y + Math.sin(k) * L; return V.inside(px, py) && V.dist(px, py) >= BREH + 4; };
    let k = bt;
    if (o.cas != null) k = up;                             // v cíli: natočí se proti větru a zastaví
    else {
      if (Math.abs(dif) >= K) o.str = 0;                   // přímo
      else { if (!o.str) o.str = dif < 0 ? -1 : 1; k = up + o.str * K; }   // křižování
      if (!ok(k)) {                                        // před břehem: obrat, jinak uhnout (ne do mrtvého úhlu), i po větru
        if (o.str && o.tk <= 0 && ok(up - o.str * K)) { o.str = -o.str; o.tk = 3; k = up + o.str * K; }
        else for (const e of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2]) if (Math.abs(uhelR(k + e - up)) >= K && ok(k + e)) { k += e; break; }
      }
    }
    const a0 = uhel(o.h, WD), cap = 0.8 * B.prevrh / Math.max(windSt, 1e-6);   // pod mez převržení i napříč větru
    const ot = o.cas != null ? 0 : Math.max(0, Math.min(1, cap, optOtez(a0) + o.d * Math.sin(o.t * 0.7 + o.f)));
    o.otez += Math.max(-0.6 * dt, Math.min(0.6 * dt, ot - o.otez));   // otěž stejně rychle jako hráč
    pluj(o, B, WD, windSt, Math.max(-1, Math.min(1, uhelR(k - o.h) * 2)), dt);
    const nx = o.x + o.vx * dt, ny = o.y + o.vy * dt;
    if (V.inside(nx, ny) && V.dist(nx, ny) >= BREH) { o.x = nx; o.y = ny; } else o.vx = o.vy = 0;
    if (o.cas == null && Math.hypot(cil[0] - o.x, cil[1] - o.y) < 10) { o.zs = 0; if (o.i < T.boje.length) o.i++; else o.cas = o.t; }
  };
  // pořadí: v cíli podle času, jinak projeté bójky a vzdálenost k další
  const skore = (o, T) => { if (o.cas != null) return 1e9 - o.cas; const tg = o.i < T.boje.length ? T.boje[o.i] : T.start; return o.i * 1e5 - Math.hypot(tg[0] - o.x, tg[1] - o.y); };
  // ---- hra

  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
  const SIPKY = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
  // pixel art jako mapa: kresbu (souřadnice obrazovky, střed X, Y, poloměr R) převede na mřížku 1 bod = 1 px mapy (sx px
  // obrazovky): plochy bez vyhlazení, barvy na paletu, tmavý obrys; draw(g, k) může vrátit kresbu detailů, která se pak kreslí
  // přesně po bodech (cara: lomená čára po 1 bodu, bez míchání barev). Sprite se pamatuje podle klíče (póza se kvantuje).
  // shortcut: stejná funkce je v ledni_jachta i plachetnice (doplňky si kód nesdílejí); při třetím použití do knihovny
  const PIX = new Map(), barva = (c) => (typeof c === 'string' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c);
  const pixel = (ctx, view, X, Y, R, key, pal, draw) => {
    const k = Math.max(1, view.sx), kk = `${key}|${k.toFixed(3)}`;
    let c = PIX.get(kk);
    if (!c) {
      const n = Math.ceil(2 * R / k) + 2, P = pal.map(barva); c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1 / k, 0, 0, 1 / k, n / 2 - X / k, n / 2 - Y / k); const det = draw(g, k);
      const im = g.getImageData(0, 0, n, n), d = im.data, A = new Uint8Array(n * n);
      for (let i = 0; i < n * n; i++) {
        A[i] = d[i * 4 + 3] >= 110 ? 1 : 0; if (!A[i]) { d[i * 4 + 3] = 0; continue; }
        let b = P[0], bd = 1e9;
        for (const p of P) { const e = (p[0] - d[i * 4]) ** 2 + (p[1] - d[i * 4 + 1]) ** 2 + (p[2] - d[i * 4 + 2]) ** 2; if (e < bd) { bd = e; b = p; } }
        d[i * 4] = b[0]; d[i * 4 + 1] = b[1]; d[i * 4 + 2] = b[2]; d[i * 4 + 3] = 255;
      }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x; if (A[i]) continue;
        if ((x > 0 && A[i - 1]) || (x < n - 1 && A[i + 1]) || (y > 0 && A[i - n]) || (y < n - 1 && A[i + n])) d.set([27, 28, 34, 255], i * 4);
      }
      g.putImageData(im, 0, 0);
      const cara = (pts) => pts.forEach(([c, e], i) => {
        const [a, b] = pts[Math.max(0, i - 1)], m = Math.ceil(Math.hypot(c - a, e - b) / k * 2) || 1;
        for (let j = 0; j <= m; j++) { const fx = Math.floor((a + (c - a) * j / m - X) / k + n / 2), fy = Math.floor((b + (e - b) * j / m - Y) / k + n / 2); g.fillRect(X + (fx - n / 2) * k, Y + (fy - n / 2) * k, k, k); }
      });
      det?.(cara);
      if (PIX.size > 400) PIX.clear();
      PIX.set(kk, c);
    }
    const n = c.width, L = view.ox + Math.round((X - view.ox) / k - n / 2) * k, T = view.oy + Math.round((Y - view.oy) / k - n / 2) * k;   // na mřížku mapy
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(c, Math.round(L), Math.round(T), Math.round(n * k), Math.round(n * k)); ctx.imageSmoothingEnabled = sm;
  };
  const sipka = (dx, dy) => SIPKY[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];   // směr na obrazovce (y dolů)
  const TYPY = Object.keys(LODE), KLIC = 'izomapa-minihra-plachetnice-lode';   // rekordy po lodích jako JSON {typ: s}
  // soupeři: barva plachty (a její stinné strany) a pruhu, dovednost d a fáze chyby otěže f
  const SOUPERI = [{ plachta: '#e0503c', stin: '#b23e2f', pruh: [246, 246, 240], d: 0.03, f: 0 },
    { plachta: '#4a90d9', stin: '#3870ad', pruh: [242, 194, 48], d: 0.07, f: 2.1 },
    { plachta: '#6cc25a', stin: '#4f9a42', pruh: [43, 63, 122], d: 0.12, f: 4.2 }];

  const CIZI = { plachta: '#8a4cc4', stin: '#6c3a9a', pruh: [246, 246, 240] };   // cizí hráč (živí hráči): fialová plachta

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const lode = () => api.getLib('lode');
      const { toImg, gz } = api;
      const zivi = api.getLib('zivi_hraci');                // živí hráči: ostatní návštěvníci vidí loď (bez serveru nic)
      const windOf = (w) => w && Number.isFinite(w.strength) && Number.isFinite(w.dx) && Number.isFinite(w.dy) ? w : null;   // převod větru jako v lode.js
      let WD = [0.7071, -0.7071], windSt = 1, SW = [1, 0];   // SW = vítr na obrazovce (kam fouká)
      const setWind = (w) => { if (!w) return; windSt = w.strength; SW = [w.dx, w.dy]; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l]; };
      const rekordy = () => { try { return JSON.parse(localStorage.getItem(KLIC)) || {}; } catch { return {}; } };
      const rekord = (typ, sec) => {                       // nejkratší čas lodi v s (null = žádný); se sec zapíše, je-li lepší
        const R = rekordy(); if (sec != null && !(R[typ] <= sec)) { R[typ] = Math.round(sec * 10) / 10; try { localStorage.setItem(KLIC, JSON.stringify(R)); } catch {} }
        return R[typ] ?? null;
      };

      let T = null, s = null;                             // trať (jednou) a stav plavby; s = null: výběr lodi
      const NAPOVEDA = '◀ ▶ kormidlo · ▲ ▼ přitáhnout a povolit plachtu · zpomalíš jen povolením nebo proti větru · Esc konec';
      const NAP = 'Otěží (▲ ▼) drž plachtu v zeleném pásmu. Proti větru nepluje, nebrzdí, parníkům se vyhni. Objeď všechny bójky. Esc konec.';
      const VOLBA = 'Vyber loď (1, 2, 3). Esc konec.';
      // soupeři na startovní čáře vedle hráče (kolmo na vítr po 8 m, jen na vodě), stejná loď jako hráč, různě dobří
      const souperi = () => {
        const V = lode().voda, p = [-WD[1], WD[0]], h = Math.atan2(WD[1], WD[0]) + Math.PI / 2, out = [];
        for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
          const x = T.start[0] + p[0] * 8 * k, y = T.start[1] + p[1] * 8 * k, c = SOUPERI[out.length];
          if (V.inside(x, y) && V.dist(x, y) >= BREH) out.push(Object.assign(lod(x, y, h, c.d, c.f), { C: c, brazda: [], hitT: 0 }));
          if (out.length === SOUPERI.length) break;
        }
        return out;
      };
      let posl = '';                                      // poslední dojetý závod do souhrnu
      const novy = (typ) => {
        zivi?.konec();                                    // přeskok na start
        s = { typ, B: LODE[typ], x: T.start[0], y: T.start[1], h: Math.atan2(WD[1], WD[0]) + Math.PI / 2, vx: 0, vy: 0, i: 0, t: 0, pen: 0, otez: 0.5, cil: 0, acc: 0, tr: 0, trO: 0, trT: 0,
          nak: 0, prev: null, hitT: 0, brazda: [], msg: NAPOVEDA, msgT: 5, zoom: false, text: '', best: rekord(typ), ai: souperi() };
        hra.hint(NAP); pultSt = '';
      };
      const volba = () => { s = null; zivi?.konec(); hra.hud('Vyber loď'); hra.hint(VOLBA); pultSt = ''; ukazPult(); };
      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '⛵', nazev: 'Plachetnice', napoveda: NAP,
        klavesy: { left: 'kormidlo', right: 'kormidlo', up: 'přitáhnout plachtu', down: 'povolit plachtu' },
        zebricek: { nizsi: true, fmt, tabulky: Object.entries(LODE).map(([t, l]) => [`plachetnice-${t}`, l.nazev]) },
        popis: () => { const R = rekordy(), r = TYPY.filter((t) => R[t]).map((t) => `${LODE[t].nazev} ${fmt(R[t])}`); return `Závod plachetnic kolem bójek na jezeře, tři lodě na výběr.${r.length ? ` Rekordy: ${r.join(', ')}.` : ''}`; },
        kdy: 'Na jaře, v létě a na podzim ve dne, bez deště, sněhu a mlhy.',
        souhrn: () => posl,
        dostupna: () => { const e = api.getEnvironment(); return e.season !== 'winter' && e.night < 0.3 && !['rain', 'snow', 'fog'].includes(e.weather) && !!lode()?.voda; },
        onStart() {
          posl = '';
          T = T || trat(lode().voda, 4, 40, 220, 20);
          if (!T) { s = null; hra.hud('Na jezeře není místo na trať.'); hra.hint('Jezero je na závod moc malé. Esc konec.'); return; }
          volba();
        },
        onStop() { s = null; zivi?.konec(); },
      });
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoPlachetnice = () => ({ s, T, WD, windSt, novy });   // zkoušení: stav plavby (s jde i měnit)
      const zprava = (m, t = 2.5) => { s.msg = m; s.msgT = t; };
      window.addEventListener('keydown', (e) => {           // výběr lodi klávesami 1–3
        if (!hra.active || s || !T || e.repeat) return;
        const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (i >= 0) novy(TYPY[i]);
      }, true);

      // ovládání jako u lední jachty (shortcut: kopie panelu z ledni_jachta bez brzdy, s výběrem lodi): kormidelní páka, otěž,
      // větrný rukáv a rychloměr; klávesy fungují dál. Každé tlačítko drží jen jeden prst (pointerId).
      const E = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };
      const BOX = 'background:var(--panel,#232d42);border:2px solid var(--edge,#3a4762);box-sizing:border-box';
      const pult = E('div', 'display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;touch-action:none');
      // výběr lodi: tři tlačítka s malým náhledem (bok lodi a plachta), vlastnosti a rekordem
      const vyber = E('div', 'display:flex;flex-wrap:wrap;justify-content:center;gap:8px');
      const nahled = (B) => {
        const c = E('canvas', 'width:72px;height:60px;image-rendering:pixelated'); c.width = 24; c.height = 20; const g = c.getContext('2d');
        const k = Math.min(1, 3.2 / B.delka), w = Math.round(B.delka * 4 * k), x0 = 12 - (w >> 1), top = 20 - Math.round(B.zt * 2.2 * k) - 4;
        g.fillStyle = '#1b1c22'; g.fillRect(x0 - 1, 14, w + 2, 4);
        g.fillStyle = `rgb(${B.trup})`; g.fillRect(x0, 15, w, 2); if (B.bok) { g.fillStyle = '#1b1c22'; g.fillRect(x0, 17, w, 1); }
        const mx = x0 + Math.round(w * 0.55); g.fillStyle = '#9aa0a6'; g.fillRect(mx, top, 1, 14 - top);
        g.fillStyle = B.plachta; for (let y = top + 1; y < 14; y++) { const d = Math.round((y - top) / (14 - top) * Math.min(10, B.L * 3.2 * k)); g.fillRect(mx - d, y, d, 1); }
        g.fillStyle = `rgb(${B.pruh})`; g.fillRect(mx - Math.round((14 - top) * 0.3), Math.round((top + 14) / 2), 2, 1);
        return c;
      };
      const volTl = TYPY.map((t, i) => {
        const B = LODE[t], b = E('button', 'display:grid;justify-items:center;gap:2px;width:112px;min-height:0;padding:6px 4px;font-size:.66rem;line-height:1.15;white-space:normal');
        b.type = 'button'; b.className = 'px-btn'; b.title = `${B.nazev}: ${B.popis} (klávesa ${i + 1})`;
        b.append(nahled(B), E('b', 'font-size:.78rem', `${i + 1} ${B.nazev}`), E('span', '', B.popis), E('span', 'color:var(--muted,#a9b3c4)'));
        b.addEventListener('click', () => { if (T) novy(t); });
        vyber.append(b); return b;
      });
      const vit = E('div', `display:grid;justify-items:center;gap:1px;padding:3px 4px;${BOX};width:72px;font-size:.64rem;line-height:1.1;text-align:center`);
      vit.title = 'Větrný rukáv: míří, kam vítr fouká (jako na mapě), za slabého větru visí; pod ním plachta';
      const RUKAV = [[0, 6, 5.2, '#d8352a'], [6, 12, 4.4, '#f2f0ea'], [12, 18, 3.6, '#d8352a'], [18, 23, 2.8, '#f2f0ea']]
        .map(([a, b, h, c]) => `<path d="M${a} ${-h - 0.8}L${b} ${-h}L${b} ${h}L${a} ${h + 0.8}Z" fill="${c}" stroke="#1b1c22" stroke-width="1"/>`).join('');
      vit.innerHTML = '<svg viewBox="-25 -25 50 50" width="56" height="56" aria-hidden="true" shape-rendering="crispEdges">'
        + `<path d="M-1.5 0h3v24h-3z" fill="#c8ccd0" stroke="#1b1c22" stroke-width="1"/><g>${RUKAV}</g><circle r="2.2" fill="#d4a64a" stroke="#1b1c22"/></svg><b style="font-weight:500"></b><span></span>`;
      const vitG = vit.querySelector('g'), vitV = vit.querySelector('b'), vitT = vit.lastChild;
      const paka = E('div', `position:relative;width:112px;height:46px;${BOX};cursor:pointer;touch-action:none`);
      paka.title = 'Kormidelní páka: táhni nebo drž levou či pravou půlku (←→)'; paka.setAttribute('role', 'group'); paka.setAttribute('aria-label', 'Kormidelní páka');
      paka.append(E('span', 'position:absolute;left:6px;top:13px;color:var(--muted,#a9b3c4);font-size:.8rem', '◀'), E('span', 'position:absolute;right:6px;top:13px;color:var(--muted,#a9b3c4);font-size:.8rem', '▶'),
        E('span', 'position:absolute;left:50%;top:6px;bottom:6px;width:2px;margin-left:-1px;background:#3a4762'));
      const knob = E('div', 'position:absolute;left:50%;top:4px;width:12px;height:34px;margin-left:-6px;background:#8a5a2b;border:2px solid #d4a64a;box-sizing:border-box;transition:transform .1s');
      paka.append(knob);
      let pId = null, pStr = null;
      const pakaStrana = (st) => { if (st !== pStr) { if (pStr) hra.drz(pStr, false); if (st) hra.drz(st, true); pStr = st; } };
      const pakaX = (e) => { const r = paka.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2; pakaStrana(x < -8 ? 'left' : x > 8 ? 'right' : null); };
      paka.addEventListener('pointerdown', (e) => { e.preventDefault(); if (pId !== null) return; pId = e.pointerId; try { paka.setPointerCapture(pId); } catch {} pakaX(e); });
      paka.addEventListener('pointermove', (e) => { if (e.pointerId === pId) pakaX(e); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) paka.addEventListener(ev, (e) => { if (e.pointerId === pId) { pId = null; pakaStrana(null); } });
      const tlac = (txt, k, title) => {
        const b = E('button', 'min-height:0;height:40px;padding:0 8px;font-size:.74rem;touch-action:none;white-space:nowrap', txt); b.type = 'button'; b.className = 'px-btn'; b.title = title;
        let id = null;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; hra.drz(k, true); try { b.setPointerCapture(id); } catch {} });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { if (e.pointerId === id) { id = null; hra.drz(k, false); } });
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        return b;
      };
      const prit = tlac('⛵ Přitáhnout', 'up', 'Otěž: drž = přitahuje plachtu (↑)'), povol = tlac('Povolit ⛵', 'down', 'Otěž: drž = povoluje plachtu (↓)');
      const lis = E('div', `position:relative;width:56px;height:14px;${BOX}`), zona = E('div', 'position:absolute;top:0;bottom:0;background:#3aa86b'), znac = E('div', 'position:absolute;top:-4px;bottom:-4px;width:4px;margin-left:-2px;background:#f2f0ea;border:1px solid #1b1c22');
      lis.title = 'Otěž: vlevo přitažená, vpravo povolená; drž ji v zeleném'; lis.append(zona, znac);
      const jina = E('button', 'min-height:0;height:30px;padding:0 8px;font-size:.7rem', '↺ Jiná loď'); jina.type = 'button'; jina.className = 'px-btn';
      jina.addEventListener('click', () => { if (T) volba(); });
      const tl = E('div', 'display:grid;gap:6px;justify-items:center'), ot = E('div', 'display:flex;align-items:center;gap:6px'); ot.append(prit, lis, povol); tl.append(ot, jina);
      const rych = E('div', `display:grid;justify-items:center;gap:3px;padding:4px 6px;${BOX};width:96px;font-size:.7rem`);
      rych.innerHTML = '<div><b style="font-size:1rem;font-weight:600">0</b> km/h <span style="display:inline-block;width:1em;font-weight:700"></span></div>';
      const rychB = E('div', 'position:relative;width:84px;height:8px;background:#141a28;border:1px solid #3a4762'), rychF = E('div', 'position:absolute;left:0;top:0;bottom:0;background:#d4a64a'), rychC = E('div', 'position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:rgba(255,255,255,.55)');
      rychB.append(rychF, rychC); rych.append(rychB); rych.title = 'Rychlost; světlá značka = kam ji žene plachta a kurz; ▲ zrychluje, ▼ zpomaluje';
      const rychN = rych.querySelector('b'), rychT = rych.querySelector('span');
      pult.className = 'pj-pult'; vit.classList.add('pj-vit'); paka.classList.add('pj-paka'); rych.classList.add('pj-rych'); tl.classList.add('pj-tl'); ot.classList.add('pj-ot'); lis.classList.add('pj-lis');
      prit.classList.add('pj-b', 'pj-prit'); povol.classList.add('pj-b', 'pj-povol'); jina.classList.add('pj-b', 'pj-dalsi'); vyber.classList.add('pj-vyber');
      const pjCss = document.createElement('style'); pjCss.textContent = `@media (max-width:640px){
.pj-pult{display:grid!important;grid-template-columns:repeat(24,minmax(0,1fr));gap:6px!important;align-items:stretch!important}
.pj-vit{grid-column:span 8;width:auto!important;padding:2px!important}.pj-vit svg{width:40px;height:40px}
.pj-paka{grid-column:span 9;width:auto!important;height:auto!important;min-height:64px}
.pj-rych{grid-column:span 7;width:auto!important}.pj-rych>div:last-child{width:auto!important;justify-self:stretch}
.pj-tl,.pj-ot{display:contents!important}.pj-tl[hidden],.pj-ot[hidden]{display:none!important}
.pj-pult .px-btn.pj-b{height:48px!important;min-width:44px;padding:0 4px!important}
.pj-prit,.pj-povol{grid-column:span 7}.pj-lis{grid-column:span 4;width:auto!important;align-self:center}.pj-dalsi{grid-column:span 6}
.pj-vyber{grid-column:1/-1}.pj-znovu{grid-column:1/-1}
}`; pult.append(pjCss);   // telefon: dvě řady, tlačítka aspoň 44 px (inline styly přebíjí !important)
      pult.append(vyber, vit, paka, rych, tl); hra.ovladani(pult);
      if (pult.lastChild.classList.contains('minihra-kl')) pult.lastChild.style.cssText = 'flex-basis:100%;grid-auto-flow:column;justify-content:center;gap:14px;padding:0';   // popisky kláves jedním řádkem (na mobilu je CSS skryje)
      let pultSt = '';
      const ukazPult = () => {                            // DOM jen při změně (volá se každý snímek)
        if (!s) {
          if (pultSt === 'volba') return; pultSt = 'volba';
          vyber.hidden = false; vit.hidden = paka.hidden = tl.hidden = rych.hidden = true;
          const R = rekordy(); volTl.forEach((b, i) => { b.lastChild.textContent = R[TYPY[i]] ? `rekord ${fmt(R[TYPY[i]])}` : 'bez rekordu'; });
          return;
        }
        const k = hra.keys, l = k.left && !k.right, r = k.right && !k.left, a = uhel(s.h, WD);
        const f = Math.min(1, Math.max(0.3, windSt / 1.6)), sl = Math.hypot(SW[0], SW[1]) || 1, vx = f * SW[0] / sl, vy = f * SW[1] / sl + (1 - f);
        const rot = Math.round(Math.atan2(vy, vx) * 18 / Math.PI) * 10, sc = (0.5 + 0.5 * f).toFixed(1), ms = (windSt * 3).toFixed(1).replace('.', ',');
        const opt = optOtez(a), o = s.otez, pl = s.prev ? 'převržená' : a < NOGO ? 'mrtvý úhel' : o < opt - 0.1 ? 'přitáhni' : o > opt + 0.1 ? 'povol' : 'dobře';
        const zo = Math.round((1 - opt) * 50) * 2, oz = Math.round((1 - o) * 50) * 2;
        const vm = Math.min(9, 2.5 + 2.8 * windSt) * s.B.v * (s.B.dosah || 1), sp = Math.hypot(s.vx, s.vy), km = Math.round(sp * 3.6), rf = Math.round(Math.min(1, sp / vm) * 50) * 2, rc = Math.round(Math.min(1, s.cil / vm) * 50) * 2;
        const st = `${l}${r}${k.up}${k.down}${rot}${sc}${ms}${pl}${zo}${oz}${km}|${rf}|${rc}|${s.tr}`;
        if (st === pultSt) return; pultSt = st;
        vyber.hidden = true; vit.hidden = paka.hidden = tl.hidden = rych.hidden = false;
        rychN.textContent = km; rychF.style.width = `${rf}%`; rychC.style.left = `${rc}%`;
        rychT.textContent = s.tr > 0 ? '▲' : s.tr < 0 ? '▼' : ''; rychT.style.color = s.tr > 0 ? '#5fd38d' : '#ff6a5a';
        knob.style.transform = `translateX(${l ? -36 : r ? 36 : 0}px)`;
        prit.style.background = k.up ? 'var(--tile,#c9583b)' : ''; povol.style.background = k.down ? 'var(--tile,#c9583b)' : '';
        zona.style.left = `${Math.max(0, zo - 10)}%`; zona.style.width = `${Math.min(100, zo + 10) - Math.max(0, zo - 10)}%`; znac.style.left = `${oz}%`;
        vitG.setAttribute('transform', `rotate(${rot}) scale(${sc} 1)`); vitV.textContent = `vítr ${ms} m/s`;
        vitT.textContent = `plachta: ${pl}`; vitT.style.color = pl === 'mrtvý úhel' || pl === 'převržená' ? '#ff8a6a' : '';
      };

      function krok(dt, now) {
        const V = lode().voda, k = hra.keys, B = s.B;
        s.otez = Math.min(1, Math.max(0, s.otez + ((k.up ? 1 : 0) - (k.down ? 1 : 0)) * 0.6 * dt));
        s.t += dt; s.msgT -= dt;
        const sp = Math.hypot(s.vx, s.vy);
        if (s.prev) {                                         // převržená: stojí; povolit plachtu (otěž pod 0,3) a 2 s vydržet = narovná se
          s.vx *= Math.exp(-2 * dt); s.vy *= Math.exp(-2 * dt); s.cil = 0; s.tr = 0;
          s.prev.t = s.otez < 0.3 ? s.prev.t + dt : 0;
          if (s.prev.t > 2) { s.prev = null; s.nak = 0; zprava('Narovnáno, pluj dál!', 1.5); }
          return;
        }
        const [a, cil] = pluj(s, B, WD, windSt, (k.left ? 1 : 0) - (k.right ? 1 : 0), dt);   // stejná plavba jako soupeři
        const n = naklon(windSt, a, s.otez);                   // náklon: chvíli přes mez = převrhne se
        s.nak = n > B.prevrh ? s.nak + dt : Math.max(0, s.nak - dt);
        if (s.nak > 1.2) { s.prev = { t: 0 }; s.vx = s.vy = 0; zprava('Převrhl ses! Povol plachtu (↓) a chvíli vydrž.', 4); return; }
        if (n > 0.85 * B.prevrh) zprava('Velký náklon! Povol plachtu.', 0.5);
        // vyhlazené zrychlení (~0,5 s) a trend s hysterezí; hláška jen když nový trend vydrží přes 1 s
        const sp2 = Math.hypot(s.vx, s.vy); s.cil = cil; s.acc += ((sp2 - sp) / Math.max(dt, 1e-3) - s.acc) * Math.min(1, dt * 2);
        s.tr = s.acc > 0.15 ? 1 : s.acc < -0.15 ? -1 : Math.abs(s.acc) < 0.05 ? 0 : s.tr;   // na vodě je všechno pomalejší než na ledu
        if (s.tr && s.tr !== s.trO) { s.trT += dt; if (s.trT > 1) { s.trO = s.tr; s.trT = 0; if (s.tr > 0) zprava('Zrychluješ', 1.2); else if (sp2 > 0.5) zprava('Zpomaluješ – uprav plachtu', 1.5); } } else { s.trT = 0; if (!s.tr) s.trO = 0; }
        const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
        if (!V.inside(nx, ny) || V.dist(nx, ny) < 3) {        // břeh: stop
          if (sp > 0.8) zprava('Najel jsi na břeh! Otoč se na vodu.');
          s.vx = s.vy = 0;
        } else {
          const d = Math.hypot(nx - s.x, ny - s.y); s.x = nx; s.y = ny; stopa(s, d, now, 120);
        }
        for (const p of lode().parniky) {                      // parník: obdélník podél jeho směru; srážka +10 s a odraz
          const dx = s.x - p.x, dy = s.y - p.y, al = dx * Math.cos(p.h) + dy * Math.sin(p.h), ac = -dx * Math.sin(p.h) + dy * Math.cos(p.h);
          if (now < s.hitT || Math.abs(al) > (p.len || 20) / 2 + B.delka / 2 || Math.abs(ac) > 3.5 + B.sirka + (B.bok || 0)) continue;
          s.hitT = now + 3000; s.pen += 10; s.vx = -s.vx * 0.3; s.vy = -s.vy * 0.3; zprava('Srážka s parníkem! +10 s', 2);
        }
        const tg = s.i < T.boje.length ? T.boje[s.i] : T.start;
        if (Math.hypot(tg[0] - s.x, tg[1] - s.y) < 10) {
          if (s.i < T.boje.length) { s.i++; zprava(`Bójka ${s.i} ✓`, 1.5); } else {
            const cas = s.t + s.pen, b = s.best, m = 1 + s.ai.filter((o) => o.cas != null && o.cas < cas).length, n = s.ai.length + 1; s.best = rekord(s.typ, cas); hra.vysledek(Math.round(cas * 10) / 10, { tabulka: `plachetnice-${s.typ}`, nadpis: s.B.nazev });
            zprava(`Cíl ${fmt(cas)} · ${m}. z ${n}${b === null || cas < b ? ` · nový rekord (${s.B.nazev})!` : ''}`, 4);
            posl = `${s.B.nazev} ${fmt(cas)}, ${m}. místo z ${n}.`;
            s.i = 0; s.t = 0; s.pen = 0; s.ai = souperi();         // nové kolo: soupeři zpět na start
          }
        }
      }

      // stopa pro brázdu: bod po každém ujetém metru (n = nejvýš bodů)
      const stopa = (o, d, now, n) => { o.dd = (o.dd || 0) + d; if (o.dd > 1) { o.dd = 0; o.brazda.push([o.x, o.y, o.h, now, Math.hypot(o.vx, o.vy), o.tr || 0]); if (o.brazda.length > n) o.brazda.shift(); } };
      function krokAI(dt, now) {                            // soupeři (jen během plavby) a srážka s hráčem: oba se odrazí, bez trestu (ne hned po startu)
        const V = lode().voda, B = s.B;
        for (const o of s.ai) {
          const x = o.x, y = o.y; aiKrok(o, B, WD, windSt, V, T, dt); stopa(o, Math.hypot(o.x - x, o.y - y), now, 40);
          if (now < o.hitT || o.t < 3 || Math.hypot(s.x - o.x, s.y - o.y) > B.delka * 0.6 + 2 * (B.sirka + (B.bok || 0))) continue;
          o.hitT = now + 1500; for (const q of [s, o]) { q.vx *= -0.3; q.vy *= -0.3; } zprava('Srážka se soupeřem!', 1.5);
        }
      }

      // loď jako pixel art (sprite podle kvantované pózy): trup (u katamaránu dva a trampolína), jachtař na návětrné straně,
      // plachta podle otěže jako u lední jachty; náklon na závětří podle větru, převržená leží plachtou na hladině.
      // C = barvy {plachta, stin, pruh}; soupeři (hrubo) mají hrubší otěž a netřepotají (méně spritů v mezipaměti)
      const kresliLod = (ctx, view, lo, typ, C, hrubo) => {
        const { sx, ox, oy } = view, now = view.now, kp = Math.max(1, sx), sn = (v, o) => Math.round(o + Math.round((v - o) / kp) * kp);
        const B = LODE[typ], a = uhel(lo.h, WD), sd = Math.cos(lo.h) * -WD[1] + Math.sin(lo.h) * WD[0] < 0 ? 1 : -1, g0 = gz(lo.x, lo.y);
        const hi = ((Math.round(lo.h / (Math.PI / 16)) % 32) + 32) % 32, hq = hi * Math.PI / 16, hx = Math.cos(hq), hy = Math.sin(hq);   // 32 směrů
        const fq = Math.round((lo.prev ? 1.45 : Math.min(0.35, naklon(windSt, a, lo.otez) / (Number.isFinite(B.prevrh) ? B.prevrh : 2) * 0.3)) * 20), fi = fq / 20;
        const oq = Math.round(lo.otez * (hrubo ? 6 : 12)), o = oq / (hrubo ? 6 : 12), tq = lo.prev ? 0 : Math.round((a < NOGO ? 1 : Math.min(1, Math.max(0, (Math.abs(lo.otez - optOtez(a)) - 0.15) / 0.25))) * 4), tre = tq / 4;
        const fr = tq && !hrubo ? Math.floor(now / 110) % 3 : 0, tt = fr * 0.4;   // třepotání: 3 snímky
        const PJ = (p, b, z) => { const q = toImg(lo.x + hx * p - hy * b, lo.y + hy * p + hx * b, g0 + z); return [ox + q[0] * sx, oy + q[1] * sx]; };   // p podél trupu, b napříč
        const PH = (p, b, z) => PJ(p, b * Math.cos(fi) + sd * z * Math.sin(fi), Math.max(0.05, z * Math.cos(fi) - sd * b * Math.sin(fi)));   // náklon kolem kýlu
        const [X0, Y0] = PJ(0, 0, 0), dl = (q) => Math.hypot(q[0] - X0, q[1] - Y0), R = (B.zt + B.delka / 2 + 1) * Math.max(dl(PJ(0, 0, 1)), dl(PJ(1, 0, 0)), dl(PJ(0, 1, 0)));
        if (X0 < -R || Y0 < -R || X0 > view.cw + R || Y0 > view.ch + R) return;   // mimo obrazovku
        const v = Math.hypot(lo.vx, lo.vy), trupy = B.bok ? [-B.bok, B.bok] : [0];
        if (!(lo.tr < 0) && v > 0.6) {                      // příďová vlna: dvě řady bílých čtverečků u přídě podle rychlosti
          ctx.fillStyle = '#f4fbff'; ctx.globalAlpha = Math.min(0.9, v / 4); const q = Math.round(kp);
          for (const b0 of trupy) for (const k of [-1, 1]) for (let i = 0; i <= 3; i++) { const [X, Y] = PJ(B.delka / 2 - (0.6 + v * 0.15) * i / 3, b0 + k * (0.4 + v * 0.12) * i / 3, 0); ctx.fillRect(sn(X, ox), sn(Y, oy), q, q); }
          ctx.globalAlpha = 1;
        }
        const cT = `rgb(${B.trup})`, cS = `rgb(${B.trup.map((c) => Math.round(c * 0.55))})`;
        pixel(ctx, view, X0, Y0, R, `${typ}|${C.plachta}|${hi}|${fq}|${oq}|${tq}|${fr}|${sd}`, [C.plachta, C.stin, '#dcdcd4', B.trup, B.trup.map((c) => Math.round(c * 0.55)), C.pruh, '#9aa0a6', '#1b1c22', '#d8352a', '#e8b894', '#2b2f38'], (ctx, k) => {
          const tvar = (b0) => {                            // obrys trupu: Optimist hranatý, ostatní se špičatou přídí
            const d = B.delka / 2, w = B.sirka, pr = B === LODE.optimist ? [[-d, w * 0.9], [d * 0.5, w], [d, w * 0.7]] : [[-d, w * 0.85], [0, w], [d * 0.6, w * 0.6], [d, 0]];
            return [...pr.map(([p, ww]) => [p, b0 + ww]), ...pr.slice().reverse().map(([p, ww]) => [p, b0 - ww])];
          };
          const hb = 0.35, plocha = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fill(); };
          for (const b0 of trupy) { const t = tvar(b0); plocha(t.map(([p, b]) => PH(p, b, 0)), cS); plocha(t.map(([p, b]) => PH(p, b, hb)), cT); }
          if (B.bok) plocha([[-1.6, -B.bok], [0.8, -B.bok], [0.8, B.bok], [-1.6, B.bok]].map(([p, b]) => PH(p, b, hb)), '#2b2f38');   // trampolína
          { const [X, Y] = PH(-B.delka * 0.3, lo.prev ? 0 : -sd * (B.sirka + (B.bok || 0)) * 0.8, hb + 0.2);   // jachtař: červená vesta a hlava, 2 × 3 body
            ctx.fillStyle = '#d8352a'; ctx.fillRect(X - k, Y - 2 * k, 2 * k, 2 * k); ctx.fillStyle = '#e8b894'; ctx.fillRect(X - k, Y - 3 * k, 2 * k, k); }
          const be = (10 + 65 * (1 - o)) * Math.PI / 180, cb = Math.cos(be), sb = Math.sin(be);
          const dep = (0.1 + 0.45 * (1 - o)) * (1 - 0.7 * tre) * B.L / 3, na = sb, nb = sd * cb, L = B.L, zf = hb + 0.5, zt = B.zt, M = B.M;
          const bod = (bu, v, d) => { const w = d * dep + tre * 0.2 * Math.sin(tt * 26 + v * 11) * v; return PH(M - L * cb * bu + na * w, sd * L * sb * bu + nb * w, zf + (zt - zf) * v); };
          const N = 8, obr = [];
          for (let i = 0; i <= N; i++) obr.push(bod(i / N, 0, Math.sin(Math.PI * i / N)));
          for (let i = 1; i <= N; i++) { const v = i / N; obr.push(bod(1 - v, v, 0.8 * Math.sin(Math.PI * v))); }
          const pl = obr.reduce((s, p, i) => { const q = obr[(i + 1) % obr.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);   // vidíme stinnou stranu plachty?
          plocha(obr, tre > 0.5 ? '#dcdcd4' : pl * sd < 0 ? C.stin : C.plachta);
          return (cara) => {                              // stěžeň, pruh vydutí a ráhno po bodech přes plachtu
            ctx.fillStyle = '#9aa0a6'; cara([PH(M, 0, hb), PH(M, 0, zt + 0.2)]);
            ctx.fillStyle = `rgb(${C.pruh})`; cara(Array.from({ length: N + 1 }, (_, i) => bod(0.5 * i / N, 0.45, 1.6 * Math.sin(Math.PI * i / N) * 0.55)));
            ctx.fillStyle = '#1b1c22'; cara([PH(M, 0, zf), bod(1, 0, 0)]);
          };
        });
      };
      // cizí plachetnice (živí hráči): stejná loď ve fialové, otěž a náklon podle zprávy
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        setWind(windOf(view.wind));
        const typ = LODE[h.extra?.t] ? h.extra.t : 'optimist', e = h.extra || {};
        const lo = { x: h.x, y: h.y, h: Number.isFinite(e.h) ? e.h : h.smer, vx: Math.cos(h.smer) * h.v, vy: Math.sin(h.smer) * h.v, otez: Number.isFinite(e.o) ? e.o : 0.5, prev: e.p ? { t: 0 } : null, tr: 0 };
        kresliLod(ctx, view, lo, typ, CIZI, true);
        return LODE[typ].zt + 1;
      });

      api.onFrame((ctx, view) => {
        if (!hra.active || !T) return;
        const dt = Math.min(0.1, view.dt || 0), now = view.now, { sx, ox, oy } = view;
        setWind(windOf(view.wind));
        if (s) {
          krok(dt, now); krokAI(dt, now);
          const v = Math.hypot(s.vx, s.vy);
          zivi?.posli({ hra: ID, x: s.x, y: s.y, smer: v > 0.3 ? Math.atan2(s.vy, s.vx) : s.h, v, extra: { t: s.typ, h: Math.round(s.h * 5) / 5, o: Math.round(s.otez * 4) / 4, p: s.prev ? 1 : 0 } });
        }
        const ja = s || { x: T.start[0], y: T.start[1], vx: 0, vy: 0 };   // při výběru lodi kamera na startu
        if (s && !s.zoom) { s.zoom = true; const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y)); api.panTo(ix, iy, Math.max(api.getView().zoom, api.getView().zoom * 2 / sx), false); }   // na startu přiblížit
        const panT = Math.min(view.ch, (pult.closest('.minihra-panel') || pult.parentElement).getBoundingClientRect().top), [kx, ky] = toImg(ja.x + ja.vx * 2, ja.y + ja.vy * 2, gz(ja.x, ja.y));
        api.panTo(kx, ky + (view.ch - panT) / 2 / sx, undefined, false);   // loď uprostřed místa nad panelem hry
        const scr = (x, y, z = 0) => { const p = toImg(x, y, gz(x, y) + z); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx)]; };
        const u = Math.max(1, Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * sx);   // 10 cm v px obrazovky
        const lomena = (pts) => pts.forEach(([x, y], k) => { const [X, Y] = scr(x, y); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });

        // brázda: dvě rozbíhavé bílé vlny za lodí (víc a déle s rychlostí, při zrychlování jasnější), mizí za 6 s; čtverečky na mřížce mapy
        const kp = Math.max(1, sx), sn = (v, o) => Math.round(o + Math.round((v - o) / kp) * kp);
        if (s) {
          ctx.fillStyle = '#f4fbff'; const q = Math.round(kp), bw = s.B.bok || 0;
          for (const lo of [s, ...s.ai]) for (const [x, y, h, t, v, tr] of lo.brazda) {   // hráč i soupeři (ti mají kratší)
            const age = (now - t) / 1000, al = Math.min(0.7, v / 4) * (1 - age / 6) * (tr > 0 ? 1.25 : 1); if (al <= 0.03) continue;
            ctx.globalAlpha = Math.min(0.9, al); const sp = bw + 0.4 + age * (0.3 + 0.25 * v);
            for (const sd of [-1, 1]) { const [X, Y] = scr(x - Math.cos(h) * s.B.delka / 2 - Math.sin(h) * sp * sd, y - Math.sin(h) * s.B.delka / 2 + Math.cos(h) * sp * sd); ctx.fillRect(sn(X, ox), sn(Y, oy), q * 2, q); }
          }
          ctx.globalAlpha = 1;
        }

        // trasa: slabá přerušovaná čára od lodi přes zbývající bójky do cíle
        const fu = Math.max(2, u * 1.5), ii = s ? s.i : 0;
        ctx.save(); ctx.setLineDash([Math.round(3 * fu), Math.round(3 * fu)]); ctx.lineWidth = Math.max(1.5, fu * 0.75); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath();
        lomena([[ja.x, ja.y], ...T.boje.slice(ii), T.start]); ctx.stroke(); ctx.restore();

        // bójky na hladině: kulatá oranžová s bílým pruhem, houpe se; další na řadě žlutá s číslem a kruhem, projeté šedé
        const blik = Math.floor(now / 400) % 2;
        const kruh = ([x, y]) => {
          ctx.strokeStyle = blik ? 'rgba(255,210,58,0.9)' : 'rgba(240,122,30,0.7)'; ctx.lineWidth = Math.max(1, Math.round(u * 2)); ctx.beginPath();
          lomena(Array.from({ length: 25 }, (_, k) => [x + Math.cos(k * Math.PI / 12) * 10, y + Math.sin(k * Math.PI / 12) * 10])); ctx.stroke();
        };
        const bojka = (x, y, c, i) => {
          const [X, Y0] = scr(x, y), Y = Math.round(Y0 + Math.sin(now / 500 + i) * fu * 0.6), r = Math.round(fu * 3);
          ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(X - r - 2, Y0 + 1, 2 * r + 4, Math.max(2, fu * 0.7));   // vlnka u hladiny
          const q = Math.max(1, Math.round(fu * 0.5)), n = Math.round(r / q);   // koule po čtverečcích (pixel art), s tmavým obrysem
          for (const [cc, e] of [['#1b1c22', 1], [c, 0]]) { ctx.fillStyle = cc; for (let j = -n - e; j < n + e; j++) { const w = Math.round(Math.sqrt((n + e) ** 2 - (j + 0.5) ** 2)); ctx.fillRect(X - w * q, Y - n * q + j * q, 2 * w * q, q); } }
          ctx.fillStyle = '#f2f0ea'; ctx.fillRect(X - r, Y - r - Math.round(fu * 0.5), 2 * r, Math.max(2, Math.round(fu)));
          return [X, Y - 2 * r];
        };
        if (ii >= T.boje.length) kruh(T.start);
        T.boje.forEach((p, i) => {
          const dal = i === ii; if (dal) kruh(p);
          ctx.globalAlpha = i < ii ? 0.5 : 1;
          const [X, Y] = bojka(p[0], p[1], i < ii ? '#8d9399' : dal ? (blik ? '#ffe45a' : '#ffc21a') : '#ff5a1f', i);
          ctx.globalAlpha = 1;
          if (dal) {
            const fs = Math.max(14, Math.round(fu * 7)), ty = Math.round(Y - fu * 3);
            ctx.font = `bold ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#ffe45a';
            ctx.strokeText(String(i + 1), X, ty); ctx.fillText(String(i + 1), X, ty);
          }
        });
        {                                                     // start a cíl: bílá bójka s šachovnicovým praporkem
          const [X, Y] = bojka(T.start[0], T.start[1], '#f2f0ea', 9), w = Math.max(2, Math.round(fu * 0.8)), hh = Math.round(fu * 10), po = SW[0] < 0 ? -1 : 1;
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - w / 2, Y - hh, w, hh);
          const pw = Math.round(fu * 6) * po, ph = Math.round(fu * 4), x0 = X + po * w / 2;
          ctx.fillRect(Math.min(x0, x0 + pw) - 1, Y - hh - 1, Math.abs(pw) + 2, ph + 2);
          for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { ctx.fillStyle = (a + b) % 2 ? '#1b1c22' : '#f2f0ea'; ctx.fillRect(Math.round(x0 + a * pw / 4 + (po < 0 ? pw / 4 : 0)), Y - hh + Math.round(b * ph / 2), Math.ceil(Math.abs(pw) / 4), Math.ceil(ph / 2)); }
        }

        if (s) {
          for (const o of s.ai) kresliLod(ctx, view, o, s.typ, o.C, true);
          kresliLod(ctx, view, s, s.typ, { plachta: s.B.plachta, stin: s.B.plachta === '#f6f6f0' ? '#d9dad3' : '#d8a92a', pruh: s.B.pruh }, false);
        }

        // šipka na okraji obrazovky k další bójce (nebo cíli), když není vidět
        const tg = ii < T.boje.length ? T.boje[ii] : T.start, [TX, TY] = scr(tg[0], tg[1]), cw = view.cw, MG = 40;
        if (s && (TX < 0 || TY < 0 || TX > cw || TY > panT)) {
          const ch = panT - 10, cx = cw / 2, cy = ch / 2;
          const dx = TX - cx, dy = TY - cy, k = Math.min((cx - MG) / Math.abs(dx || 1e-6), (cy - MG) / Math.abs(dy || 1e-6));
          const X = Math.round(cx + dx * k), Y = Math.round(cy + dy * k), an = Math.atan2(dy, dx);
          ctx.save(); ctx.translate(X, Y); ctx.rotate(an);
          ctx.fillStyle = '#ffd23a'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          const lx = Math.round(X - Math.cos(an) * 30), ly = Math.round(Y - Math.sin(an) * 22 + 4);
          ctx.font = 'bold 13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#ffe45a';
          const lt = `${ii < T.boje.length ? ii + 1 : 'cíl'} · ${Math.round(Math.hypot(tg[0] - ja.x, tg[1] - ja.y))} m`;
          ctx.strokeText(lt, lx, ly); ctx.fillText(lt, lx, ly);
        }

        ukazPult();
        if (!s) return;
        const a = toImg(s.x, s.y, 0), b = toImg(tg[0], tg[1], 0), best = s.best;
        const text = s.msgT > 0 ? s.msg
          : `${s.B.nazev} · ${1 + s.ai.filter((o) => skore(o, T) > skore(s, T)).length}./${s.ai.length + 1}. · ${s.i < T.boje.length ? `Bójka ${s.i + 1}/${T.boje.length}` : 'Do cíle'} ${sipka(b[0] - a[0], b[1] - a[1])} · ${fmt(s.t + s.pen)}${s.pen ? ` (+${s.pen} s)` : ''}`
            + `${best !== null ? ` · rekord ${fmt(best)}` : ''}`;
        if (text !== s.text) { s.text = text; hra.hud(text); }
      }, { layer: 'world', priority: -1 });
    },
  });
})();
