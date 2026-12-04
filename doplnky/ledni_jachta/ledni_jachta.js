// Doplněk „Lední jachta“: minihra na zamrzlém jezeře (zimní obdoba řízení parníku). Závod na čas: ze startu kolem praporků
// v pořadí a zpátky do cíle. Rychlost podle úhlu k větru (proti větru do ~45° jachta stojí, nejrychlejší napříč až mírně
// po větru), na ledu jachta klouže a smýká se; na tenkém ledu se propadne. Hraje se jen v zimě ve dne bez deště (sněžit
// může), voda a ostatní provoz na ledu (bruslaři, jachty, kiteři) jsou z doplňku lode. Ilustrační hra, na led se smí jen
// v mrazivé zimě.
(() => {
  const ID = 'ledni_jachta';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-ledni_jachta.mjs)
  // WD = jednotkový vektor ve světě, kam vítr fouká (jako lode.js), h = směr jachty; NOGO stejný mrtvý úhel jako plachetnice v lode.js
  const NOGO = 0.8, PEAK = 1.75;
  // podíl největší rychlosti 0–1: proti větru 0, nejvíc napříč až mírně po větru (~100°), přímo po větru zhruba polovina
  const uhel = (h, WD) => Math.acos(Math.max(-1, Math.min(1, -(Math.cos(h) * WD[0] + Math.sin(h) * WD[1]))));   // úhel od směru, odkud vítr fouká
  const polara = (h, WD) => {
    const a = uhel(h, WD);
    return a < NOGO ? 0 : a < PEAK ? Math.sin((a - NOGO) / (PEAK - NOGO) * Math.PI / 2) : 1 - 0.5 * (a - PEAK) / (Math.PI - PEAK);
  };
  // start a praporky (T.boje): mřížka po `krok` m na vodě aspoň `mg` od břehu do `R` od bodu nejblíž těžišti vody (start a cíl), praporky
  // nejvzdálenějším výběrem (aspoň `mg` od sebe i od startu), seřazené dokola kolem startu. Bez náhody: všichni mají stejnou trať.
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
  // tenký led: 2–4 skvrny 15–30 m podle trati (bez náhody), kousek vedle přímé spojnice praporků, ať láká ji zkrátit;
  // ne přes praporek, aspoň r od břehu a od sebe
  const tenky = (A, T) => {
    const body = [T.start, ...T.boje, T.start], m = body.length - 1, seed = Math.round(T.start[0] + T.start[1] * 7);
    const rnd = (i) => { const x = Math.sin((seed + i) * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const n = 2 + Math.floor(rnd(0) * 3), k0 = Math.floor(rnd(1) * m), P = [];
    for (let j = 0; j < 2 * m && P.length < n; j++) {
      const [a, b] = [body[(k0 + j) % m], body[(k0 + j) % m + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const r = 15 + 15 * rnd(j + 2), t = 0.35 + 0.3 * rnd(j + 20), o = (r + 3) * (rnd(j + 40) < 0.5 ? 1 : -1);   // druhé kolo (j ≥ m) zkusí jiné místo
      const x = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / L * o, y = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / L * o;
      if (!A.inside(x, y) || A.dist(x, y) < r || body.some((q) => Math.hypot(q[0] - x, q[1] - y) < r + 20)
        || P.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r + 10)) continue;
      P.push({ x, y, r });
    }
    return P;
  };
  const naTenkem = (P, x, y) => P.some((p) => Math.hypot(x - p.x, y - p.y) < p.r);
  // prolomení: na tenkém ledu déle než 1,2 s, nebo pomalu (pod 4 m/s) déle než 0,3 s; rychlý průjezd okrajem vydrží
  // otěž 0 = plachta úplně povolená, 1 = přitažená; nejlepší přitažená na ostro (45°), napůl napříč (90°), povolená po větru (od 150°)
  const optOtez = (a) => a <= Math.PI / 4 ? 0.9 : a <= Math.PI / 2 ? 0.9 - 0.35 * (a - Math.PI / 4) / (Math.PI / 4) : Math.max(0.15, 0.55 - 0.4 * (a - Math.PI / 2) / (Math.PI / 3));
  // rychlost podle otěže: v optimu 1, plynule dolů na 0,45 o půl rozsahu vedle
  const trimF = (o, opt) => 0.45 + 0.55 * Math.cos(Math.min(1, Math.abs(o - opt) / 0.5) * Math.PI / 2);
  const LED_T = 1.2, LED_V = 4;
  const prolom = (tl, sp) => tl > LED_T || (tl > 0.3 && sp < LED_V);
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
  const R_HIT = { br: 1.8, kt: 2.5, lj: 3.5 };
  const COL = [42, 163, 107];                              // jachta hráče zelená (ostatní na ledu jsou červené, modré, žluté, bílé)
  const CIZI = [138, 76, 196];                             // jachty jiných živých hráčů fialové

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const lode = () => api.getLib('lode');               // lode registruje knihovnu až ve svém onInit
      const { toImg, gz } = api;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      const windOf = (w) => w && Number.isFinite(w.strength) && Number.isFinite(w.dx) && Number.isFinite(w.dy) ? w : null;   // převod větru jako v lode.js
      let WD = [0.7071, -0.7071], windSt = 1, SW = [1, 0];   // SW = vítr na obrazovce (kam fouká)
      const setWind = (w) => { if (!w) return; windSt = w.strength; SW = [w.dx, w.dy]; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l]; };

      let T = null, P = [], s = null;                     // trať a tenký led (jednou) a stav jízdy
      const NAPOVEDA = '◀ ▶ kormidlo · ▲ ▼ přitáhnout a povolit plachtu · mezerník brzda · proti větru nejede · tmavý led je tenký · Esc konec';
      const NAP = 'Otěží (▲ ▼) drž plachtu v zeleném pásmu. Proti větru nejede, na tmavém tenkém ledu se propadneš. Objeď všechny praporky. Esc konec.';
      const novy = () => {
        zivi?.konec();                                     // nový start: ostatním zmizí, skok na start pak server nebere za podvod
        s = { x: T.start[0], y: T.start[1], h: Math.atan2(WD[1], WD[0]) + Math.PI / 2, vx: 0, vy: 0, i: 0, t: 0, pen: 0, tl: 0, otez: 0.5, cil: 0, acc: 0, tr: 0, trO: 0, trT: 0, sprej: [], spA: 0, msg: NAPOVEDA, msgT: 5, stopa: [], pady: [], praskl: [], konec: null, zoom: !!s, text: '', best: rekord() };
        hra.hint(NAP);
      };
      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '⛵', nazev: 'Lední jachta', napoveda: NAP,
        klavesy: { left: 'kormidlo', right: 'kormidlo', up: 'přitáhnout plachtu', down: 'povolit plachtu', action: 'brzda' },
        zebricek: { nizsi: true, fmt },
        popis: () => { const b = rekord(); return `Závod lední jachty kolem praporků na zamrzlém jezeře.${b !== null ? ` Rekord ${fmt(b)}.` : ''}`; },
        kdy: 'Jen v zimě (zamrzlé jezero), ve dne a bez deště.',
        led: true,                                          // otevřená voda v zimě: led jen po dobu hry (knihovna minihra)
        dostupna: () => { const e = api.getEnvironment(); return e.season === 'winter' && e.night < 0.3 && e.weather !== 'rain' && !!lode()?.voda; },
        onStart() {
          if (!T && (T = trat(lode().voda, 5, 50, 350, 25))) P = tenky(lode().voda, T);
          if (!T) { s = null; hra.hud('Na jezeře není místo na trať.'); hra.hint('Jezero je na závod moc malé. Esc konec.'); return; }
          s = null; novy();
        },
        onStop() { s = null; zivi?.konec(); },
      });
      // rekord: nejkratší čas v s (null = žádný); dřív se ukládalo 100000 − desetiny sekundy, jednou se převede
      try { const k = 'izomapa-minihra-' + ID, v = +localStorage.getItem(k); if (v > 50000) localStorage.setItem(k, String((100000 - v) / 10)); } catch {}
      const rekord = (sec) => hra.best(sec, { nizsi: true });
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoJachta = () => ({ s, T, P, WD, windSt });   // zkoušení: stav jízdy (s jde i měnit)
      const zprava = (m, t = 2.5) => { s.msg = m; s.msgT = t; };
      window.addEventListener('keydown', (e) => {          // po propadnutí Enter nebo mezerník = znovu (po chvíli, ať držený mezerník nezačne hned)
        if (hra.active && s?.konec && !e.repeat && (e.code === 'Enter' || e.code === 'Space') && Date.now() - s.konec.d > 1500) novy();
      }, true);

      // ovládání jako na jachtě: kormidelní páka (táhnout, nebo držet půlku), otěž plachty, brzda a větrník (vítr vůči jachtě
      // a plachta); klávesy fungují dál. Každé tlačítko drží jen jeden prst (pointerId), druhý ho nemůže nechat viset.
      const E = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };
      const BOX = 'background:var(--panel,#232d42);border:2px solid var(--edge,#3a4762);box-sizing:border-box';
      const pult = E('div', 'display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;touch-action:none');
      const vit = E('div', `display:grid;justify-items:center;gap:1px;padding:3px 4px;${BOX};width:72px;font-size:.64rem;line-height:1.1;text-align:center`);
      vit.title = 'Větrný rukáv: míří, kam vítr fouká (jako na mapě), za slabého větru visí; pod ním plachta';
      // rukáv: červenobílý kužel od vršku tyče (0, 0) doprava, natáčí se celou skupinou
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
      const prit = tlac('⛵ Přitáhnout', 'up', 'Otěž: drž = přitahuje plachtu (↑)'), povol = tlac('Povolit ⛵', 'down', 'Otěž: drž = povoluje plachtu (↓)'), brzda = tlac('▼ Brzda', 'action', 'Ostruha brzdí (mezerník)');
      // otěž: vlevo přitažená, vpravo povolená, zelené pásmo = nejlepší nastavení pro úhel k větru
      const lis = E('div', `position:relative;width:56px;height:14px;${BOX}`), zona = E('div', 'position:absolute;top:0;bottom:0;background:#3aa86b'), znac = E('div', 'position:absolute;top:-4px;bottom:-4px;width:4px;margin-left:-2px;background:#f2f0ea;border:1px solid #1b1c22');
      lis.title = 'Otěž: vlevo přitažená, vpravo povolená; drž ji v zeleném'; lis.append(zona, znac);
      const ot = E('div', 'display:flex;align-items:center;gap:6px'); ot.append(prit, lis, povol);
      const tl = E('div', 'display:grid;gap:6px;justify-items:center'); tl.append(ot, brzda);
      const znovu = E('button', '', '↺ Znovu'); znovu.type = 'button'; znovu.className = 'px-btn'; znovu.hidden = true;
      znovu.addEventListener('click', () => { if (s?.konec) novy(); });
      // rychloměr: km/h, pruh rychlosti, slabá značka = rychlost, kam plachta a kurz jachtu ženou, ▲▼ zrychluje / zpomaluje
      const rych = E('div', `display:grid;justify-items:center;gap:3px;padding:4px 6px;${BOX};width:96px;font-size:.7rem`);
      rych.innerHTML = '<div><b style="font-size:1rem;font-weight:600">0</b> km/h <span style="display:inline-block;width:1em;font-weight:700"></span></div>';
      const rychB = E('div', 'position:relative;width:84px;height:8px;background:#141a28;border:1px solid #3a4762'), rychF = E('div', 'position:absolute;left:0;top:0;bottom:0;background:#d4a64a'), rychC = E('div', 'position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:rgba(255,255,255,.55)');
      rychB.append(rychF, rychC); rych.append(rychB); rych.title = 'Rychlost; světlá značka = kam ji žene plachta a kurz; ▲ zrychluje, ▼ zpomaluje';
      const rychN = rych.querySelector('b'), rychT = rych.querySelector('span');
      pult.className = 'pj-pult'; vit.classList.add('pj-vit'); paka.classList.add('pj-paka'); rych.classList.add('pj-rych'); tl.classList.add('pj-tl'); ot.classList.add('pj-ot'); lis.classList.add('pj-lis');
      prit.classList.add('pj-b', 'pj-prit'); povol.classList.add('pj-b', 'pj-povol'); brzda.classList.add('pj-b', 'pj-dalsi'); znovu.classList.add('pj-znovu');
      const pjCss = document.createElement('style'); pjCss.textContent = `@media (max-width:640px){
.pj-pult{display:grid!important;grid-template-columns:repeat(24,minmax(0,1fr));gap:6px!important;align-items:stretch!important}
.pj-vit{grid-column:span 8;width:auto!important;padding:2px!important}.pj-vit svg{width:40px;height:40px}
.pj-paka{grid-column:span 9;width:auto!important;height:auto!important;min-height:64px}
.pj-rych{grid-column:span 7;width:auto!important}.pj-rych>div:last-child{width:auto!important;justify-self:stretch}
.pj-tl,.pj-ot{display:contents!important}.pj-tl[hidden],.pj-ot[hidden]{display:none!important}
.pj-pult .px-btn.pj-b{height:48px!important;min-width:44px;padding:0 4px!important}
.pj-prit,.pj-povol{grid-column:span 7}.pj-lis{grid-column:span 4;width:auto!important;align-self:center}.pj-dalsi{grid-column:span 6}
.pj-vyber{grid-column:1/-1}.pj-znovu{grid-column:1/-1;min-height:48px}
}`; pult.append(pjCss);   // telefon: dvě řady, tlačítka aspoň 44 px (inline styly přebíjí !important)
      pult.append(vit, paka, rych, tl, znovu); hra.ovladani(pult);
      if (pult.lastChild.classList.contains('minihra-kl')) pult.lastChild.style.cssText = 'flex-basis:100%;grid-auto-flow:column;justify-content:center;gap:14px;padding:0';   // popisky kláves jedním řádkem pod ovládáním (na mobilu je CSS skryje)
      let pultSt = '';
      const ukazPult = () => {                            // DOM jen při změně (volá se každý snímek)
        const k = hra.keys, kon = !!s?.konec, l = k.left && !k.right, r = k.right && !k.left;
        // rukáv: směr na obrazovce (kam fouká), za slabého větru (síla 1 ≈ 3 m/s) kratší a svěšený dolů
        const f = Math.min(1, Math.max(0.3, windSt / 1.6)), sl = Math.hypot(SW[0], SW[1]) || 1, vx = f * SW[0] / sl, vy = f * SW[1] / sl + (1 - f);
        const rot = Math.round(Math.atan2(vy, vx) * 18 / Math.PI) * 10, sc = (0.5 + 0.5 * f).toFixed(1), ms = (windSt * 3).toFixed(1).replace('.', ',');
        const opt = optOtez(uhel(s.h, WD)), o = s.otez, pl = polara(s.h, WD) === 0 ? 'mrtvý úhel' : o < opt - 0.1 ? 'přitáhni' : o > opt + 0.1 ? 'povol' : 'dobře';
        const zo = Math.round((1 - opt) * 50) * 2, oz = Math.round((1 - o) * 50) * 2;   // po 2 % ať se DOM nemění každý snímek
        const vm = Math.min(22, 8 + 7 * windSt), km = Math.round(Math.hypot(s.vx, s.vy) * 3.6), rf = Math.round(Math.min(1, Math.hypot(s.vx, s.vy) / vm) * 50) * 2, rc = Math.round(Math.min(1, s.cil / vm) * 50) * 2;
        const st = `${kon}${l}${r}${k.up}${k.down}${k.action}${rot}${sc}${ms}${pl}${zo}${oz}${km}|${rf}|${rc}|${s.tr}`;
        if (st === pultSt) return; pultSt = st;
        znovu.hidden = !kon; vit.hidden = paka.hidden = tl.hidden = rych.hidden = kon;
        rychN.textContent = km; rychF.style.width = `${rf}%`; rychC.style.left = `${rc}%`;
        rychT.textContent = s.tr > 0 ? '▲' : s.tr < 0 ? '▼' : ''; rychT.style.color = s.tr > 0 ? '#5fd38d' : '#ff6a5a';
        knob.style.transform = `translateX(${l ? -36 : r ? 36 : 0}px)`;
        prit.style.background = k.up ? 'var(--tile,#c9583b)' : ''; povol.style.background = k.down ? 'var(--tile,#c9583b)' : ''; brzda.style.background = k.action ? 'var(--tile,#c9583b)' : '';
        zona.style.left = `${Math.max(0, zo - 10)}%`; zona.style.width = `${Math.min(100, zo + 10) - Math.max(0, zo - 10)}%`; znac.style.left = `${oz}%`;
        vitG.setAttribute('transform', `rotate(${rot}) scale(${sc} 1)`); vitV.textContent = `vítr ${ms} m/s`;
        vitT.textContent = `plachta: ${pl}`; vitT.style.color = pl === 'mrtvý úhel' ? '#ff8a6a' : '';
      };

      function krok(dt, now) {
        const L = lode(), V = L.voda, k = hra.keys;
        s.otez = Math.min(1, Math.max(0, s.otez + ((k.up ? 1 : 0) - (k.down ? 1 : 0)) * 0.6 * dt));
        const vmax = Math.min(22, 8 + 7 * windSt) * trimF(s.otez, optOtez(uhel(s.h, WD)));   // zhruba 2–3× rychlost větru (síla 1 ≈ 3 m/s), se špatně nastavenou plachtou méně
        const sp = Math.hypot(s.vx, s.vy);
        s.h += ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * 1.6 * (0.4 + 0.6 * Math.min(1, sp / 5)) * dt;   // i na místě jde trochu natočit
        const cx = Math.cos(s.h), cy = Math.sin(s.h);
        let u = s.vx * cx + s.vy * cy, w = -s.vx * cy + s.vy * cx;   // rychlost podél jachty a napříč (smyk)
        const cil = vmax * polara(s.h, WD);
        u += (cil - u) * (u < cil ? 0.4 : 0.12) * dt;           // rozjezd a volné doklouzání po ledu
        if (k.action) u = Math.max(0, u - 8 * dt);             // ostruha
        w *= Math.exp(-1.8 * dt);                              // boční smyk odeznívá pomalu
        s.vx = u * cx - w * cy; s.vy = u * cy + w * cx;
        // vyhlazené zrychlení (~0,5 s) a trend s hysterezí; hláška jen když nový trend vydrží přes 1 s
        const sp2 = Math.hypot(s.vx, s.vy); s.cil = cil; s.acc += ((sp2 - sp) / Math.max(dt, 1e-3) - s.acc) * Math.min(1, dt * 2);
        s.tr = s.acc > 0.3 ? 1 : s.acc < -0.3 ? -1 : Math.abs(s.acc) < 0.1 ? 0 : s.tr;
        if (s.tr && s.tr !== s.trO) { s.trT += dt; if (s.trT > 1) { s.trO = s.tr; s.trT = 0; if (s.tr > 0) zprava('Zrychluješ', 1.2); else if (!k.action && sp2 > 1) zprava('Zpomaluješ – uprav plachtu', 1.5); } } else { s.trT = 0; if (!s.tr) s.trO = 0; }
        // tříšť ledu od zadních bruslí: víc s rychlostí, při zrychlování ještě víc
        s.spA += sp2 * dt * 3 * (s.tr > 0 ? 1.7 : 1);
        for (; s.spA >= 1; s.spA--) { const bk = Math.random() < 0.5 ? -2.2 : 2.2, r1 = Math.random() - 0.5;
          s.sprej.push({ x: s.x - cx * 1.1 - cy * bk, y: s.y - cy * 1.1 + cx * bk, z: 0.1, vx: -cx * sp2 * 0.15 - cy * r1 * 3, vy: -cy * sp2 * 0.15 + cx * r1 * 3, vz: 1 + Math.random() * 1.5 + sp2 * 0.08, a: 0 }); }
        for (const q of s.sprej) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 9.8 * dt; q.a += dt; }
        s.sprej = s.sprej.filter((q) => q.z > 0 && q.a < 0.8).slice(-150);
        const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
        if (!V.inside(nx, ny) || V.dist(nx, ny) < 4) {        // břeh: stop na posledním místě na ledu
          if (sp > 1) zprava('Náraz do břehu! Otoč se zpátky na led.');
          s.vx = s.vy = 0;
        } else {
          const d = Math.hypot(nx - s.x, ny - s.y); s.x = nx; s.y = ny; s.dd = (s.dd || 0) + d;
          if (s.dd > 1.2) { s.dd = 0; s.stopa.push([s.x, s.y, s.h, now]); if (s.stopa.length > 200) s.stopa.shift(); }
        }
        if (naTenkem(P, s.x, s.y)) {                           // tenký led praská pod jachtou; dlouho nebo pomalu na něm = propadne se
          s.tl += dt;
          const q = s.praskl.at(-1);
          if (!q || Math.hypot(q[0] - s.x, q[1] - s.y) > 2.5) { s.praskl.push([s.x, s.y, now]); if (s.praskl.length > 80) s.praskl.shift(); }
          if (prolom(s.tl, sp)) {
            s.konec = { t: now, d: Date.now(), x: s.x, y: s.y }; s.vx = s.vy = 0;
            zprava('Propadl ses ledem. Na tenký led nejezdi.', 1e9); zivi?.konec(); hra.hint('Tmavý led je tenký. Enter nebo Znovu = nový závod, Esc konec.');
            return;
          }
          zprava('Led praská! Rychle z tmavého ledu pryč.', 0.8);
        } else s.tl = Math.max(0, s.tl - dt);
        for (const o of L.led) {                               // srážka s bruslařem, jachtou nebo kiterem: +5 s, ten se na chvíli svalí
          if (o.skryt_do > Date.now() || Math.hypot(o.x - s.x, o.y - s.y) > (R_HIT[o.kind] ?? 2) || sp < 2) continue;
          o.skryt_do = Date.now() + 15000; s.pen += 5; s.vx *= 0.4; s.vy *= 0.4;
          s.pady.push({ kind: o.kind, x: o.x, y: o.y, h: o.h, c: o.c, oi: o.oi, t: now, do: o.skryt_do });
          zprava(o.kind === 'br' ? 'Srazil jsi bruslaře! +5 s' : 'Srážka! +5 s');
        }
        s.t += dt; s.msgT -= dt;
        const tg = s.i < T.boje.length ? T.boje[s.i] : T.start;
        if (Math.hypot(tg[0] - s.x, tg[1] - s.y) < 14) {
          if (s.i < T.boje.length) { s.i++; zprava(`Praporek ${s.i} ✓`, 1.5); } else {
            const cas = s.t + s.pen, b = s.best; s.best = rekord(cas); hra.vysledek(Math.round(cas * 10) / 10);
            zprava(b === null || cas < b ? `Cíl ${fmt(cas)} · nový rekord!` : `Cíl ${fmt(cas)}`, 4);
            s.i = 0; s.t = 0; s.pen = 0;
          }
        }
      }

      // jachta (hráče i cizí: j = {x, y, h, otez}): trup z lode.js, plachtu kreslí hra podle otěže (sprite v lode.js má plachtu jen v jedné poloze, ta se vystřihne)
      const jachta = (ctx, view, j, barva) => {
        const { sx, ox, oy } = view;
        const strana = Math.cos(j.h) * -WD[1] + Math.sin(j.h) * WD[0] < 0 ? 'jR' : 'jL', lod = { kind: strana, c: barva, x: j.x, y: j.y, h: j.h };
        const sd = strana === 'jR' ? 1 : -1, g0 = gz(j.x, j.y), hi = ((Math.round(j.h / (Math.PI / 16)) % 32) + 32) % 32, hx = Math.cos(hi * Math.PI / 16), hy = Math.sin(hi * Math.PI / 16);   // 32 směrů jako sprite v lode.js
        const PJ = (a, b, z) => { const p = toImg(j.x + hx * a - hy * b, j.y + hy * a + hx * b, g0 + z); return [ox + p[0] * sx, oy + p[1] * sx]; };   // a podél trupu, b napříč (lode.js)
        ctx.save(); ctx.beginPath(); ctx.rect(-1e4, -1e4, 3e4, 3e4);   // ze spritu vystřihnout plachtu a stěžeň (obrys z modelu v lode.js)
        const st = [PJ(0.95, 0, 0.8), PJ(0.95, 0, 7.1), PJ(0.11, sd * 0.15, 7.0), PJ(-2.45, sd * 0.78, 1.95), PJ(-2.45, sd * 0.78, 0.8)], c0 = st.reduce((q, p) => [q[0] + p[0] / 5, q[1] + p[1] / 5], [0, 0]);
        st.forEach(([x, y], i) => { const d = Math.hypot(x - c0[0], y - c0[1]) || 1, e = i % 4 ? 2 + 2 * sx : 0;   // o obrys větší, spodní rohy ne (jezdec pod plachtou)
          ctx[i ? 'lineTo' : 'moveTo'](x + (x - c0[0]) / d * e, y + (y - c0[1]) / d * e); });
        ctx.closePath(); ctx.clip('evenodd'); lode().drawShip(ctx, view, lod); ctx.restore();
        // plachta: ráhno ~10° od osy přitažená až ~75° povolená na závětrnou stranu, povolená vydutá, přitažená plochá;
        // daleko od optima nebo v mrtvém úhlu třepotá (kmitající zadní lem)
        const a = uhel(j.h, WD), oq = Math.round(j.otez * 12), o = oq / 12, mrtvy = a < NOGO, be = (10 + 65 * (1 - o)) * Math.PI / 180, cb = Math.cos(be), sb = Math.sin(be);
        const tq = Math.round((mrtvy ? 1 : Math.min(1, Math.max(0, (Math.abs(j.otez - optOtez(a)) - 0.15) / 0.25))) * 4), tre = tq / 4, fr = tq ? Math.floor(view.now / 110) % 3 : 0, tt = fr * 0.4;   // třepotání: 3 snímky
        const dep = (0.12 + 0.55 * (1 - o)) * (1 - 0.7 * tre), na = sb, nb = sd * cb, L = 3.1, zf = 0.85, zt = 6.9, M = 0.92;   // (na, nb) = kolmo k ráhnu na závětří
        const bod = (bu, v, d) => { const w = d * dep + tre * 0.22 * Math.sin(tt * 26 + v * 11) * v; return PJ(M - L * cb * bu + na * w, sd * L * sb * bu + nb * w, zf + (zt - zf) * v); };
        const [X0, Y0] = PJ(0, 0, 0), dl = (q) => Math.hypot(q[0] - X0, q[1] - Y0), R = 11 * Math.max(dl(PJ(0, 0, 1)), dl(PJ(1, 0, 0)), dl(PJ(0, 1, 0)));
        pixel(ctx, view, X0, Y0, R, `j|${hi}|${oq}|${tq}|${fr}|${sd}|${barva}`, ['#f6f6f0', '#d9dad3', '#dcdcd4', barva, '#9aa0a6', '#1b1c22'], (ctx, k) => {
          const N = 8, obr = [];
          for (let i = 0; i <= N; i++) obr.push(bod(i / N, 0, Math.sin(Math.PI * i / N)));                // spodní lem po ráhnu
          for (let i = 1; i <= N; i++) { const v = i / N; obr.push(bod(1 - v, v, 0.8 * Math.sin(Math.PI * v))); }   // zadní lem k vršku stěžně
          const pl = obr.reduce((s, p, i) => { const q = obr[(i + 1) % obr.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);   // stinná strana plachty
          ctx.fillStyle = tre > 0.5 ? '#dcdcd4' : pl * sd < 0 ? '#d9dad3' : '#f6f6f0'; ctx.beginPath(); obr.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fill();
          return (cara) => {                              // pruh vydutí, stěžeň a ráhno po bodech přes plachtu
            ctx.fillStyle = `rgb(${barva})`; cara(Array.from({ length: N + 1 }, (_, i) => bod(0.5 * i / N, 0.45, 1.6 * Math.sin(Math.PI * i / N) * (1 - 0.45))));
            ctx.fillStyle = '#9aa0a6'; cara([PJ(M, 0, 0.5), PJ(M, 0, 7.1)]);
            ctx.fillStyle = '#1b1c22'; cara([PJ(M, 0, zf), bod(1, 0, 0)]);
          };
        });
      };

      // cizí jachta (živí hráči): fialová, s plachtou podle poslané otěže
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        if (!lode()?.drawShip) return;
        setWind(windOf(view.wind));
        jachta(ctx, view, { x: h.x, y: h.y, h: Number.isFinite(h.extra?.h) ? h.extra.h : h.smer, otez: Number.isFinite(h.extra?.o) ? h.extra.o : 0.5 }, CIZI);
        return 8;
      });

      api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const dt = Math.min(0.1, view.dt || 0), now = view.now, { sx, ox, oy } = view;
        setWind(windOf(view.wind));
        if (!s.konec) krok(dt, now);
        // ostatním: kurz po ledu (jachta se smýká), natočení a otěž v extra hrubě, ať se kvůli nim neposílá pořád
        if (zivi && !s.konec) { const v = Math.hypot(s.vx, s.vy); zivi.posli({ hra: ID, x: s.x, y: s.y, smer: v > 0.3 ? Math.atan2(s.vy, s.vx) : s.h, v, extra: { h: Math.round(s.h * 5) / 5, o: Math.round(s.otez * 4) / 4 } }); }
        if (!s.zoom) { s.zoom = true; const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y)); api.panTo(ix, iy, api.getView().zoom * 2 / sx, false); }   // na startu přiblížit
        // kamera: jachta (kousek před ní) uprostřed místa nad panelem hry, ne pod ním
        const panT = Math.min(view.ch, (pult.closest('.minihra-panel') || pult.parentElement).getBoundingClientRect().top), [kx, ky] = toImg(s.x + s.vx * 1.5, s.y + s.vy * 1.5, gz(s.x, s.y));
        api.panTo(kx, ky + (view.ch - panT) / 2 / sx, undefined, false);
        const scr = (x, y, z = 0) => { const p = toImg(x, y, gz(x, y) + z); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx)]; };
        const u = Math.max(1, Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * sx);   // 10 cm v px obrazovky

        // tenký led: tmavší průsvitná skvrna s vlasovými prasklinami (bez náhody, pořád stejně)
        const rn = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
        const lomena = (pts) => pts.forEach(([x, y], k) => { const [X, Y] = scr(x, y); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
        ctx.lineWidth = 1;
        P.forEach((p, n) => {
          ctx.fillStyle = 'rgba(64,86,108,0.22)'; ctx.beginPath();
          lomena(Array.from({ length: 21 }, (_, k) => { const a = k * Math.PI / 10, r = p.r * (0.88 + 0.12 * Math.sin(a * 3 + n * 2)); return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r]; }));
          ctx.fill(); ctx.strokeStyle = 'rgba(40,58,76,0.45)'; ctx.beginPath();
          for (let c = 0; c < 6; c++) {                       // prasklina: lomená čára od středu ven
            let a = rn(n * 50 + c) * 6.283, d = p.r * 0.15 * rn(n * 50 + c + 9); const pts = [];
            for (let z = 0; z <= 3; z++) { pts.push([p.x + Math.cos(a) * d, p.y + Math.sin(a) * d]); a += (rn(n * 50 + c * 7 + z) - 0.5) * 0.9; d += p.r * 0.22; }
            lomena(pts);
          }
          ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(30,44,58,0.75)'; ctx.beginPath();   // praskliny pod jachtou: tři krátké lomené čáry, zmizí za 20 s
        for (const [x, y, t] of s.praskl) if (now - t < 20000) for (let c = 0; c < 3; c++) {
          const a = rn(x * 3 + y + c) * 6.283, L = 1.5 + 2 * rn(x + y * 3 + c);
          lomena([[x, y], [x + Math.cos(a) * L / 2 + 0.4, y + Math.sin(a) * L / 2], [x + Math.cos(a + 0.4) * L, y + Math.sin(a + 0.4) * L]]);
        }
        ctx.stroke();

        // stopa: dvě rýhy po zadních bruslích, mizí za 10 s
        const q = Math.max(1, Math.round(sx)), sn = (v, o) => Math.round(o + Math.round((v - o) / Math.max(1, sx)) * Math.max(1, sx));   // čtverečky na mřížce mapy
        ctx.fillStyle = '#6f8aa3';
        for (const [x, y, h, t] of s.stopa) {
          const a = 1 - (now - t) / 10000; if (a <= 0) continue;
          ctx.globalAlpha = 0.55 * a;
          for (const tt of [-2.2, 2.2]) { const [X, Y] = scr(x - Math.cos(h) * 1.1 - Math.sin(h) * tt, y - Math.sin(h) * 1.1 + Math.cos(h) * tt); ctx.fillRect(sn(X, ox), sn(Y, oy), q * 2, q); }
        }
        ctx.fillStyle = '#f4fbff';
        for (const p of s.sprej) { const [X, Y] = scr(p.x, p.y, p.z); ctx.globalAlpha = 0.9 * (1 - p.a / 0.8); ctx.fillRect(sn(X, ox), sn(Y, oy), 2 * q, 2 * q); }
        ctx.globalAlpha = 1;

        // trasa: slabá přerušovaná čára od jachty přes zbývající praporky do cíle
        const fu = Math.max(2, u * 1.5);                      // praporky a start zvětšené, ať jsou vidět i oddálené
        if (!s.konec) {
          ctx.save(); ctx.setLineDash([Math.round(3 * fu), Math.round(3 * fu)]); ctx.lineWidth = Math.max(1.5, fu * 0.75); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath();
          lomena([[s.x, s.y], ...T.boje.slice(s.i), T.start]); ctx.stroke(); ctx.restore();
        }

        // start a cíl (černobílá tyč s šachovnicovým praporkem) a praporky (oranžové na tyči 2 m, vlají po větru; další na řadě
        // žlutý, vlaje víc, má číslo a kruh; projeté šedé a průhledné)
        const blik = Math.floor(now / 400) % 2, po = SW[0] < 0 ? -1 : 1;   // praporky vlají po větru (vlevo nebo vpravo na obrazovce)
        const tyc = (x, y, c1, c2, vys) => {
          const [X, Y] = scr(x, y), w = Math.max(2, Math.round(fu * 1.5)), hh = Math.round(fu * vys);
          ctx.fillStyle = 'rgba(27,28,34,0.3)'; ctx.fillRect(X - 3 * w, Y - 1, 6 * w, Math.max(2, w));   // stín u paty
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - w / 2 - 1, Y - hh - 1, w + 2, hh + 2);
          for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? c2 : c1; ctx.fillRect(X - w / 2, Y - hh + Math.round(k * hh / 4), w, Math.ceil(hh / 4)); }
          return [X, Y - hh, w];
        };
        const [fx, fy, fw] = tyc(T.start[0], T.start[1], '#f2f0ea', '#1b1c22', 24);
        const pw = Math.round(fu * 8) * po, ph = Math.round(fu * 5), fx0 = fx + po * fw / 2;
        ctx.fillStyle = '#1b1c22'; ctx.fillRect(Math.min(fx0, fx0 + pw) - 1, fy - 1, Math.abs(pw) + 2, ph + 2);
        for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { ctx.fillStyle = (a + b) % 2 ? '#1b1c22' : '#f2f0ea'; ctx.fillRect(Math.round(fx0 + a * pw / 4 + (po < 0 ? pw / 4 : 0)), fy + Math.round(b * ph / 2), Math.ceil(Math.abs(pw) / 4), Math.ceil(ph / 2)); }
        const kruh = ([x, y]) => {                           // kruh průjezdu (14 m) kolem cíle na řadě, na ledu jako elipsa
          ctx.strokeStyle = blik ? 'rgba(255,210,58,0.9)' : 'rgba(240,122,30,0.7)'; ctx.lineWidth = Math.max(1, Math.round(u * 2)); ctx.beginPath();
          lomena(Array.from({ length: 25 }, (_, k) => [x + Math.cos(k * Math.PI / 12) * 14, y + Math.sin(k * Math.PI / 12) * 14]));
          ctx.stroke();
        };
        if (s.i >= T.boje.length) kruh(T.start);
        T.boje.forEach((p, i) => {
          const dal = i === s.i, barva = i < s.i ? '#8d9399' : dal ? (blik ? '#ffe45a' : '#ffc21a') : '#ff5a1f';
          if (dal) kruh(p);
          ctx.globalAlpha = i < s.i ? 0.5 : 1;
          const [X, Y, w] = tyc(p[0], p[1], '#f2f0ea', '#d8352a', 20);
          const x0 = X + po * w / 2, L = Math.round(fu * 10) * po, PH = Math.round(fu * 7), vl = dal ? Math.sin(now / 140) * fu * 1.5 : Math.sin(now / 300 + i) * fu * 0.5;
          const q = Math.max(1, Math.round(fu * 0.5)), m = Math.round(Math.abs(L) / q);   // trojúhelník po sloupcích čtverečků (pixel art)
          for (const [cc, e] of [['#1b1c22', 1], [barva, 0]]) {
            ctx.fillStyle = cc;
            for (let c = -e; c < m + e; c++) { const f = Math.max(0, c) / m, h = Math.max(q, Math.round(PH * (1 - f) / q) * q), yc = Math.round((Y + PH / 2 + vl * f) / q) * q; ctx.fillRect(x0 + po * c * q - (po < 0 ? q : 0), yc - h / 2 - e * q, q, h + 2 * e * q); }
          }
          ctx.globalAlpha = 1;
          if (dal) {
            const fs = Math.max(14, Math.round(fu * 7)), ty = Math.round(Y - fu * 4);
            ctx.font = `bold ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#ffe45a';
            ctx.strokeText(String(i + 1), X, ty); ctx.fillText(String(i + 1), X, ty);
          }
        });

        // sražení: bruslař a kiter leží, jachta stojí, nad nimi hvězdičky (3 s); lode je do `do` nekreslí
        s.pady = s.pady.filter((p) => p.do > Date.now());
        for (const p of s.pady) {
          if (p.kind === 'lj') { lode().drawShip(ctx, view, { kind: 'jR', c: p.c, x: p.x, y: p.y, h: p.h }); } else {
            const [X, Y] = scr(p.x, p.y), r = (w, h, dx, dy, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + dx * u), Math.round(Y + dy * u), Math.ceil(w * u), Math.ceil(h * u)); };
            r(22, 7, -11, -6, '#1b1c22'); r(4, 5, -10, -5, '#e8b894'); r(10, 5, -6, -5, ['#d8352a', '#2f6fd1', '#2aa36b', '#f2c230'][(p.oi ?? 0) % 4]); r(6, 5, 4, -5, '#3a3f4a');   // leží: hlava, bunda, nohy
            if (p.kind === 'kt') r(16, 2, -8, 1, '#f2f0ea');
          }
          const age = (now - p.t) / 1000;
          if (age < 3) {
            const [X, Y] = scr(p.x, p.y);
            ctx.fillStyle = '#ffd23a';
            const q = Math.max(1, Math.round(u));
            for (let k = 0; k < 3; k++) {                    // hvězdičky dokola: křížky
              const a = age * 4 + k * 2.09, x = Math.round(X + Math.cos(a) * 9 * u), y = Math.round(Y - 8 * u + Math.sin(a) * 3 * u);
              ctx.fillRect(x - q, y - 3 * q, 2 * q, 6 * q); ctx.fillRect(x - 3 * q, y - q, 6 * q, 2 * q);
            }
          }
        }

        const kresliJachtu = () => jachta(ctx, view, s, COL);
        if (s.konec) {                                        // propadnutí: díra s tmavou vodou a krami, jachta se nakloní a za 2 s zmizí pod hladinou
          const K = s.konec, p = Math.min(1, (now - K.t) / 2000), r0 = Math.min(1, p * 3), [X, Y] = scr(K.x, K.y);
          for (const [r, c] of [[5.5, '#e3edf3'], [4.5, '#16293a']]) {
            ctx.fillStyle = c; ctx.beginPath();
            lomena(Array.from({ length: 17 }, (_, k) => { const a = k * Math.PI / 8, rr = r * r0 * (0.85 + 0.15 * rn(k % 16 + 7)); return [K.x + Math.cos(a) * rr, K.y + Math.sin(a) * rr]; }));
            ctx.fill();
          }
          ctx.lineWidth = 1; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#eef5f9';
          for (let k = 0; k < 8; k++) {                       // kry na okraji díry
            const a = rn(k + 30) * 6.283, d = (4 + 2.5 * rn(k + 40)) * r0, [x, y] = scr(K.x + Math.cos(a) * d, K.y + Math.sin(a) * d), z = Math.round(fu * (1.5 + 1.5 * rn(k + 50)));
            ctx.fillRect(x - z, y - (z >> 1), 2 * z, z); ctx.strokeRect(x - z + 0.5, y - (z >> 1) + 0.5, 2 * z, z);
          }
          if (p < 1) {
            ctx.save(); ctx.beginPath(); ctx.rect(X - 3000, Y - 3000, 6000, 3000 + Math.round(fu)); ctx.clip();   // pod hladinou se nekreslí
            ctx.translate(X, Y + p * p * 100 * u); ctx.rotate(p * 0.5); ctx.translate(-X, -Y);   // nejdřív se nakloní, pak rychleji klesá
            kresliJachtu();
            ctx.restore();
          }
        } else kresliJachtu();

        // šipka na okraji obrazovky k dalšímu praporku (nebo cíli), když není vidět
        const tg = s.i < T.boje.length ? T.boje[s.i] : T.start, [TX, TY] = scr(tg[0], tg[1]), cw = view.cw, M = 40;
        if (!s.konec && (TX < 0 || TY < 0 || TX > cw || TY > view.ch)) {
          const ch = panT - 10, cx = cw / 2, cy = ch / 2;   // nad panelem hry, ať ji nezakryje
          const dx = TX - cx, dy = TY - cy, k = Math.min((cx - M) / Math.abs(dx || 1e-6), (cy - M) / Math.abs(dy || 1e-6));
          const X = Math.round(cx + dx * k), Y = Math.round(cy + dy * k), an = Math.atan2(dy, dx);
          ctx.save(); ctx.translate(X, Y); ctx.rotate(an);
          ctx.fillStyle = '#ffd23a'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          const lx = Math.round(X - Math.cos(an) * 30), ly = Math.round(Y - Math.sin(an) * 22 + 4);
          ctx.font = 'bold 13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#ffe45a';
          const lt = `${s.i < T.boje.length ? s.i + 1 : 'cíl'} · ${Math.round(Math.hypot(tg[0] - s.x, tg[1] - s.y))} m`;
          ctx.strokeText(lt, lx, ly); ctx.fillText(lt, lx, ly);
        }

        // panel: praporek, šipka k němu, čas (s tresty), rekord; vítr ukazuje rukáv v ovládání
        const a = toImg(s.x, s.y, 0), b = toImg(tg[0], tg[1], 0), best = s.best;
        const text = s.msgT > 0 ? s.msg
          : `${s.i < T.boje.length ? `Praporek ${s.i + 1}/${T.boje.length}` : 'Do cíle'} ${sipka(b[0] - a[0], b[1] - a[1])} · ${fmt(s.t + s.pen)}${s.pen ? ` (+${s.pen} s)` : ''}`
            + `${best !== null ? ` · rekord ${fmt(best)}` : ''}`;
        ukazPult();
        if (text !== s.text) { s.text = text; hra.hud(text); }
      }, { layer: 'world', priority: -1 });
    },
  });
})();
