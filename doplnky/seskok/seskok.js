// Doplněk „Seskok z An-2“ (minihra, knihovna minihra): An-2 letí proti větru nad místem seskoků ("dz" z doplňku letiste),
// hráč ve správnou chvíli vyskočí (mezerník), ve volném pádu ho unáší vítr, otevře padák (mezerník; pod 300 m se otevře
// záložní sám a body se půlí) a řídí padák (←→ zatáčka, ↓ brzda, ↑ plný výkon) na kříž. Body podle vzdálenosti dopadu od
// středu kříže, dopad do jezera (doplněk lode) = koupel. Skutečný vítr jako u plachetnic, jinak výchozí. Výšky jsou kvůli
// délce hry snížené (výskok 700 m), kreslí se ve čtvrtině skutečné výšky jako kluzák. Ilustrační hra, jen ve dne a za sucha.
(() => {
  const ID = 'seskok';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-seskok.mjs)
  // s = { faze: letadlo|pad|padak|dole, x, y, z (m nad terénem), vx, vy, vz (klesání), h (směr), zalozni }, W = vítr ve světě (m/s, kam fouká)
  const H0 = 700, V_AN2 = 40, NAJEZD = 900, PRELET = 1200, VPAD = 50, AUTO = 300, OTOC = 0.7;
  // padák: v = rychlost vpřed (m/s), vz = klesání; brzda zpomalí obojí, plný výkon (přední popruhy) zrychlí obojí.
  // Vpřed vždy víc než nejsilnější vítr mapy (6,6 m/s), ať jde na kříž doletět i proti větru.
  const PADAK = { zaklad: { v: 10, vz: 5 }, brzda: { v: 4, vz: 3 }, plny: { v: 13, vz: 6.5 } };
  // nálet An-2 proti větru přes kříž (seskok se dělá proti větru); bez větru od jihozápadu
  const nalet = (dz, W) => {
    const l = Math.hypot(W[0], W[1]), d = l > 0.3 ? [-W[0] / l, -W[1] / l] : [Math.SQRT1_2, Math.SQRT1_2];
    return { x: dz[0] - d[0] * NAJEZD, y: dz[1] - d[1] * NAJEZD, z: H0, h: Math.atan2(d[1], d[0]), vx: d[0] * V_AN2, vy: d[1] * V_AN2, vz: 0, faze: 'letadlo', zalozni: false };
  };
  // krok hry; k = { left, right, up, down } drženo a skok = stisk mezerníku od minula; vrací událost nebo null
  function krok(s, k, dt, W, dz) {
    if (s.faze === 'letadlo') {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (k.skok) { s.faze = 'pad'; s.vz = 0; return 'skok'; }   // vyskočí s rychlostí letadla
      if ((s.x - dz[0]) * Math.cos(s.h) + (s.y - dz[1]) * Math.sin(s.h) > PRELET) { Object.assign(s, nalet(dz, W)); return 'prelet'; }
      return null;
    }
    if (s.faze === 'dole') return null;
    let ev = null;
    if (s.faze === 'pad') {
      s.vz = Math.min(VPAD, s.vz + 9.81 * (1 - (s.vz / VPAD) ** 2) * dt);   // zrychlí na mezní rychlost ~50 m/s
      const f = Math.min(1, dt / 2); s.vx += (W[0] - s.vx) * f; s.vy += (W[1] - s.vy) * f;   // odpor vzduchu: za ~2 s letí s větrem
      if (k.skok || s.z <= AUTO) { s.zalozni = !k.skok; s.faze = 'padak'; ev = s.zalozni ? 'zalozni' : 'padak'; }
    } else {
      const P = k.down ? PADAK.brzda : k.up ? PADAK.plny : PADAK.zaklad;
      s.h += ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * OTOC * dt;
      const f = Math.min(1, dt / 1.2);                               // padák se plní a reaguje asi za sekundu
      s.vz += (P.vz - s.vz) * f;
      s.vx += (Math.cos(s.h) * P.v + W[0] - s.vx) * f; s.vy += (Math.sin(s.h) * P.v + W[1] - s.vy) * f;
    }
    s.x += s.vx * dt; s.y += s.vy * dt; s.z -= s.vz * dt;
    if (s.z <= 0) { s.z = 0; s.faze = 'dole'; s.vx = s.vy = s.vz = 0; ev = 'dopad'; }
    return ev;
  }
  // body podle vzdálenosti dopadu od středu kříže (m): střed 100, za 150 m nic; záložní padák půlí, voda nic
  const body = (d, zalozni, voda) => { if (voda) return 0; const b = Math.max(0, Math.round(100 * (1 - d / 150))); return zalozni ? Math.round(b / 2) : b; };
  // ---- hra

  const VH = 0.25, NDIR = 48;                          // kreslí se ve čtvrtině výšky (jako kluzák), ať je na obrazovce i stín a kříž
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const lit = (rgb, d) => { const f = (0.62 + 0.42 * Math.max(0, d)) / 0.88; return `rgb(${rgb.map((q) => Math.min(255, Math.round(q * f))).join(',')})`; };
  const SIPKY = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
  const sipka = (dx, dy) => SIPKY[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];   // směr na obrazovce (y dolů)
  const PADAK_BARVY = ['#e8402a', '#f2c230', '#2f6fd1'];
  const CIZI = 'rgb(138,76,196)', CIZI_PADAK = ['#8a4cc4', '#c7a6e6', '#5e3290'];   // jiní živí hráči fialově

  let unsubW = null, unsubS = null;
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const L = api.getPluginData('letiste'), lib = api.getLib('minihra');
      if (!lib) return;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      const toImg = api.toImg, gz = api.gz, cam = api.getCam(), DZ = L?.dz ? api.latLonToWorld(L.dz[0], L.dz[1]) : null;   // bez dz hra není dostupná
      let WD = [0.7071, -0.7071], windSt = 1, SW = [1, 0];   // jako plachetnice: WD = kam vítr fouká ve světě, síla 1 ≈ 3 m/s, SW na obrazovce
      const setWind = (w) => {
        if (!w || !Number.isFinite(w.strength) || !Number.isFinite(w.dx) || !Number.isFinite(w.dy)) return;
        windSt = w.strength; SW = [w.dx, w.dy]; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l];
      };
      const vitr = () => [WD[0] * windSt * 3, WD[1] * windSt * 3];
      let s = null, vysl = null, text = '', rada = '';
      const radit = (t) => { if (t !== rada) hra.hint(rada = t); };
      const NAP = 'Mezerník: skok z letadla, pak otevřít padák. ◀ ▶ zatáčka, ▼ brzda, ▲ plný výkon. Esc konec.';
      const novy = () => { zivi?.konec(); s = nalet(DZ, vitr()); vysl = null; text = ''; rada = ''; };   // nový nálet: ostatním zmizí, skok na start server nebere za podvod
      const hra = lib.create(api, {
        id: ID, ikona: '🪂', nazev: 'Seskok z An-2', napoveda: NAP,
        klavesy: { left: 'zatáčka', right: 'zatáčka', up: 'plný výkon', down: 'brzda', action: 'skok / padák' },
        zebricek: { fmt: (v) => `${v} b` },
        popis: () => { const b = hra.best(); return `Seskok padákem na kříž letiště, vítr tě unáší. Ilustrační hra.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: DZ ? 'Jen ve dne, bez deště, sněhu a mlhy.' : 'Potřebuje místo seskoků (dz) v doplňku letiste.',
        dostupna: () => { const e = api.getEnvironment(); return !!DZ && e.night < 0.5 && !['rain', 'snow', 'fog'].includes(e.weather); },
        souhrn: () => (vysl ? `${vysl.b} b., rekord ${hra.best()} b.` : ''),
        onStart() { s = null; vysl = null; },          // nálet se postaví v prvním snímku, až je známý skutečný vítr
        onStop() { s = null; zivi?.konec(); },
      });

      const SPR = new Map();
      function sprite(k) {                            // An-2 z kvádrů stínovaných sluncem, obrys 1 px (shortcut: zjednodušená kopie z letiste.js, ten kresbu nezveřejňuje)
        if (SPR.has(k)) return SPR.get(k);
        const a = k / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), sxv = -fy, syv = fx;
        const O = toImg(0, 0, 0), R = (p, q, h) => { const r = toImg(fx * p + sxv * q, fy * p + syv * q, h); return [r[0] - O[0], r[1] - O[1]]; };
        const faces = [], vis = (nx, ny) => nx + ny < 0, sun = (nx, ny, nz) => nx * SUNV[0] + ny * SUNV[1] + nz * SUNV[2];
        const box = (s0, s1, t0, t1, z0, z1, rgb) => {
          for (const [nx, ny, P0, P1] of [[fx, fy, [s1, t0], [s1, t1]], [-fx, -fy, [s0, t1], [s0, t0]], [sxv, syv, [s1, t1], [s0, t1]], [-sxv, -syv, [s0, t0], [s1, t0]]])
            if (vis(nx, ny)) faces.push([[R(P0[0], P0[1], z0), R(P1[0], P1[1], z0), R(P1[0], P1[1], z1), R(P0[0], P0[1], z1)], lit(rgb, sun(nx, ny, 0)), (z0 + z1) / 2]);
          faces.push([[R(s0, t0, z1), R(s1, t0, z1), R(s1, t1, z1), R(s0, t1, z1)], lit(rgb, sun(0, 0, 1)), z1]);
        };
        const C = [178, 184, 180], S = [214, 64, 40], GL = [64, 84, 108], DK = [44, 46, 50];
        box(-6.3, -2.5, -0.4, 0.4, 1.2, 2.0, C);                                              // zadní trup
        box(0.2, 2.2, -7.1, 7.1, 0.7, 0.85, C);                                               // dolní křídlo 14,2 m
        box(-2.5, 5.1, -0.75, 0.75, 0.6, 2.2, C);                                             // trup
        box(4.0, 5.0, -0.6, 0.6, 2.2, 2.5, GL);                                               // kabina
        box(5.1, 6.3, -0.7, 0.7, 0.7, 2.1, DK);                                               // hvězdicový motor
        box(-6.3, -5.1, -2.4, 2.4, 1.9, 2.0, C);                                              // vodorovná ocasní plocha
        box(-6.3, -4.9, -0.08, 0.08, 2.0, 4.2, C); box(-6.3, -4.9, -0.09, 0.09, 3.4, 3.8, S);   // kýlovka s pruhem
        box(0.6, 2.8, -9.1, 9.1, 3.1, 3.25, C);                                               // horní křídlo 18,2 m
        box(0.6, 2.8, -9.1, -8.0, 3.11, 3.26, S); box(0.6, 2.8, 8.0, 9.1, 3.11, 3.26, S);     // červené konce
        faces.sort((p, q) => p[2] - q[2]);
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [pts] of faces) for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
        const cw = Math.ceil(x1) - x0 + 2, chh = Math.ceil(y1) - y0 + 2, cv = document.createElement('canvas'); cv.width = cw; cv.height = chh;
        const g = cv.getContext('2d');
        for (const [pts, fill] of faces) { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0))); g.closePath(); g.fill(); }
        const im = g.getImageData(0, 0, cw, chh), d = im.data, solid = new Uint8Array(cw * chh);
        for (let i = 0; i < cw * chh; i++) { solid[i] = d[i * 4 + 3] >= 110 ? 1 : 0; d[i * 4 + 3] = solid[i] ? 255 : 0; }
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const i = y * cw + x; if (solid[i]) continue;
          if ((x > 0 && solid[i - 1]) || (x < cw - 1 && solid[i + 1]) || (y > 0 && solid[i - cw]) || (y < chh - 1 && solid[i + cw])) d.set([27, 28, 34, 255], i * 4);
        }
        g.putImageData(im, 0, 0);
        const spr = { c: cv, x0, y0 }; SPR.set(k, spr); return spr;
      }
      const an2 = (ctx, sx, X, Y, h) => {              // An-2 v (X, Y) na obrazovce s kurzem h
        const k = ((Math.round(h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(k), sc = Math.max(sx, 60 / spr.c.width);
        ctx.drawImage(spr.c, Math.round(X + spr.x0 * sc), Math.round(Y + spr.y0 * sc), Math.round(spr.c.width * sc), Math.round(spr.c.height * sc));
      };
      // parašutista ve výšce zv (faze pad nebo padak, i dole bez padáku); br = brzda (odtoková hrana níž), barvy komor padáku, telo = barva kombinézy
      const skokan = (ctx, view, x, y, zv, h, faze, br, barvy, telo) => {
        const { sx, ox, oy } = view, P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const [X, Y] = P(x, y, zv), Xr = Math.round(X), Yr = Math.round(Y), q = Math.max(2, Math.round(sx * 1.6));
        if (faze === 'padak') {                        // padák: křídlo 9 × 3,5 m nad hráčem, 7 komor ve třech barvách, šňůry k hráči
          const c = Math.cos(h), e = Math.sin(h), zc = zv + 6;
          const K = (p, t, z) => P(x + c * p - e * t, y + e * p + c * t, z);
          for (let i = 0; i < 7; i++) {
            const t0 = -4.5 + i * 9 / 7, t1 = t0 + 9 / 7, pts = [K(1.6, t0, zc), K(1.6, t1, zc), K(-1.9, t1, zc - br), K(-1.9, t0, zc - br)];
            ctx.fillStyle = barvy[i % 3]; ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
          }
          ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1; ctx.beginPath();
          for (const t of [-4.5, 4.5]) { const [a, b] = K(0, t, zc); ctx.moveTo(a, b); ctx.lineTo(Xr, Yr - 3 * q); }
          ctx.stroke();
        }
        // parašutista po bodech: ve volném pádu roztažené ruce a nohy, pod padákem visí
        ctx.fillStyle = telo; ctx.fillRect(Xr - q, Yr - 3 * q, 2 * q, 2 * q);
        if (faze === 'pad') { ctx.fillRect(Xr - 3 * q, Yr - 3 * q, 6 * q, q); ctx.fillRect(Xr - 2 * q, Yr - q, q, 2 * q); ctx.fillRect(Xr + q, Yr - q, q, 2 * q); }
        else { ctx.fillRect(Xr - q, Yr - q, q, q * 2); ctx.fillRect(Xr, Yr - q, q, q * 2); }
        ctx.fillStyle = '#e8b894'; ctx.fillRect(Xr - q / 2, Yr - 4 * q, q, q);
      };
      // cizí skokan (živí hráči): An-2, nebo fialový parašutista; výšku mezi zprávami dopočítá z klesání, kreslí ve čtvrtině jako vlastní
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const e = h.extra || {}, dt = Math.min(12, Math.max(0, Date.now() - h.t) / 1000), z = Math.max(0, (+e.z || 0) - (+e.vz || 0) * dt) * VH, zv = gz(h.x, h.y) + z;
        if (e.f === 'letadlo') { const p = toImg(h.x, h.y, zv); ctx.filter = 'sepia(1) saturate(3) hue-rotate(225deg)'; an2(ctx, view.sx, view.ox + p[0] * view.sx, view.oy + p[1] * view.sx, h.smer); return z + 5; }
        const padak = e.f === 'padak';
        skokan(ctx, view, h.x, h.y, zv, Number.isFinite(e.h) ? e.h : h.smer, padak ? 'padak' : 'pad', 0, CIZI_PADAK, CIZI);
        return z + (padak ? 8 : 3);
      });
      const elipsa = (ctx, view, x, y, z, r) => {     // kruh na zemi (v izometrii elipsa) jako cesta plátna
        const { sx, ox, oy } = view, c = toImg(x, y, z), ux = toImg(x + r, y, z), uy = toImg(x, y + r, z);
        ctx.save(); ctx.translate(ox + c[0] * sx, oy + c[1] * sx);
        ctx.transform((ux[0] - c[0]) * sx, (ux[1] - c[1]) * sx, (uy[0] - c[0]) * sx, (uy[1] - c[1]) * sx, 0, 0);
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.restore();
      };

      // země: krok hry, kroužky 50 a 100 m (67 a 33 b.), kříž a stín padáku nebo letadla
      unsubW = api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const dt = Math.min(0.1, view.dt || 0), skok = hra.pressed('action');
        setWind(view.wind);
        if (!s) {
          novy();
          const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y) + H0 * VH * 0.6);
          api.panTo(ix, iy, cam.w * cam.mpp / 420, false);   // ~0,45 m na pixel obrazovky jako kluzák
        } else if (s.faze === 'dole') { if (skok) novy(); } else {
          const ev = krok(s, { ...hra.keys, skok }, dt, vitr(), DZ);
          if (ev === 'prelet') { s.msg = ['Přelet! An-2 to zkusí znovu.', performance.now() + 2500]; zivi?.konec(); }   // letadlo skočí zpátky na nájezd
          if (ev === 'zalozni') s.msg = ['Záložní padák! Body se půlí.', performance.now() + 3000];
          if (ev === 'dopad') {
            const d = Math.hypot(s.x - DZ[0], s.y - DZ[1]), voda = !!api.getLib('lode')?.voda?.inside(s.x, s.y), b = body(d, s.zalozni, voda);
            vysl = { b, d, voda, best: hra.best(b) };
            if (b > 0) hra.vysledek(b);
            zivi?.konec();
          }
          // ostatním: vodorovný kurz a rychlost, fáze, výška po 10 m a klesání (výšku mezi zprávami dopočítají), natočení padáku
          else if (zivi) { const v = Math.hypot(s.vx, s.vy); zivi.posli({ hra: ID, x: s.x, y: s.y, smer: v > 0.3 ? Math.atan2(s.vy, s.vx) : s.h, v: Math.min(59, v), extra: { f: s.faze, z: Math.round(s.z / 10) * 10, vz: Math.round(s.vz), ...(s.faze === 'padak' && { h: Math.round(s.h * 4) / 4 }) } }); }
        }
        const { sx, ox, oy } = view, P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const gd = gz(DZ[0], DZ[1]);
        for (const [r, al] of [[50, 0.5], [100, 0.4]]) {
          elipsa(ctx, view, DZ[0], DZ[1], gd, r); ctx.setLineDash([6, 4]); ctx.strokeStyle = `rgba(255,255,255,${al})`; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
        }
        const pl = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([x, y], i) => { const [X, Y] = P(DZ[0] + x, DZ[1] + y, gd); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill(); };
        for (const [c, w, l] of [['#1b1c22', 2.2, 13], ['#f07a1e', 1.5, 12]]) { pl([[-l, -w], [l, -w], [l, w], [-l, w]], c); pl([[-w, -l], [w, -l], [w, l], [-w, l]], c); }   // oranžový kříž s obrysem
        elipsa(ctx, view, DZ[0], DZ[1], gd, 2.5); ctx.fillStyle = '#f6f6f0'; ctx.fill();                                                   // bílý střed
        const g = gz(s.x, s.y);
        if (s.faze === 'padak' || s.faze === 'letadlo') {   // stín: obdélník padáku nebo křídla na terénu
          const [a, b] = s.faze === 'letadlo' ? [1.5, 9] : [1.6, 4.5], c = Math.cos(s.h), e = Math.sin(s.h);
          ctx.fillStyle = 'rgba(20,26,30,0.3)'; ctx.beginPath();
          [[-a, -b], [a, -b], [a, b], [-a, b]].forEach(([p, q], i) => { const [X, Y] = P(s.x + c * p - e * q, s.y + e * p + c * q, g); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
          ctx.fill();
        }
      }, { layer: 'world' });

      // obloha: letadlo, parašutista s padákem, svislá čára ke stínu, šipka ke kříži a panel
      unsubS = api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const { sx, ox, oy, cw, ch } = view, now = performance.now(), P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const g = gz(s.x, s.y), zv = g + s.z * VH, [Xg, Yg] = P(s.x, s.y, g), [X, Y] = P(s.x, s.y, zv);
        hra.follow(s.x, s.y, g + s.z * VH * 0.6);
        if (s.faze !== 'dole') {
          ctx.strokeStyle = 'rgba(40,44,52,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(Math.round(X) + 0.5, Y); ctx.lineTo(Math.round(Xg) + 0.5, Yg); ctx.stroke(); ctx.setLineDash([]);
        }
        const q = Math.max(2, Math.round(sx * 1.6));
        if (s.faze === 'letadlo') an2(ctx, sx, X, Y, s.h);
        else {
          skokan(ctx, view, s.x, s.y, zv, s.h, s.faze, hra.keys.down ? 0.6 : 0, PADAK_BARVY, '#2f6fd1');   // při brzdě odtoková hrana níž
          if (s.faze === 'dole' && !vysl?.voda) { ctx.fillStyle = PADAK_BARVY[0]; ctx.fillRect(Math.round(X) + 2 * q, Math.round(Y), 6 * q, q); }   // složený padák na zemi
        }
        // šipka na okraji obrazovky ke kříži, když není vidět
        const [TX, TY] = P(DZ[0], DZ[1], gz(DZ[0], DZ[1])), dzD = Math.round(Math.hypot(DZ[0] - s.x, DZ[1] - s.y)), MG = 40;
        if (TX < 0 || TY < 0 || TX > cw || TY > ch) {
          const cx = cw / 2, cy = ch / 2, dx = TX - cx, dy = TY - cy, kk = Math.min((cx - MG) / Math.abs(dx || 1e-6), (cy - MG) / Math.abs(dy || 1e-6));
          const Ax = Math.round(cx + dx * kk), Ay = Math.round(cy + dy * kk), an = Math.atan2(dy, dx);
          ctx.save(); ctx.translate(Ax, Ay); ctx.rotate(an);
          ctx.fillStyle = '#f07a1e'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        }
        const vt = `vítr ${(windSt * 3).toFixed(1).replace('.', ',')} m/s ${sipka(SW[0], SW[1])}`, kriz = `kříž ${dzD} m ${sipka(TX - Xg, TY - Yg)}`, h = `výška ${Math.round(s.z)} m`;
        const zpr = s.msg && now < s.msg[1] ? s.msg[0] + ' · ' : '';
        let t;
        if (s.faze === 'letadlo') { t = `${zpr}An-2 · ${kriz} · ${vt}`; radit('Skoč (mezerník), až budeš nad křížem; v silném větru až za ním, vítr tě přinese zpátky.'); }
        else if (s.faze === 'pad') { t = `Volný pád · ${h} · ${vt}`; radit('Otevři padák (mezerník)! Pod 300 m se otevře záložní a body se půlí.'); }
        else if (s.faze === 'padak') { t = `${zpr}${h} · ${kriz} · ${vt}`; radit('◀ ▶ zatáčka, ▼ brzda (pomaleji a míň klesá), ▲ plný výkon. Přistaň na kříži.'); }
        else {
          const v = vysl;
          t = v.voda ? `Koupel! Přistání do vody · 0 b. (rekord ${v.best} b.)`
            : `${v.d < 3 ? 'Přímo na kříž! ' : ''}Dopad ${Math.round(v.d)} m od středu${s.zalozni ? ' (záložní)' : ''} · ${v.b} b. (rekord ${v.best} b.)`;
          radit('Mezerník = další seskok.');
        }
        if (t !== text) hra.hud(text = t);
      }, { layer: 'sky' });
    },
    onDestroy() { unsubW?.(); unsubS?.(); },
  });
})();
