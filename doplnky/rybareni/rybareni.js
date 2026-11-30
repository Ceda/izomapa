// Minihra „Rybaření“ (ilustrační): hráč stojí na místě na břehu nejblíž středu obrazovky (místa spočítá overlay_hook.py
// převzetím hooku doplňku rybari), šipkami míří a volí délku nahození (5–25 m, ne na souš), mezerníkem nahodí. Po 2–12 s
// (ráno, večer a na podzim berou víc) splávek cukne a ponoří se: do 0,7 s mezerník = záběr, pak zdolávání (drží-li mezerník
// nebo nahoru, navíjí, ale napětí vlasce roste; přetažený vlasec praskne, povolený nechá rybu utéct). V zimě (jezero zamrzlé)
// stojí na ledu kus od břehu a spouští nástrahu do díry. Úlovek, součet a rekord nejtěžší ryby v panelu (knihovna minihra).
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
  // los úlovku podle období; r = náhodná funkce 0–1 (rng(seed) v testu). Váha: hlavně menší kusy, velký vzácně
  function ryba(season, r) {
    const s = SEZ[season] ?? 1, sum = RYBY.reduce((a, f) => a + f[1][s], 0);
    let x = r() * sum, f = RYBY[RYBY.length - 1];
    for (const g of RYBY) { x -= g[1][s]; if (x < 0) { f = g; break; } }
    const kg = Math.round((f[2] + (f[3] - f[2]) * r() ** 3) * 100) / 100;
    return { druh: f[0], kg, vtip: !f[4], f, len: f[4] ? (kg / f[4]) ** (1 / 3) / 10 : 0.3 };
  }
  // čekání na záběr (s): 2–12, ráno a večer (tf ~ 1) a na podzim kratší
  const cekani = (r, season, tf) => Math.max(2, Math.min(12, (2 + 10 * r) * (season === 'autumn' ? 0.8 : 1) * (1.2 - 0.4 * tf)));
  const ZABER = 0.7;                                          // okno na zaseknutí (s)
  const zaber = (t) => t >= 0 && t <= ZABER;
  // plocha vody z prstenců ve světě (m): sudo-liché pravidlo (ostrovy jsou díry), jako area v doplňku lode
  const area = (rings) => {
    const E = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) E.push([r[j], r[i]]);
    const inside = (x, y) => { let c = false; for (const [[xj, yj], [xi, yi]] of E) if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; return c; };
    const dist = (x, y) => { let m = 1e9; for (const [a, b] of E) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return m; };
    return { inside, dist };
  };
  // kam dopadne splávek: z místa (x, y) ve směru a (rad) L m (5–25); ok = do vody aspoň 1,5 m od břehu
  function dopad(x, y, a, L, V) {
    L = Math.max(5, Math.min(25, L));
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
    return s.nap >= 1 ? 'praskl' : s.d <= 1.2 ? 'venku' : s.d > s.L + 6 ? 'utekla' : null;
  }

  // ---- hra
  const HOUR = [0, 0, 0, 0, 0.3, 0.8, 1, 1, 0.8, 0.55, 0.45, 0.4, 0.35, 0.35, 0.4, 0.5, 0.7, 0.9, 1, 1, 0.8, 0.4, 0.1, 0];   // jako doplněk rybari
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit' });
  const OUT = 'rgba(24,26,32,0.85)';
  const kg = (v) => v.toFixed(2).replace('.', ',');

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID), lib = api.getLib('minihra');
      if (!D?.breh?.length || !lib) return;
      const toImg = api.toImg, gz = api.gz;
      api.addTrees?.(D.stromy);
      const own = area(D.voda || []);
      const V = () => api.getLib('lode')?.voda || own;        // voda doplňku lode, když je zapnutý, jinak z hooku
      const breh = D.breh.map(([x, y, wx, wy]) => ({ x, y, w: [wx, wy] }));
      let led = null;                                          // v zimě: místo na ledu 15–40 m od břehu ve směru k vodě
      const ledova = () => led || (led = breh.map((o) => {
        for (let L = 15; L <= 40; L += 2.5) { const x = o.x + o.w[0] * L, y = o.y + o.w[1] * L; if (V().inside(x, y) && V().dist(x, y) >= 12) return { x, y, w: o.w }; }
        return null;
      }).filter(Boolean));
      let G = null;                                            // stav hry
      const hra = lib.create(api, {
        id: ID, ikona: '🎣', nazev: 'Rybařit',
        napoveda: 'Ilustrační rybaření, Esc konec.',
        klavesy: { left: 'směr', right: 'směr', up: 'délka', down: 'délka / navíjet', action: 'nahodit a zaseknout' },
        popis: () => { const b = hra.best(); return `Nahoď, počkej na záběr a zasekni. V zimě na ledu.${b ? ` Rekord ${String(b.toFixed(2)).replace('.', ',')} kg.` : ''}`; },
        kdy: 'Jen ve dne, bez deště a sněhu.',
        dostupna: () => { const e = api.getEnvironment(); return e.night < 0.6 && e.weather !== 'rain' && e.weather !== 'snow'; },
        onStart() { G = { start: true, n: 0, sum: 0, best: hra.best(), msg: '' }; },
        onStop() { G = null; },
      });

      // místo nejblíž středu obrazovky, přednost má hráč, kterého nezakrývá strom ani dům
      function misto(winter) {
        const L = winter ? ledova() : breh, v = api.getView(), [cx, cy] = api.imgToWorld(v.x, v.y);
        const ord = L.map((o, i) => [Math.hypot(o.x - cx, o.y - cy), i]).sort((a, b) => a[0] - b[0]).slice(0, 8);
        const k = ord.find(([, i]) => !api.occluded(L[i].x, L[i].y, gz(L[i].x, L[i].y) + 0.9, 0.3, 0.9)) || ord[0];
        return k ? k[1] : -1;
      }
      function jdi(i, winter) {                                // postaví hráče na místo i
        const L = winter ? ledova() : breh, o = L[(i + L.length) % L.length];
        Object.assign(G, { i: (i + L.length) % L.length, P: o, z: gz(o.x, o.y), a: Math.atan2(o.w[1], o.w[0]), a0: Math.atan2(o.w[1], o.w[0]), L: winter ? 1.3 : 12, st: 'mir', t: 0, hidT: -9, fx: [], kr: [] });
      }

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
        const press = K.action && !G.act; G.act = K.action;
        const edge = (k) => { const p = K[k] && !G['k' + k]; G['k' + k] = K[k]; return p; };
        const eL = edge('left'), eR = edge('right'), eD = edge('down');
        G.t += dt;
        const d = [Math.cos(G.a), Math.sin(G.a)];
        if (G.st === 'mir') {
          if (!winter) {
            const sx = Math.sign(toImg(-d[1], d[0], 0)[0] - toImg(0, 0, 0)[0]);   // šipka vlevo posune dopad doleva na obrazovce
            G.a = G.a0 + Math.max(-1.4, Math.min(1.4, G.a - G.a0 + ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * sx * 1.1 * dt));
            G.L = Math.max(5, Math.min(25, G.L + ((K.up ? 1 : 0) - (K.down ? 1 : 0)) * 8 * dt));
          }
          G.cil = winter ? { x: P.x + d[0] * 1.3, y: P.y + d[1] * 1.3, L: 1.3, ok: true } : dopad(P.x, P.y, G.a, G.L, V());
          if (press && G.cil.ok) { G.st = 'hod'; G.t = 0; G.msg = ''; }
        } else if (G.st === 'hod') {
          if (G.t >= (winter ? 0.5 : 1.3)) {
            let tf = view.night > 0.05 ? 1 : 0.6;
            if (api.getEnvironment().realTime) tf = HOUR[+PRG.format(new Date()) % 24];
            G.st = 'ceka'; G.t = 0; G.T = cekani(Math.random(), view.season, tf); G.kr.push([G.cil.x, G.cil.y, now]);
          }
        } else if (G.st === 'ceka') {
          if (eD) { G.st = 'mir'; G.t = 0; G.msg = 'Navinul jsi naprázdno.'; }   // ne mezerníkem: ten hráč mačká, aby zasekl
          else if (G.t >= G.T) { G.st = 'zaber'; G.t = 0; G.kr.push([G.cil.x, G.cil.y, now]); }
        } else if (G.st === 'zaber') {
          if (press && zaber(G.t)) {
            const r = ryba(view.season, Math.random);
            G.r = r; G.s = { d: winter ? 6 : G.cil.L, L: winter ? 6 : G.cil.L, nap: 0.15, sila: r.vtip ? 0.08 : Math.min(1.4, 0.15 + r.kg * 0.12) }; G.st = 'boj'; G.t = 0;
            for (let k = 0; k < 10; k++) G.fx.push([G.cil.x, G.cil.y, z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 1.5, now]);
          } else if (G.t > ZABER) { G.st = 'konec'; G.t = 0; G.msg = 'Ryba utekla, zasekni hned, jak splávek zmizí.'; }
        } else if (G.st === 'boj') {
          const v = zdolej(G.s, K.action || K.up, dt, G.t);
          const F = [P.x + d[0] * G.s.d, P.y + d[1] * G.s.d];
          if (Math.sin(G.t * 2.1 + G.s.sila * 7) > 0.55 && Math.random() < dt * 6 && !winter) G.fx.push([F[0], F[1], z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1 + Math.random(), now]);
          if (v === 'praskl') { G.st = 'konec'; G.t = 0; G.msg = 'Vlasec praskl! Navíjej s přestávkami.'; }
          else if (v === 'utekla') { G.st = 'konec'; G.t = 0; G.msg = 'Ryba se vyvlekla z háčku.'; }
          else if (v === 'venku') {
            const r = G.r; G.st = 'konec'; G.t = 0; G.ulovek = r;
            if (r.vtip) G.msg = r.druh === 'Leknín' ? 'Vytáhl jsi leknín. Rybě to nepomohlo.' : 'Stará bota! Velikost 44, jen do páru.';
            else { const b0 = G.best; G.n++; G.sum += r.kg; G.best = hra.best(r.kg); G.msg = `${r.druh} ${kg(r.kg)} kg!${r.kg > b0 ? ' Nový rekord!' : ''}`; }
          }
        } else if (G.st === 'konec') {
          if (press) { G.st = 'mir'; G.t = 0; G.ulovek = null; }
          else if (eL || eR) { jdi(G.i + (eR ? 1 : -1), winter); G.msg = ''; }   // sousední místo na břehu (po ~30 m)
        }
        if (G.st === 'konec' && G.t > 3) G.ulovek = null;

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
        // kruhy na vodě
        G.kr = G.kr.filter((k) => now - k[2] < 1.6);
        for (const [x, y, t0] of G.kr) {
          const f = (now - t0) / 1.6, [X, Y] = S(x, y, fz);
          ctx.strokeStyle = `rgba(235,245,255,${(0.8 * (1 - f)).toFixed(2)})`; ctx.lineWidth = 1;
          for (const q of [1, 0.55]) { ctx.beginPath(); ctx.ellipse(X, Y, (0.3 + f * 1.6) * q * mpx, (0.15 + f * 0.8) * q * mpx, 0, 0, 7); ctx.stroke(); }
        }
        if (G.hid) {                                           // hráč za stromem: šipka nad ním
          const [X, Y] = S(P.x, P.y, z + 2.2);
          ctx.fillStyle = OUT; ctx.beginPath(); ctx.moveTo(X - 7, Y - 12); ctx.lineTo(X + 7, Y - 12); ctx.lineTo(X, Y - 1); ctx.fill();
          ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.moveTo(X - 5, Y - 11); ctx.lineTo(X + 5, Y - 11); ctx.lineTo(X, Y - 3); ctx.fill();
        } else api.drawPerson(P.x, P.y, z, 7, { dx: d[0], dy: d[1], vesta: ['#5a6a2a', '#3d4a3a'] }, view);   // olivová rybářská vesta
        // prut: z ruky ve směru nahození; výška podle fáze (nahazování švihem dozadu a dopředu, při zdolávání zvednutý)
        const Lr = winter ? 0.9 : 3, H = [P.x + d[0] * 0.3, P.y + d[1] * 0.3, z + 1.15];
        let el = winter ? -0.25 : 0.95;
        if (G.st === 'hod' && !winter) { const f = G.t / 1.3; el = f < 0.25 ? 0.95 + f / 0.25 * 0.9 : f < 0.4 ? 1.85 - (f - 0.25) / 0.15 * 1.55 : 0.3; }
        else if (G.st === 'ceka') el = winter ? -0.25 : 0.45;
        else if (G.st === 'zaber') el = (winter ? -0.25 : 0.45) + (Math.sin(now * 30) > 0 ? 0.08 : 0);
        else if (G.st === 'boj') el = winter ? 0.6 : 1.0;
        const ben = G.st === 'boj' ? G.s.nap * 0.5 : 0;           // ohyb prutu podle napětí
        const tip = [H[0] + d[0] * Lr * Math.cos(el), H[1] + d[1] * Lr * Math.cos(el), H[2] + Lr * Math.sin(el) - ben * Lr * 0.6];
        const mid = [H[0] + d[0] * Lr * 0.5 * Math.cos(el), H[1] + d[1] * Lr * 0.5 * Math.cos(el), H[2] + Lr * 0.5 * Math.sin(el)];
        const [hx, hy] = S(...H), [mx, my] = S(...mid), [tx, ty] = S(...tip);
        ctx.strokeStyle = '#3a2f26'; ctx.lineWidth = Math.max(1, u * 0.8);
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
        // splávek: v letu obloukem, na vodě houpe, při záběru se noří, při zdolávání ho ryba táhne
        let fl = null, vlasec = true;
        if (G.st === 'mir') vlasec = winter;
        if (G.st === 'hod') {
          const f = winter ? G.t / 0.5 : Math.max(0, (G.t - 0.45) / 0.85);
          vlasec = winter || G.t > 0.45;
          const [cx, cy] = S(G.cil.x, G.cil.y, fz);
          fl = [tx + (cx - tx) * f, ty + (cy - ty) * f - (winter ? 0 : Math.sin(Math.min(1, f) * Math.PI) * 3 * mpx)];
        } else if (G.st === 'ceka' || G.st === 'zaber') {
          const [cx, cy] = S(G.cil.x, G.cil.y, fz);
          fl = [cx, cy + (Math.sin(now * 2.2) > 0.6 ? 0.5 * u : 0)];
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
        if (fl && (G.st === 'hod' || G.st === 'ceka' || (G.st === 'mir' && winter) || (G.st === 'boj' && !winter))) bob(fl[0], fl[1]);
        if (G.st === 'boj' && !winter && Math.random() < dt * 3) G.kr.push([P.x + d[0] * G.s.d, P.y + d[1] * G.s.d, now]);   // ryba víří vodu
        if (fl && G.st === 'zaber' && Math.sin(now * 12) < 0) bob(fl[0], fl[1] + u);   // splávek se noří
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
        const cf = G.st === 'mir' && !winter ? G.cil : G.st === 'boj' && !winter ? { x: P.x + d[0] * G.s.d, y: P.y + d[1] * G.s.d } : G.cil && G.st !== 'konec' ? G.cil : P;
        hra.follow(P.x * 0.6 + cf.x * 0.4, P.y * 0.6 + cf.y * 0.4, z);
        const sk = `Úlovek ${G.n} ks, ${kg(G.sum)} kg · rekord ${kg(G.best)} kg · `;
        const T = now - G.t0 < 4 ? (winter ? 'Ilustrační rybaření na ledu: mezerník spustí nástrahu do díry a zasekne, ↑ nebo mezerník navíjí, Esc konec'
          : 'Ilustrační rybaření: ←→ směr, ↑↓ délka, mezerník nahodí a zasekne, ↑ nebo mezerník navíjí, Esc konec')
          : G.st === 'mir' ? (G.msg ? G.msg + ' ' : '') + (winter ? 'Mezerník spustí nástrahu do díry.' : `Nahození ${Math.round(G.cil.L)} m${G.cil.ok ? '' : ', tam je souš'}.`)
            : G.st === 'hod' || G.st === 'ceka' ? 'Čekáš na záběr, mezerník až splávek zmizí (↓ navine zpět)'
              : G.st === 'zaber' ? 'ZÁBĚR! Mezerník!'
                : G.st === 'boj' ? (G.s.nap > 0.75 ? 'Povol, vlasec to nevydrží!' : 'Zdoláváš: drž mezerník nebo ↑, ale s přestávkami.')
                  : `${G.msg} Mezerník: znovu, ←→ jiné místo.`;
        if (sk + T !== G.hudT) { G.hudT = sk + T; hra.hud(G.hudT); }
      }, { layer: 'world' });
    },
  });
})();
