// Minihra „Rybaření“ (ilustrační): hráč stojí na místě na břehu nejblíž středu obrazovky (místa spočítá overlay_hook.py
// převzetím hooku doplňku rybari), šipkami míří a volí délku nahození (5–25 m, ne na souš), mezerníkem nahodí. Po 2–12 s
// (ráno, večer a na podzim berou víc) ryba 1–2,5 s okusuje (splávek cuká, zaseknutí teď ji vyleká), pak se splávek ponoří a nad ním
// je „!“: do 1,5 s mezerník = záběr, pak zdolávání (drží-li mezerník
// nebo nahoru, navíjí, ale napětí vlasce roste; přetažený vlasec praskne, povolený nechá rybu utéct). V zimě (jezero zamrzlé)
// stojí na ledu kus od břehu a spouští nástrahu do díry. Úlovek, součet a rekord nejtěžší ryby v panelu (knihovna minihra).
// Mimo zimu berou ryby hlavně u hejn (3–5 na jezeře, nová každých 30 min podle hodin, zblízka je prozradí šplouchnutí a kruhy);
// jinde je záběr asi desetkrát vzácnější. Přepínač Břeh / Loďka: na loďce hráč vesluje (←→ zatáčí, ↑↓ vpřed a zpět), mezerník
// zakotví a z kotvy se nahazuje jako z břehu; tlačítko Vyplout (nebo ←→ po konci kola) vesluje dál.
(() => {
  const ID = 'rybareni';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-rybareni.mjs ji vyřízne odsud po další oddíl)
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const SEZ = { spring: 0, summer: 1, autumn: 2, winter: 3 };
  // druh, četnost [jaro, léto, podzim, zima], kg od–do, délka ~ (kg / k)^(1/3) dm, barva hřbetu, boku, ploutví; jinak = vtip (bota, leknín)
  const RYBY = [
    ['Kapr', [5, 7, 5, 0.5], 1, 10, 0.018, '#7a5a26', '#c09a48', '#8a5a2a'],
    ['Štika', [1.2, 0.8, 1.6, 0.9], 1, 9, 0.006, '#4a5a26', '#8a9a4a', '#a0703a'],
    ['Candát', [0.8, 0.8, 1.2, 0.8], 0.8, 6, 0.008, '#5a6a5a', '#a8b4a0', '#7a8a7a'],
    ['Okoun', [4, 4, 5, 7], 0.1, 0.9, 0.014, '#4a6a2a', '#9aaa4a', '#d0503a'],
    ['Lín', [2, 3, 1, 0], 0.3, 2.5, 0.015, '#3a4a1a', '#7a8a3a', '#4a5a2a'],
    ['Plotice', [6, 6, 6, 6], 0.05, 0.45, 0.012, '#5a6a7a', '#d0d8de', '#c8483a'],
    ['Cejn', [4, 5, 4, 2], 0.4, 3.5, 0.016, '#6a6a5a', '#c8c2a2', '#8a8a7a'],
    ['Úhoř', [0.5, 1, 0.5, 0], 0.4, 2.5, 0.002, '#3a3a2a', '#6a6a4a', '#3a3a2a'],
    ['Stará bota', [0.4, 0.4, 0.4, 0.3], 0.6, 1.2, 0, 'bota'],
    ['Leknín', [0.3, 0.6, 0.2, 0], 0.1, 0.3, 0, 'leknin'],
  ];
  // návnady: w násobí četnost druhu (chybějící druh = def, vtip vždy 1), vel > 1 = větší kusy, cek(season) násobí čekání;
  // privlac = třpytka: záběr jen během navíjení (čas čekání běží, jen když hráč navíjí)
  const NAVNADY = [
    { id: 'zizala', ikona: '🪱', nazev: 'Žížala', def: 1, w: { Okoun: 1.5, 'Lín': 1.5, Cejn: 1.3, 'Úhoř': 2, 'Štika': 0.3, 'Candát': 0.3, Kapr: 0.8 } },
    { id: 'cervi', ikona: '🐛', nazev: 'Červi', def: 1, w: { Plotice: 2, Okoun: 1.5, Cejn: 1.5, Kapr: 0.4, 'Štika': 0.2, 'Candát': 0.2, 'Úhoř': 0.5 }, cek: (s) => (s === 'winter' ? 0.6 : 1) },
    { id: 'chleba', ikona: '🍞', nazev: 'Chleba', def: 0.3, w: { Kapr: 2, Plotice: 1.5, Cejn: 1.2, 'Lín': 0.8, 'Štika': 0, 'Candát': 0, Okoun: 0.1 }, cek: (s) => (s === 'summer' ? 0.8 : 1.2) },
    { id: 'boilie', ikona: '🟤', nazev: 'Boilie', def: 0, w: { Kapr: 3 }, vel: 2, cek: () => 2.5 },
    { id: 'trpytka', ikona: '✨', nazev: 'Třpytka', def: 0, w: { 'Štika': 6, 'Candát': 6, Okoun: 3 }, privlac: true, cek: () => 0.7 },
  ];
  // pruty: L nejdelší nahození m, pev pevnost vlasce (napětí, kdy praskne), cit násobí okno na zaseknutí, privlac = na třpytku
  const PRUTY = [
    { id: 'plavacka', nazev: 'Plavačka', L: 15, pev: 0.85, cit: 1.4 },
    { id: 'feeder', nazev: 'Feeder', L: 30, pev: 1, cit: 1 },
    { id: 'kaprovy', nazev: 'Kaprový', L: 40, pev: 1.35, cit: 0.7 },
    { id: 'privlac', nazev: 'Přívlačový', L: 25, pev: 1, cit: 1.1, privlac: true },
  ];
  const vaha = (f, n) => (!n || !f[4] ? 1 : n.w[f[0]] ?? n.def);
  // los úlovku podle období a návnady n; r = náhodná funkce 0–1 (rng(seed) v testu). Váha: hlavně menší kusy, velký vzácně
  function ryba(season, r, n) {
    const s = SEZ[season] ?? 1, sum = RYBY.reduce((a, f) => a + f[1][s] * vaha(f, n), 0);
    let x = r() * sum, f = RYBY[RYBY.length - 1];
    for (const g of RYBY) { x -= g[1][s] * vaha(g, n); if (x < 0) { f = g; break; } }
    const kg = Math.round((f[2] + (f[3] - f[2]) * r() ** (3 / (n?.vel || 1))) * 100) / 100;
    return { druh: f[0], kg, vtip: !f[4], f, len: f[4] ? (kg / f[4]) ** (1 / 3) / 10 : 0.3 };
  }
  // čekání na záběr (s): 2–12, ráno a večer (tf ~ 1) a na podzim kratší
  const cekani = (r, season, tf) => Math.max(2, Math.min(12, (2 + 10 * r) * (season === 'autumn' ? 0.8 : 1) * (1.2 - 0.4 * tf)));
  const kluje = (r) => 1 + 1.5 * r;                           // ryba okusuje (splávek cuká) 1–2,5 s
  const ZABER = 1.5;                                          // okno na zaseknutí po ponoření splávku (s)
  // zaseknutí ve fázi st, t s od jejího začátku: 'brzy' (ryba jen okusuje a lekne se), 'zaber', jinak nic
  const zasek = (st, t, okno = ZABER) => (st === 'kluje' ? 'brzy' : st === 'zaber' && t >= 0 && t <= okno ? 'zaber' : null);
  const PAUZA = 1;                                            // po konci kola se mezerník 1 s nebere, ať pozdní zaseknutí hned nenahodí
  // plocha vody z prstenců ve světě (m): sudo-liché pravidlo (ostrovy jsou díry), jako area v doplňku lode
  const usek = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const area = (rings) => {
    const E = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { E.push([r[j], r[i]]); x0 = Math.min(x0, r[i][0]); y0 = Math.min(y0, r[i][1]); x1 = Math.max(x1, r[i][0]); y1 = Math.max(y1, r[i][1]); }
    const inside = (x, y) => { let c = false; for (const [[xj, yj], [xi, yi]] of E) if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; return c; };
    const dist = (x, y) => { let m = 1e9; for (const [a, b] of E) m = Math.min(m, usek(x, y, a, b)); return m; };
    return { inside, dist, box: [x0, y0, x1, y1] };
  };
  // hejna ryb: 3–5 hejn (poloměr 15–25 m) na okno 30 min (okno = Math.floor(ms / 1800000), všichni vidí totéž). Střed aspoň 15 m
  // od břehu, hejno mimo trasy parníků (čáry), pláže (polygony) a jiná hejna; V = voda s box (jako area)
  function hejna(okno, V, trasy = [], plaze = []) {
    const r = rng(okno * 7919 + 13), [x0, y0, x1, y1] = V.box, n = 3 + Math.floor(r() * 3), out = [], P = plaze.map((q) => area([q]));
    for (let k = 0; k < 600 && out.length < n; k++) {
      const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), R = 15 + r() * 10;
      if (!V.inside(x, y) || V.dist(x, y) < 15 || out.some((h) => Math.hypot(h.x - x, h.y - y) < h.r + R)) continue;
      if (P.some((A) => A.inside(x, y) || A.dist(x, y) < R)) continue;
      if (trasy.some((t) => t.some((q, i) => i && usek(x, y, t[i - 1], q) < R + 5))) continue;
      out.push({ x, y, r: R, k: r() });
    }
    return out;
  }
  // šance na záběr proti dosavadní: u hejna (do r + 5 m od dopadu) 1, jinde 0,1; bez hejn (malý rybník) všude 1. Čekání = cekani / sance
  const sance = (x, y, H) => (!H.length || H.some((h) => Math.hypot(h.x - x, h.y - y) <= h.r + 5) ? 1 : 0.1);
  // loďka: b = {x, y, h směr (rad), v m/s}, K = klávesy (←→ zatáčí, ↑ vesluje vpřed, ↓ zpět), setrvačnost; na souš ani k břehu
  // (pod 2 m, jen pryč od něj) nevjede, náraz ji zastaví. dt nejvýš 0,1 s, ať po probuzení karty nepřeskočí poloostrov
  function vesluj(b, K, dt, V) {
    dt = Math.min(dt, 0.1);
    b.h += ((K.left ? 1 : 0) - (K.right ? 1 : 0)) * (0.5 + Math.min(1, Math.abs(b.v))) * dt;
    b.v += ((K.up ? 1.2 : 0) - (K.down ? 0.9 : 0) - 0.5 * b.v) * dt;
    b.v = Math.max(-1, Math.min(2.2, b.v));
    const nx = b.x + Math.cos(b.h) * b.v * dt, ny = b.y + Math.sin(b.h) * b.v * dt, d = V.dist(nx, ny);
    if (V.inside(nx, ny) && (d >= 2 || d > V.dist(b.x, b.y))) { b.x = nx; b.y = ny; } else b.v = 0;
    return b;
  }
  // kam dopadne splávek: z místa (x, y) ve směru a (rad) L m (5–25); ok = do vody aspoň 1,5 m od břehu
  function dopad(x, y, a, L, V, max = 25) {
    L = Math.max(5, Math.min(max, L));
    const px = x + Math.cos(a) * L, py = y + Math.sin(a) * L;
    return { x: px, y: py, L, ok: V.inside(px, py) && V.dist(px, py) > 1.5 };
  }
  // zdolávání: s = {d vzdálenost ryby m, L, nap napětí 0–1, sila}. Napětí jde k cíli (navíjení: podle síly ryby, v úprku víc),
  // takže malou rybu jde navíjet pořád, velkou jen s přestávkami a v úprku povolit; nenavíjená ryba odtahuje vlasec
  function zdolej(s, navij, dt, t) {
    const uprk = Math.sin(t * 2.1 + s.sila * 7) > 0.55;        // ryba se občas vzepře
    const cil = (navij ? 0.25 + s.sila * 0.9 : 0) + (uprk ? s.sila * 0.4 : 0);
    s.nap += Math.max(-1.5 * dt, Math.min(1.5 * dt, cil - s.nap));
    s.d += navij ? (uprk ? -1 : -3) * dt : s.sila * (uprk ? 1 : 0.4) * dt;
    return s.nap >= (s.pev || 1) ? 'praskl' : s.d <= 1.2 ? 'venku' : s.d > s.L + 6 ? 'utekla' : null;
  }

  // ---- hra
  const HOUR = [0, 0, 0, 0, 0.3, 0.8, 1, 1, 0.8, 0.55, 0.45, 0.4, 0.35, 0.35, 0.4, 0.5, 0.7, 0.9, 1, 1, 0.8, 0.4, 0.1, 0];   // jako doplněk rybari
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit' });
  const OUT = 'rgba(24,26,32,0.85)';
  const NAPOVEDA = 'Ilustrační rybaření, Esc konec.';
  const kg = (v) => v.toFixed(2).replace('.', ',');

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID), lib = api.getLib('minihra');
      if (!D?.breh?.length || !lib) return;
      const toImg = api.toImg, gz = api.gz;
      const zivi = api.getLib('zivi_hraci');                  // živí hráči: ostatní návštěvníci vidí rybáře (bez serveru nic)
      let maStromy = false;                                   // stromy u míst (soubory po čtvercích od hooku rybari) až při spuštění hry
      const own = area(D.voda || []);
      const V = () => api.getLib('lode')?.voda || own;        // voda doplňku lode, když je zapnutý, jinak z hooku
      let Hok = -1, Hs = [];                                  // hejna v aktuálním okně 30 min (spočítaná jednou za okno)
      const hejnaTed = () => { const o = Math.floor(Date.now() / 1800000); if (o !== Hok) { Hok = o; Hs = hejna(o, V(), D.trasy || [], D.plaze || []); } return Hs; };
      const breh = D.breh.map(([x, y, wx, wy]) => ({ x, y, w: [wx, wy] }));
      let led = null;                                          // v zimě: místo na ledu 15–40 m od břehu ve směru k vodě
      const ledova = () => led || (led = breh.map((o) => {
        for (let L = 15; L <= 40; L += 2.5) { const x = o.x + o.w[0] * L, y = o.y + o.w[1] * L; if (V().inside(x, y) && V().dist(x, y) >= 12) return { x, y, w: o.w }; }
        return null;
      }).filter(Boolean));
      let G = null;                                            // stav hry
      let iN = 0, iP = 0;                                      // vybraná návnada a prut (drží se mezi koly)
      try { iN = Math.max(0, NAVNADY.findIndex((n) => n.id === localStorage.getItem('rybareni-navnada'))); iP = Math.max(0, PRUTY.findIndex((p) => p.id === localStorage.getItem('rybareni-prut'))); } catch {}
      const navnada = () => NAVNADY[iN], prut = () => PRUTY[iP];
      const privlac = (winter) => navnada().privlac && !winter;   // v zimě se třpytkou jen pilkruje do díry, čeká se jako jinak
      // čekání na záběr: podle doby, návnady a hejna; třpytka na jiném než přívlačovém prutu 2× déle
      const cekej = (season, tf, winter) => cekani(Math.random(), season, tf) * (navnada().cek?.(season) || 1) * (navnada().privlac && !prut().privlac ? 2 : 1)
        / (winter ? 1 : sance(G.cil.x, G.cil.y, hejnaTed()));
      const hra = lib.create(api, {
        id: ID, ikona: '🎣', nazev: 'Rybařit',
        napoveda: NAPOVEDA,
        klavesy: { left: 'směr, zatáčet', right: 'směr, zatáčet', up: 'délka, navíjet, veslovat', down: 'délka, zpět', action: 'nahodit, zaseknout, kotva' },
        zebricek: { fmt: (v) => `${kg(v)} kg` },
        popis: () => { const b = hra.best(); return `Najdi hejno, nahoď z břehu nebo z loďky, počkej na záběr a zasekni. V zimě na ledu.${b ? ` Rekord ${String(b.toFixed(2)).replace('.', ',')} kg.` : ''}`; },
        kdy: 'Jen ve dne a bez deště.',
        led: true,                                          // v zimě se chytá na ledu: při otevřené vodě led jen po dobu hry
        dostupna: () => { const e = api.getEnvironment(); return e.night < 0.6 && e.weather !== 'rain'; },   // sníh ano: zimní pohled ho zapne sám
        onStart() {
          if (!maStromy) { maStromy = true; for (const k of Object.keys(D.stromy || {})) fetch(`doplnky/${ID}/stromy_${k}.json?${D.stromy[k]}`).then((r) => (r.ok ? r.json() : [])).then(api.addTrees).catch(() => {}); }
          G = { start: true, n: 0, sum: 0, best: hra.best(), msg: '' }; },
        onStop() { if (G?.max) hra.vysledek(G.max); G = null; zivi?.konec(); },
      });

      // ovládání jako u prutu: šipky směru a délky nahození (jen při míření), naviják (držet = navíjet, sloupek ukazuje napětí
      // vlasce) a velké tlačítko, jehož popisek sleduje fázi (nahodit, zaseknout, navíjet, znovu); klávesy fungují dál
      const css = document.createElement('style');
      css.textContent = `.ryb-pult{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;touch-action:none}
.ryb-nastroje{display:flex;justify-content:center;align-items:center;gap:12px;min-height:64px}
.ryb-pult [hidden]{display:none!important}
.ryb-sk{display:flex;align-items:center;gap:5px}
.ryb-pult .ryb-tl{width:44px;height:40px;min-width:0;min-height:0;padding:0;font-size:1.1rem;touch-action:none}
.ryb-pult .ryb-tl.on{background:var(--tile,#c9583b);color:#fff}
.ryb-radek{grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px}
.ryb-oddel{width:2px;align-self:stretch;margin:4px 4px;background:var(--edge,#3a4762)}
.ryb-pult .ryb-rez{height:34px;min-width:0;padding:0 8px;font-size:.8rem;white-space:nowrap}
.ryb-pult .ryb-rez small{opacity:.6;margin-left:4px;font-size:.7rem}
.ryb-delka{min-width:42px;text-align:center;font:500 .85rem var(--display);font-variant-numeric:tabular-nums}
.ryb-nav{display:flex;align-items:center;gap:6px;cursor:pointer;touch-action:none;line-height:0}
.ryb-nap{width:10px;height:56px;background:#3a3d44;border:2px solid #181a20;display:flex;align-items:flex-end}
.ryb-nap i{display:block;width:100%}
.ryb-pult .ryb-akce{min-width:118px;height:58px;font-size:1rem;touch-action:none}
.ryb-pult .ryb-akce.ted{background:#f2c230;color:#1b2233;border-color:#8a6a10}
.ryb-pult .ryb-akce.mdle{opacity:.45}
.ryb-pult .minihra-kl{grid-area:auto;grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:center;gap:2px 14px;padding:0}
@media (max-width:640px){.ryb-pult{grid-template-columns:auto minmax(0,1fr);gap:6px 8px}
.ryb-pult .ryb-akce{grid-row:2;grid-column:1;min-width:104px;height:88px;font-size:1.05rem}
.ryb-radek{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}.ryb-oddel{display:none}
.ryb-pult .ryb-rez{height:44px;padding:0 4px;font-size:.74rem}.ryb-pult .ryb-rez small{display:none}
.ryb-pult .minihra-kl{display:none}.ryb-nastroje{grid-row:2;grid-column:2;justify-content:flex-end;gap:8px;min-height:0;flex-wrap:wrap}
.ryb-sk{gap:6px}.ryb-pult .ryb-tl{width:46px;height:56px;background:rgba(29,38,56,.55)}
.ryb-delka{min-width:34px;padding:4px;background:rgba(29,38,56,.7)}}`;
      document.head.append(css);
      const prvek = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
      const drzet = (el, k) => {                                  // dokud je prst nebo myš dole, drží klávesu k
        const pust = () => { hra.drz(k, false); el.classList.remove('on'); };
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); hra.drz(k, true); el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch {} });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, pust);
        el.addEventListener('contextmenu', (e) => e.preventDefault());
      };
      const tl = (txt, k, label) => { const b = prvek('button', 'px-btn ryb-tl', txt); b.type = 'button'; b.setAttribute('aria-label', label); drzet(b, k); return b; };
      const pult = prvek('div', 'ryb-pult'), nastroje = prvek('div', 'ryb-nastroje');
      const smer = prvek('div', 'ryb-sk'), delka = prvek('div', 'ryb-sk'), dTxt = prvek('span', 'ryb-delka', '12 m');
      smer.append(tl('◀', 'left', 'Směr vlevo'), tl('▶', 'right', 'Směr vpravo'));
      delka.append(tl('−', 'down', 'Kratší nahození'), dTxt, tl('+', 'up', 'Delší nahození'));
      const vesla = prvek('div', 'ryb-sk');
      vesla.append(tl('▲', 'up', 'Veslovat vpřed'), tl('▼', 'down', 'Veslovat zpět'));
      const klik = (txt, f) => { const b = prvek('button', 'px-btn ryb-rez', txt); b.type = 'button'; b.addEventListener('click', () => { if (G) G.chci = f(); }); return b; };
      const rezim = klik('Loďka', () => (G.lodka ? 'breh' : 'lodka')), kotva = klik('⚓ Vyplout', () => 'vesla');
      const nav = prvek('div', 'ryb-nav'), nap = prvek('div', 'ryb-nap'), napI = prvek('i');
      nav.setAttribute('role', 'button'); nav.setAttribute('aria-label', 'Naviják: drž a navíjej'); nav.title = 'Naviják: drž a navíjej (↑)';
      nav.innerHTML = `<svg viewBox="0 0 40 40" width="56" height="56" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="#4a5262" stroke="#181a20" stroke-width="2"/><circle cx="20" cy="20" r="10" fill="none" stroke="#d8dce2" stroke-width="3" stroke-dasharray="2 2"/><g><rect x="18" y="4" width="4" height="17" fill="#d4a64a" stroke="#181a20"/><circle cx="20" cy="5" r="4" fill="#8a5a2b" stroke="#181a20"/></g><circle cx="20" cy="20" r="3" fill="#d4a64a" stroke="#181a20"/></svg>`;
      nap.append(napI); nap.title = 'Napětí vlasce'; nav.append(nap); drzet(nav, 'up');
      const klika = nav.querySelector('g');
      const akce = prvek('button', 'px-btn ryb-akce', 'Nahodit'); akce.type = 'button'; drzet(akce, 'action');
      // návnada a prut: ťuknutí přepne na další (jen bez nahozeno), volba se pamatuje v prohlížeči
      const bN = prvek('button', 'px-btn ryb-rez'), bP = prvek('button', 'px-btn ryb-rez');
      const popisVybavy = () => { bN.textContent = `${navnada().ikona} ${navnada().nazev}`; bP.textContent = prut().nazev; bP.append(Object.assign(document.createElement('small'), { textContent: `${prut().L} m` })); };
      bN.type = bP.type = 'button'; bN.title = 'Návnada (další)'; bP.title = 'Prut (další)'; popisVybavy();
      bN.addEventListener('click', () => { iN = (iN + 1) % NAVNADY.length; try { localStorage.setItem('rybareni-navnada', navnada().id); } catch {} popisVybavy(); });
      bP.addEventListener('click', () => { iP = (iP + 1) % PRUTY.length; try { localStorage.setItem('rybareni-prut', prut().id); } catch {} if (G) G.L = Math.min(G.L, prut().L); popisVybavy(); });
      const radek = prvek('div', 'ryb-radek'); const oddel = prvek('span', 'ryb-oddel'); radek.append(bN, bP, oddel, rezim, kotva);   // přepínač a kotva na vlastním řádku, ať se pult vejde na telefon
      nastroje.append(smer, vesla, delka, nav); pult.append(radek, nastroje, akce); hra.ovladani(pult);
      let pS = '', pD = '', pN = '', rot = 0, panOff = 0;
      const AKCE = { vesla: 'Zakotvit', mir: 'Nahodit', hod: 'Nahodit', ceka: 'Zaseknout', kluje: 'Zaseknout', zaber: 'Zaseknout!', boj: 'Navíjet', konec: 'Znovu' };
      function ukazPult(G, winter) {                               // DOM jen při změně (volá se každý snímek)
        const st = G.st, mir = st === 'mir' && !winter;
        const k = `${st}|${mir}|${G.lodka}|${winter}|${st === 'mir' ? G.cil?.ok : st === 'konec' ? G.t > PAUZA : ''}`;
        if (k !== pS) {
          const volno = st === 'mir' || st === 'konec';
          pS = k; panOff = Math.max(0, innerHeight - pult.parentElement.getBoundingClientRect().top) / 2; smer.hidden = !(mir || st === 'konec' || st === 'vesla'); delka.hidden = !mir; nav.hidden = volno || st === 'vesla';
          vesla.hidden = st !== 'vesla'; rezim.hidden = winter || !(volno || st === 'vesla'); rezim.textContent = G.lodka ? 'Na břeh' : '🚣 Loďka'; kotva.hidden = !(G.lodka && volno); bN.hidden = bP.hidden = !volno; oddel.hidden = bN.hidden || (rezim.hidden && kotva.hidden); radek.hidden = rezim.hidden && kotva.hidden && bN.hidden;
          akce.textContent = AKCE[st]; akce.classList.toggle('ted', st === 'zaber');
          akce.classList.toggle('mdle', st === 'hod' || (st === 'mir' && !G.cil?.ok) || (st === 'konec' && G.t <= PAUZA));
          nav.style.opacity = st === 'boj' ? '1' : '.7';
        }
        const d = `${Math.round(G.L)} m`; if (mir && d !== pD) dTxt.textContent = pD = d;
        const n = st === 'boj' ? Math.min(1, G.s.nap) : 0, nk = Math.round(n * 20);
        if (st === 'boj' && (hra.keys.up || hra.keys.action)) rot = Math.floor(performance.now() / 80) % 12;   // klika se točí, dokud se navíjí
        if (`${nk}|${rot}` !== pN) {
          pN = `${nk}|${rot}`; napI.style.height = `${nk * 5}%`;
          napI.style.background = n > 0.75 ? '#e8402a' : n > 0.45 ? '#f2c230' : '#4ab04a';
          klika.setAttribute('transform', `rotate(${rot * 30} 20 20)`);
        }
      }

      // místo nejblíž středu obrazovky, přednost má hráč, kterého nezakrývá strom ani dům
      function misto(winter) {
        const L = winter ? ledova() : breh, v = api.getView(), [cx, cy] = api.imgToWorld(v.x, v.y);
        const ord = L.map((o, i) => [Math.hypot(o.x - cx, o.y - cy), i]).sort((a, b) => a[0] - b[0]).slice(0, 8);
        const k = ord.find(([, i]) => !api.occluded(L[i].x, L[i].y, gz(L[i].x, L[i].y) + 0.9, 0.3, 0.9)) || ord[0];
        return k ? k[1] : -1;
      }
      function naVodu() {                                     // loďka: odrazí od místa na břehu (nebo nejbližšího, odkud to jde) 4–20 m do vody
        const o0 = G.P, ord = breh.map((o, i) => [Math.hypot(o.x - o0.x, o.y - o0.y), i]).sort((a, b) => a[0] - b[0]);
        for (const [, i] of ord) {
          const o = breh[i];
          for (let L = 4; L <= 20; L += 2) { const x = o.x + o.w[0] * L, y = o.y + o.w[1] * L; if (V().inside(x, y) && V().dist(x, y) >= 3) return { x, y, h: Math.atan2(o.w[1], o.w[0]), v: 0 }; }
        }
        return null;
      }
      function jdi(i, winter) {                                // postaví hráče na místo i
        zivi?.konec();                                         // přeskok: ostatním zmizí a objeví se na novém místě
        const L = winter ? ledova() : breh, o = L[(i + L.length) % L.length];
        Object.assign(G, { i: (i + L.length) % L.length, P: o, z: gz(o.x, o.y), a: Math.atan2(o.w[1], o.w[0]), a0: Math.atan2(o.w[1], o.w[0]), L: winter ? 1.3 : 12, st: 'mir', t: 0, hidT: -9, fx: [], kr: [], lodka: false });
      }

      // kreslení sdílené s cizími hráči (živí hráči): obrazovkové souřadnice, loďka a prut
      const scrF = (view) => (x, y, zz) => { const p = toImg(x, y, zz); return [view.ox + p[0] * view.sx, view.oy + p[1] * view.sx]; };
      const u10 = (view) => Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;   // 10 cm v px obrazovky
      // loďka jako u doplňku rybari: trup z promítnutých bodů, lavička, vesla (zab = máchnutí -1–1, vesla = vesluje se)
      function lodka(ctx, view, B, z, zab, vesla, trup = ['#466b48', '#3b5c3d', '#4f7a52']) {
        const S = scrF(view), u = u10(view), fx = Math.cos(B.h), fy = Math.sin(B.h), Q = (s, tt, zz) => S(B.x + fx * s - fy * tt, B.y + fy * s + fx * tt, z + zz);
        const poly = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); for (let k = 0; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.fill(); };
        const HULL = [[-1.9, -0.65], [1.2, -0.65], [2.0, 0], [1.2, 0.65], [-1.9, 0.65]];
        poly(HULL.map(([s, tt]) => Q(s, tt, 0)), trup[0]);
        for (let k = 0; k < 5; k++) {                         // boky natočené ke kameře (od jihozápadu)
          const [s0, t0] = HULL[k], [s1, t1] = HULL[(k + 1) % 5];
          if ((t1 - t0) * fx + (s1 - s0) * fy + (t1 - t0) * fy - (s1 - s0) * fx < 0) poly([Q(s0, t0, 0), Q(s1, t1, 0), Q(s1, t1, 0.4), Q(s0, t0, 0.4)], trup[1]);
        }
        const top = HULL.map(([s, tt]) => Q(s, tt, 0.4));
        poly(top, trup[2]); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.beginPath(); for (const [x, y] of top) ctx.lineTo(x, y); ctx.closePath(); ctx.stroke();
        poly(HULL.map(([s, tt]) => Q(s * 0.85, tt * 0.75, 0.15)), '#5a4a3a');   // dno
        poly([Q(-0.1, -0.6, 0.35), Q(0.2, -0.6, 0.35), Q(0.2, 0.6, 0.35), Q(-0.1, 0.6, 0.35)], '#8a6a46');   // lavička
        ctx.strokeStyle = '#7a5530'; ctx.lineWidth = Math.max(1, u * 0.6);
        for (const sd of [-1, 1]) { const a = Q(0, sd * 0.6, 0.45), b = Q(zab * 0.6 - 0.2, sd * 1.9, vesla && zab < 0 ? 0.25 : 0); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      }
      // prut z ruky H ve směru d (délka Lr, zdvih el, ohyb ben); vrátí špičku na obrazovce, kreslí jen s kresli
      function kresliPrut(ctx, view, H, d, Lr, el, ben, kresli = true) {
        const S = scrF(view), u = u10(view);
        const tip = [H[0] + d[0] * Lr * Math.cos(el), H[1] + d[1] * Lr * Math.cos(el), H[2] + Lr * Math.sin(el) - ben * Lr * 0.6];
        const mid = [H[0] + d[0] * Lr * 0.5 * Math.cos(el), H[1] + d[1] * Lr * 0.5 * Math.cos(el), H[2] + Lr * 0.5 * Math.sin(el)];
        const [hx, hy] = S(...H), [mx, my] = S(...mid), [tx, ty] = S(...tip);
        ctx.strokeStyle = '#3a2f26'; ctx.lineWidth = Math.max(1, u * 0.8);
        if (kresli) { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke(); }
        return [tx, ty];
      }
      // cizí rybář: fialová vesta (a loďka), prut, nahozený splávek ve vzdálenosti d
      const CIZI_LOD = ['#6c3a9a', '#56307c', '#8a4cc4'];
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const e = h.extra || {}, led = e.m === 'led', lod = e.m === 'lodka', z = gz(h.x, h.y), zp = lod ? z + 0.15 : z;
        if (led !== (api.getEnvironment().season === 'winter')) return false;   // rybář na ledu jen v zimním pohledu, z loďky a břehu jen mimo zimu
        const ves = lod && h.v > 0.2, a = lod && Number.isFinite(e.h) ? e.h : h.smer, d = [Math.cos(h.smer), Math.sin(h.smer)];
        if (lod) lodka(ctx, view, { x: h.x, y: h.y, h: a }, z, ves ? Math.sin(view.now / 1000 * 5) : 0, ves, CIZI_LOD);
        api.drawPerson(h.x, h.y, zp, 7, ves ? { dx: -Math.cos(a), dy: -Math.sin(a), vesta: ['#8a4cc4', '#3d4a3a'] } : { dx: d[0], dy: d[1], vesta: ['#8a4cc4', '#3d4a3a'] }, view);
        if (ves) return 2;
        const Lr = led ? 0.9 : 3, [tx, ty] = kresliPrut(ctx, view, [h.x + d[0] * 0.3, h.y + d[1] * 0.3, zp + 1.15], d, Lr, led ? -0.25 : e.n ? 0.45 : 0.95, 0);
        if (e.n && !led) {                                     // vlasec a splávek
          const L = Number.isFinite(e.d) ? e.d : 12, x = h.x + d[0] * L, y = h.y + d[1] * L, [X, Y] = scrF(view)(x, y, gz(x, y)), q = Math.max(u10(view), 2);
          ctx.strokeStyle = 'rgba(236,240,244,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + X) / 2, Math.max(ty, Y) + 2, X, Y); ctx.stroke();
          ctx.fillStyle = OUT; ctx.fillRect(Math.round(X - 0.75 * q - 1), Math.round(Y - 1.5 * q - 1), Math.round(1.5 * q + 2), Math.round(2.2 * q + 2));
          ctx.fillStyle = '#e8402a'; ctx.fillRect(Math.round(X - 0.75 * q), Math.round(Y - 1.5 * q), Math.round(1.5 * q), Math.round(1.5 * q));
        }
        return 2.2;
      });

      api.onFrame((ctx, view) => {
        if (!hra.active || !G) return;
        const winter = view.season === 'winter', dt = view.dt, now = view.now / 1000, K = hra.keys;
        if (G.start || G.winter !== winter) {
          G.winter = winter; const i = misto(winter);
          if (i < 0) { hra.stop(); return; }
          jdi(i, winter);
        }
        const P = G.P, z = G.z;
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;
        if (G.start) {                                         // přiblížit co nejvíc (mapa má strop ~1,25 px na bod 10 cm)
          G.start = false; G.t0 = now;
          const ip = toImg(P.x, P.y, z);
          if (u < 3) api.panTo(ip[0], ip[1], api.getView().zoom * 3 / u, false);
        }
        // stisky od minulého snímku (krátké ťuknutí se neztratí); čte se každý snímek, ať starý stisk nezůstane na další fázi
        const press = hra.pressed('action'), eL = hra.pressed('left'), eR = hra.pressed('right'), eN = hra.pressed('down') | hra.pressed('up');
        G.t += dt;
        const chci = G.chci; G.chci = null;                    // tlačítka Loďka / Na břeh / Vyplout
        const volno = G.st === 'mir' || G.st === 'konec' || G.st === 'vesla';
        if (chci === 'lodka' && volno && !winter) { const B = naVodu(); if (B) Object.assign(G, { lodka: true, B, st: 'vesla', t: 0, msg: '', ulovek: null }); else G.msg = 'Tady se loďka na vodu nespustí.'; }
        else if (chci === 'breh' && volno && G.lodka) { const B = G.B; jdi(breh.reduce((m, o, i) => (Math.hypot(o.x - B.x, o.y - B.y) < Math.hypot(breh[m].x - B.x, breh[m].y - B.y) ? i : m), 0), false); }
        else if (chci === 'vesla' && G.lodka && (G.st === 'mir' || G.st === 'konec')) { G.st = 'vesla'; G.t = 0; G.ulovek = null; G.msg = ''; }
        if (G.lodka) { G.P = { x: G.B.x, y: G.B.y, w: [Math.cos(G.B.h), Math.sin(G.B.h)] }; G.z = gz(G.B.x, G.B.y); }
        const d = [Math.cos(G.a), Math.sin(G.a)];
        if (G.st === 'vesla') {
          vesluj(G.B, K, dt, V());
          if (press) { G.st = 'mir'; G.t = 0; G.a = G.a0 = G.B.h + Math.PI / 2; G.B.v = 0; G.cil = dopad(G.B.x, G.B.y, G.a, G.L, V(), prut().L); }   // zakotví, nahazuje se bokem
        } else if (G.st === 'mir') {
          if (!winter) {
            const sx = Math.sign(toImg(-d[1], d[0], 0)[0] - toImg(0, 0, 0)[0]);   // šipka vlevo posune dopad doleva na obrazovce
            const da = ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * sx * 1.1 * dt;
            G.a = G.lodka ? G.a + da : G.a0 + Math.max(-1.4, Math.min(1.4, G.a - G.a0 + da));   // z loďky na všechny strany
            G.L = Math.max(5, Math.min(prut().L, G.L + ((K.up ? 1 : 0) - (K.down ? 1 : 0)) * 8 * dt));
          }
          G.cil = winter ? { x: P.x + d[0] * 1.3, y: P.y + d[1] * 1.3, L: 1.3, ok: true } : dopad(P.x, P.y, G.a, G.L, V(), prut().L);
          if (press && G.cil.ok) { G.st = 'hod'; G.t = 0; G.msg = ''; }
        } else if (G.st === 'hod') {
          if (G.t >= (winter ? 0.5 : 1.3)) {
            let tf = view.night > 0.05 ? 1 : 0.6;
            if (api.getEnvironment().realTime) tf = HOUR[+PRG.format(new Date()) % 24];
            G.st = 'ceka'; G.t = 0; G.tr = 0; G.T = cekej(view.season, tf, winter); G.kr.push([G.cil.x, G.cil.y, now]);
          }
        } else if ((G.st === 'ceka' || G.st === 'kluje') && !winter && (K.up || K.down)) {
          // navíjení bez ryby: splávek se blíží (~1,5 m/s), ryba pustí; úplně navinuto = konec nahození
          // třpytka: záběr jen během navíjení (čekání běží jen tehdy), dravec udeří rovnou
          G.cil.L -= 1.5 * dt; G.cil.x = P.x + d[0] * G.cil.L; G.cil.y = P.y + d[1] * G.cil.L; G.st = 'ceka'; G.t = 0;
          if (privlac(winter)) { G.tr += dt; if (G.tr >= G.T) { G.st = 'zaber'; G.kr.push([G.cil.x, G.cil.y, now]); } } else G.navij = true;
          if (G.st === 'ceka' && G.cil.L < 2) { G.st = 'mir'; G.navij = false; G.L = Math.max(5, G.L); G.msg = 'Navinul jsi naprázdno.'; }
        } else if (G.st === 'ceka') {
          if (G.navij) { G.navij = false; G.T = cekej(view.season, 0.8, winter); }   // po navíjení znovu podle místa splávku
          if (eN && winter) { G.st = 'mir'; G.t = 0; G.msg = 'Navinul jsi naprázdno.'; }   // ne mezerníkem: ten hráč mačká, aby zasekl
          else if (!privlac(winter) && G.t >= G.T) { G.st = 'kluje'; G.t = 0; G.T = kluje(Math.random()); }
        } else if (G.st === 'kluje') {
          if (press) { G.st = 'konec'; G.t = 0; G.msg = 'Moc brzy, ryba se lekla. Zasekni, až splávek zmizí pod vodou.'; }
          else if (eN && winter) { G.st = 'mir'; G.t = 0; G.msg = 'Navinul jsi naprázdno.'; }
          else { if (Math.random() < dt * 2.5) G.kr.push([G.cil.x, G.cil.y, now]); if (G.t >= G.T) { G.st = 'zaber'; G.t = 0; G.kr.push([G.cil.x, G.cil.y, now]); } }
        } else if (G.st === 'zaber') {
          if (press && zasek('zaber', G.t, ZABER * prut().cit)) {
            const r = ryba(view.season, Math.random, navnada());
            G.r = r; G.s = { d: winter ? 6 : G.cil.L, L: winter ? 6 : G.cil.L, nap: 0.15, sila: r.vtip ? 0.08 : Math.min(1.4, 0.15 + r.kg * 0.12), pev: prut().pev }; G.st = 'boj'; G.t = 0;
            for (let k = 0; k < 10; k++) G.fx.push([G.cil.x, G.cil.y, z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 1.5, now]);
          } else if (G.t > ZABER * prut().cit) { G.st = 'konec'; G.t = 0; G.msg = 'Ryba utekla, zasekni hned, jak splávek zmizí.'; }
        } else if (G.st === 'boj') {
          const v = zdolej(G.s, K.action || K.up, dt, G.t);
          const F = [P.x + d[0] * G.s.d, P.y + d[1] * G.s.d];
          if (Math.sin(G.t * 2.1 + G.s.sila * 7) > 0.55 && Math.random() < dt * 6 && !winter) G.fx.push([F[0], F[1], z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1 + Math.random(), now]);
          if (v === 'praskl') { G.st = 'konec'; G.t = 0; G.msg = 'Vlasec praskl! Navíjej s přestávkami.'; }
          else if (v === 'utekla') { G.st = 'konec'; G.t = 0; G.msg = 'Ryba se vyvlekla z háčku.'; }
          else if (v === 'venku') {
            const r = G.r; G.st = 'konec'; G.t = 0; G.ulovek = r;
            if (r.vtip) G.msg = r.druh === 'Leknín' ? 'Vytáhl jsi leknín. Rybě to nepomohlo.' : 'Stará bota! Velikost 44, jen do páru.';
            else { const b0 = G.best; G.n++; G.sum += r.kg; G.max = Math.max(G.max || 0, r.kg); G.best = hra.best(r.kg); G.msg = `${r.druh} ${kg(r.kg)} kg!${r.kg > b0 ? ' Nový rekord!' : ''}`; }
          }
        } else if (G.st === 'konec') {
          if (press && G.t > PAUZA) { G.st = 'mir'; G.t = 0; G.ulovek = null; }
          else if ((eL || eR) && G.lodka) { G.st = 'vesla'; G.t = 0; G.ulovek = null; G.msg = ''; }   // z loďky: zvedne kotvu
          else if (eL || eR) { jdi(G.i + (eR ? 1 : -1), winter); G.msg = ''; }   // sousední místo na břehu (po ~30 m)
        }
        if (G.st === 'konec' && G.t > 3) G.ulovek = null;
        {                                                      // živí hráči: místo, směr nahození, režim, nahozeno a jak daleko (po 5 m)
          const ven = ['ceka', 'kluje', 'zaber', 'boj'].includes(G.st), vz = G.st === 'boj' ? G.s.d : G.cil?.L, vs = G.st === 'vesla';
          zivi?.posli({ hra: ID, x: G.P.x, y: G.P.y, smer: vs ? G.B.h + (G.B.v < 0 ? Math.PI : 0) : G.a, v: vs ? Math.abs(G.B.v) : 0,
            extra: { m: winter ? 'led' : G.lodka ? 'lodka' : 'breh', n: ven ? 1 : 0, ...(ven && !winter ? { d: Math.round(vz / 5) * 5 } : {}), ...(G.lodka ? { h: Math.round(G.B.h * 5) / 5 } : {}) } });
        }

        // ---- kreslení
        const S = (x, y, zz) => { const p = toImg(x, y, zz); return [view.ox + p[0] * view.sx, view.oy + p[1] * view.sx]; };
        const q = Math.max(u, 2);                              // splávek a úlovek zvětšené, ať jsou čitelné i na stropu přiblížení
        const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
        const mpx = Math.hypot(...[0, 1].map((k) => S(1, 0, 0)[k] - S(0, 0, 0)[k]));
        const fz = winter ? z : gz(G.cil?.x ?? P.x, G.cil?.y ?? P.y);
        if (now - G.hidT > 1) { G.hidT = now; G.hid = api.occluded(P.x, P.y, z + 0.9, 0.3, 0.9); }
        if (winter) {                                          // díra v ledu
          const [hx, hy] = S(P.x + d[0] * 1.3, P.y + d[1] * 1.3, z);
          ctx.fillStyle = '#eef3f6'; ctx.beginPath(); ctx.ellipse(hx, hy, 0.55 * mpx + 1, 0.28 * mpx + 1, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#1d3a52'; ctx.beginPath(); ctx.ellipse(hx, hy, 0.4 * mpx, 0.2 * mpx, 0, 0, 7); ctx.fill();
        }
        // hejna zblízka prozradí jen občasné šplouchnutí a kruhy (každé hejno po 4–7 s jinde ve svém kruhu), žádná značka
        if (!winter && u >= 0.5) for (const h of hejnaTed()) {
          const n = Math.floor(now / (4 + h.k * 3) + h.k * 9);
          if (n === h.n) continue;
          const first = h.n === undefined, r = rng(n * 31 + Math.round(h.k * 1e6))(), r2 = rng(n * 17 + 5)();
          h.n = n; if (first) continue;
          const x = h.x + Math.cos(r * 6.283) * h.r * 0.7 * r2, y = h.y + Math.sin(r * 6.283) * h.r * 0.7 * r2;
          G.kr.push([x, y, now]);
          if (r2 > 0.5) for (let k = 0; k < 4; k++) G.fx.push([x, y, gz(x, y), (r - 0.5) * 1.5 + k * 0.3 - 0.45, (r2 - 0.75) * 2, 1 + k * 0.3, now]);   // vyskočila ryba
        }
        // kruhy na vodě
        G.kr = G.kr.filter((k) => now - k[2] < 1.6);
        for (const [x, y, t0] of G.kr) {
          const f = (now - t0) / 1.6, [X, Y] = S(x, y, fz);
          ctx.strokeStyle = `rgba(235,245,255,${(0.8 * (1 - f)).toFixed(2)})`; ctx.lineWidth = 1;
          for (const q of [1, 0.55]) { ctx.beginPath(); ctx.ellipse(X, Y, (0.3 + f * 1.6) * q * mpx, (0.15 + f * 0.8) * q * mpx, 0, 0, 7); ctx.stroke(); }
        }
        const zp = G.lodka ? z + 0.15 : z;                     // na loďce stojí na dně
        if (G.lodka) {
          const B = G.B;
          lodka(ctx, view, B, z, G.st === 'vesla' && (K.up || K.down) ? Math.sin(now * 5) : 0, G.st === 'vesla');   // vesla: při veslování se máchají
          if (Math.abs(B.v) > 0.4 && Math.random() < dt * 3) G.kr.push([B.x - Math.cos(B.h) * 2, B.y - Math.sin(B.h) * 2, now]);   // brázda za zádí
        }
        if (G.hid) {                                           // hráč za stromem: šipka nad ním
          const [X, Y] = S(P.x, P.y, z + 2.2);
          ctx.fillStyle = OUT; ctx.beginPath(); ctx.moveTo(X - 7, Y - 12); ctx.lineTo(X + 7, Y - 12); ctx.lineTo(X, Y - 1); ctx.fill();
          ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.moveTo(X - 5, Y - 11); ctx.lineTo(X + 5, Y - 11); ctx.lineTo(X, Y - 3); ctx.fill();
        } else if (G.st === 'vesla') api.drawPerson(P.x, P.y, zp, 7, { dx: -P.w[0], dy: -P.w[1], vesta: ['#5a6a2a', '#3d4a3a'] }, view);   // veslař sedí zády ke směru jízdy
        else api.drawPerson(P.x, P.y, zp, 7, { dx: d[0], dy: d[1], vesta: ['#5a6a2a', '#3d4a3a'] }, view);   // olivová rybářská vesta
        // prut: z ruky ve směru nahození; výška podle fáze (nahazování švihem dozadu a dopředu, při zdolávání zvednutý)
        const Lr = winter ? 0.9 : 3, H = [P.x + d[0] * 0.3, P.y + d[1] * 0.3, zp + 1.15];
        let el = winter ? -0.25 : 0.95;
        if (G.st === 'hod' && !winter) { const f = G.t / 1.3; el = f < 0.25 ? 0.95 + f / 0.25 * 0.9 : f < 0.4 ? 1.85 - (f - 0.25) / 0.15 * 1.55 : 0.3; }
        else if (G.st === 'ceka') el = winter ? -0.25 : 0.45;
        else if (G.st === 'kluje' || G.st === 'zaber') el = (winter ? -0.25 : 0.45) + (Math.sin(now * (G.st === 'zaber' ? 30 : 14)) > 0.4 ? 0.06 : 0);
        else if (G.st === 'boj') el = winter ? 0.6 : 1.0;
        const ben = G.st === 'boj' ? G.s.nap * 0.5 : 0;           // ohyb prutu podle napětí
        const [tx, ty] = kresliPrut(ctx, view, H, d, Lr, el, ben, G.st !== 'vesla');   // při veslování prut leží v loďce
        // splávek: v letu obloukem, na vodě houpe, při záběru se noří, při zdolávání ho ryba táhne
        let fl = null, vlasec = true;
        if (G.st === 'mir') vlasec = winter;
        if (G.st === 'hod') {
          const f = winter ? G.t / 0.5 : Math.max(0, (G.t - 0.45) / 0.85);
          vlasec = winter || G.t > 0.45;
          const [cx, cy] = S(G.cil.x, G.cil.y, fz);
          fl = [tx + (cx - tx) * f, ty + (cy - ty) * f - (winter ? 0 : Math.sin(Math.min(1, f) * Math.PI) * 3 * mpx)];
        } else if (G.st === 'ceka' || G.st === 'kluje' || G.st === 'zaber') {
          const [cx, cy] = S(G.cil.x, G.cil.y, fz);
          fl = G.st === 'kluje' ? [cx + (Math.sin(now * 11) > 0.5 ? 0.4 * q : 0), cy + (Math.sin(now * 17) > 0 ? 0.8 * q : 0)]   // cuká
            : [cx, cy + (Math.sin(now * 2.2) > 0.6 ? 0.5 * u : 0)];
        } else if (G.st === 'boj') {
          const sd = Math.sin(G.t * 0.8) * Math.min(3, G.s.d * 0.2);
          fl = winter ? S(P.x + d[0] * 1.3, P.y + d[1] * 1.3, z) : S(P.x + d[0] * G.s.d - d[1] * sd, P.y + d[1] * G.s.d + d[0] * sd, fz);
        } else if (G.st === 'konec' && G.ulovek) fl = [tx, ty + 2 * q];
        else vlasec = false;
        if (G.st === 'mir' && winter) fl = S(P.x + d[0] * 1.3, P.y + d[1] * 1.3, z);
        if (vlasec && fl) {
          const taut = G.st === 'boj' || G.st === 'konec';
          ctx.strokeStyle = G.st === 'boj' && G.s.nap > 0.75 ? 'rgba(255,120,100,0.9)' : 'rgba(236,240,244,0.8)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + fl[0]) / 2, taut ? (ty + fl[1]) / 2 : Math.max(ty, fl[1]) + 2 * u, fl[0], fl[1]); ctx.stroke();
        }
        const bob = (x, y) => { R(x - 0.75 * q - 1, y - 1.5 * q - 1, 1.5 * q + 2, 2.2 * q + 2, OUT); R(x - 0.75 * q, y - 1.5 * q, 1.5 * q, 1.5 * q, '#e8402a'); R(x - 0.75 * q, y, 1.5 * q, 0.7 * q, '#f2f0ea'); };
        if (fl && (G.st === 'hod' || G.st === 'ceka' || G.st === 'kluje' || (G.st === 'mir' && winter) || (G.st === 'boj' && !winter))) bob(fl[0], fl[1]);
        if (G.st === 'boj' && !winter && Math.random() < dt * 3) G.kr.push([P.x + d[0] * G.s.d, P.y + d[1] * G.s.d, now]);   // ryba víří vodu
        if (fl && G.st === 'zaber') {                          // splávek pod vodou (nad hladinou jen kousek špičky) a nad ním „!“
          if (Math.sin(now * 9) < 0) R(fl[0] - 0.5 * q, fl[1] - 0.3 * q, q, 0.3 * q, '#e8402a');
          const e = Math.max(q, 3), y = fl[1] - 3 * e - (Math.sin(now * 8) > 0 ? e : 0);   // „!“ aspoň 3 px na bod, ať je vidět i oddálený
          R(fl[0] - 0.7 * e - 1, y - 4 * e - 1, 1.4 * e + 2, 2.6 * e + 2, OUT); R(fl[0] - 0.7 * e - 1, y - 0.8 * e - 1, 1.4 * e + 2, 1.2 * e + 2, OUT);
          R(fl[0] - 0.7 * e, y - 4 * e, 1.4 * e, 2.6 * e, '#f2c230'); R(fl[0] - 0.7 * e, y - 0.8 * e, 1.4 * e, 1.2 * e, '#f2c230');
        }
        // cákance
        G.fx = G.fx.filter((p) => now - p[6] < 0.7);
        for (const [x, y, z0, vx, vy, vz, t0] of G.fx) {
          const t = now - t0, [X, Y] = S(x + vx * t, y + vy * t, z0 + vz * t - 4.9 * t * t);
          R(X, Y, Math.max(1, u), Math.max(1, u), `rgba(240,248,255,${(1 - t / 0.7).toFixed(2)})`);
        }
        // vytažený úlovek visí ze špičky prutu a mrská se
        if (G.ulovek && G.st === 'konec') {
          const r = G.ulovek, x0 = fl[0], y0 = fl[1], wig = Math.sin(now * 16) > 0 ? 1 : -1;
          if (r.f[5] === 'bota') { R(x0 - 1.5 * q, y0 - 0.5 * q, 3 * q, 4 * q, OUT); R(x0 - 1 * q, y0, 2 * q, 3 * q, '#5a3a22'); R(x0 - 1 * q, y0 + 2.5 * q, 3.5 * q, 1.5 * q, '#4a2e1a'); }
          else if (r.f[5] === 'leknin') { R(x0 - 2.5 * q, y0, 5 * q, 2 * q, OUT); R(x0 - 2 * q, y0 + 0.3 * q, 4 * q, 1.4 * q, '#3f7a2a'); R(x0 - 0.5 * q, y0 - 0.8 * q, 1.5 * q, 1.2 * q, '#f0a8c8'); }
          else {
            const l = Math.max(6, Math.round(r.len * 16)), w = Math.max(2, Math.min(5, l / (r.druh === 'Úhoř' ? 8 : r.druh === 'Cejn' ? 2.5 : 3.5))), [, , , , , hb, bk, pl] = r.f;   // délka v bodech q (~2 px)
            const sir = (k) => { const f = k / l; return w * (f < 0.35 ? 0.45 + f / 0.35 * 0.55 : f < 0.85 ? 1 - (f - 0.35) / 0.5 * 0.65 : 0.35); };   // visí za tlamu: hlava, nejširší, ocasní násadec
            for (const ob of [1, 0]) for (let k = 0; k < l; k++) { const sw = sir(k); if (ob) R(x0 - sw / 2 * q - 1, y0 + k * q - 1, sw * q + 2, q + 2, OUT); else { R(x0 - sw / 2 * q, y0 + k * q, sw * q, q, bk); R(x0 - sw / 2 * q, y0 + k * q, Math.max(1, sw / 3 * q), q, hb); } }
            R(x0 + (wig * 0.4 - 1) * q - 1, y0 + l * q - 1, 2 * q + 2, 1.5 * q + 2, OUT); R(x0 + (wig * 0.4 - 1) * q, y0 + l * q, 2 * q, 1.5 * q, pl);   // ocas
            if (l > 5) R(x0 + sir(l * 0.45) / 2 * q, y0 + l * 0.45 * q, 0.7 * q, q, pl);                                                                 // ploutev
            R(x0 - 0.2 * q, y0 + 0.8 * q, Math.max(1, 0.5 * q), Math.max(1, 0.5 * q), '#111');   // oko
          }
        }
        // míření: kam splávek dopadne (zelený kruh, na souš červený křížek) a oblouk letu
        if (G.st === 'mir' && !winter) {
          const [cx, cy] = S(G.cil.x, G.cil.y, gz(G.cil.x, G.cil.y)), c = G.cil.ok ? '#7cf09a' : '#ff5a4a';
          ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + cx) / 2, Math.min(ty, cy) - 2.5 * mpx, cx, cy); ctx.stroke(); ctx.setLineDash([]);
          ctx.lineWidth = 2; ctx.beginPath();
          if (G.cil.ok) ctx.ellipse(cx, cy, 0.8 * mpx + 2, 0.4 * mpx + 1, 0, 0, 7);
          else { const q = 0.5 * mpx + 3; ctx.moveTo(cx - q, cy - q / 2); ctx.lineTo(cx + q, cy + q / 2); ctx.moveTo(cx + q, cy - q / 2); ctx.lineTo(cx - q, cy + q / 2); }
          ctx.stroke();
        }
        // ukazatel napětí vlasce vedle hráče
        if (G.st === 'boj') {
          const [X, Y] = S(P.x, P.y, z + 1), bx = X - 22, by = Y - 44, n = Math.min(1, G.s.nap);
          R(bx - 1, by - 1, 8, 42, OUT); R(bx, by, 6, 40, '#3a3d44');
          R(bx, by + 40 * (1 - n), 6, 40 * n, n > 0.75 ? '#e8402a' : n > 0.45 ? '#f2c230' : '#4ab04a');
          R(bx - 2, by + 40 * 0.25, 10, 1, '#f2f0ea');
        }
        // kamera mezi hráčem a splávkem, panel
        const cf = G.st === 'vesla' ? P : G.st === 'mir' && !winter ? G.cil : G.st === 'boj' && !winter ? { x: P.x + d[0] * G.s.d, y: P.y + d[1] * G.s.d } : G.cil && G.st !== 'konec' ? G.cil : P;
        const [fx, fy] = toImg(P.x * 0.6 + cf.x * 0.4, P.y * 0.6 + cf.y * 0.4, z);
        api.panTo(fx, fy + panOff / view.sx, undefined, false);   // spodek obrazovky zakrývá ovládání: hráč a splávek doprostřed zbytku
        const sk = `Úlovek ${G.n} ks, ${kg(G.sum)} kg · rekord ${kg(G.best)} kg · `;
        const m = matchMedia('(max-width:640px)').matches;   // telefon: bez popisků kláves, ovládá se tlačítky
        const T = G.st === 'vesla' ? `${G.msg ? G.msg + ' ' : ''}${m ? 'Veslování: ▲▼ vpřed a zpět, ◀▶ zatáčení, Zakotvit.' : 'Veslování: ↑ vpřed, ↓ zpět, ←→ zatáčení, mezerník zakotví.'}`
          : now - G.t0 < 4 ? (m ? (winter ? 'Ilustrační rybaření na ledu.' : 'Ilustrační rybaření: ryby berou hlavně u hejn (šplouchání).') : winter ? 'Ilustrační rybaření na ledu: mezerník spustí nástrahu do díry a zasekne, ↑ nebo mezerník navíjí, Esc konec'
          : 'Ilustrační rybaření: ryby berou hlavně u hejn (šplouchání), ←→ směr, ↑↓ délka, mezerník nahodí a zasekne, ↑ nebo mezerník navíjí, Esc konec')
          : G.st === 'mir' ? (G.msg ? G.msg + ' ' : '') + (winter ? (m ? 'Spusť nástrahu do díry.' : 'Mezerník spustí nástrahu do díry.') : `Nahození ${Math.round(G.cil.L)} m${G.cil.ok ? '' : ', tam je souš'}.`)
            : G.st === 'hod' || G.st === 'ceka' ? (privlac(winter) ? (m ? 'Přívlač: drž naviják, dravec udeří za jízdy, pak hned zasekni.' : 'Přívlač: drž ↑ a navíjej, dravec udeří za jízdy, pak hned zasekni.') : (G.navij ? 'Navíjíš splávek k sobě. ' : 'Čekáš na záběr, zasekni, až splávek zmizí. ') + (m ? '' : winter ? '(↓ navine zpět)' : '(↑↓ drž = navíjet)'))
              : G.st === 'kluje' ? 'Ryba okusuje… ještě ne!'
                : G.st === 'zaber' ? 'ZÁBĚR! Zasekni!'
                  : G.st === 'boj' ? (G.s.nap > 0.75 ? 'Povol, vlasec to nevydrží!' : (m ? 'Zdoláváš: drž naviják, ale s přestávkami.' : 'Zdoláváš: drž mezerník nebo ↑, ale s přestávkami.'))
                    : (m ? `${G.msg} Znovu, nebo ◀▶ ${G.lodka ? 'zvednout kotvu' : 'jiné místo'}.` : `${G.msg} Mezerník: znovu, ←→ ${G.lodka ? 'zvednout kotvu' : 'jiné místo'}.`);
        if (sk + T !== G.hudT) { G.hudT = sk + T; hra.hud(G.hudT); }
        const h = G.st === 'zaber' ? (m ? 'ZASEKNI!' : 'ZASEKNI! (mezerník)') : NAPOVEDA;
        if (h !== G.hint) hra.hint(G.hint = h);
        ukazPult(G, winter);
      }, { layer: 'world' });
    },
  });
})();
