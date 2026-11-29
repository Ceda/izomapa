// Doplněk „Ranní opar nad vodou“: za úsvitu (1 h před až 2 h po východu slunce) leží nad hladinou nízký opar.
// Na jaře a na podzim většinu klidných rán, v létě jen občas a slabě, v zimě nad ledem ne; v dešti, sněhu a ve větru
// (od ~3 m/s) ne. Období, které ráno opar je a jak silný, určuje pražské datum (ne volba v panelu), takže všichni návštěvníci vidí totéž.
// Kreslí se do malého plátna jen přes viditelnou část vody: dvě vrstvy šumu (předpočítaná dlaždice) unášené větrem,
// oříznuté maskou vody, která k břehu slábne (opar tak nepřeleze na domy na břehu). V úsporném režimu se nekreslí.
// Vyzkoušení: ?mlha=1 v adrese vynutí opar hned (bez ohledu na čas, období a počasí).
(() => {
  const ID = 'mlha';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  const FORCE = new URLSearchParams(location.search).get('mlha') === '1';
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const SEASON = { spring: [0.6, 1], autumn: [0.7, 1], summer: [0.2, 0.45], winter: [0, 0] };   // [šance za ráno, síla]
  const PRG = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' });

  // období podle skutečného pražského data, ne podle volby v panelu (opar patří ke skutečnému ránu)
  const MES = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  const realSeason = (now) => MES[+PRG.format(new Date(now)).slice(5, 7) - 1];
  // východ slunce v hodinách UTC stejným modelem jako denní doba jádra (sunAlt v 10-vrstvy.js: deklinace, sluneční čas bez časové rovnice)
  function sunriseUTC(d, lat, lon) {
    const rad = Math.PI / 180, day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const dec = -23.44 * Math.cos(2 * Math.PI / 365 * (day + 10)) * rad;
    const c = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    return 12 - Math.acos(Math.max(-1, Math.min(1, c))) / rad / 15 - lon / 15;
  }
  // síla oparu 0–1 v čase now (ms) pro období, počasí a vítr (strength jako realWind jádra: m/s / 3; bez větru = klid)
  function strength(now, season, weather, wind, lat, lon) {
    const S = SEASON[season];
    if (!S || !S[1] || weather === 'rain' || weather === 'snow') return 0;
    const d = new Date(now), rel = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 - sunriseUTC(d, lat, lon);
    if (rel < -1 || rel > 2) return 0;
    const seed = +PRG.format(d).replace(/-/g, '');
    if (rnd(seed) >= S[0]) return 0;                                    // dnes ráno opar není
    const ramp = rel < -0.4 ? (rel + 1) / 0.6 : rel < 0.5 ? 1 : ((2 - rel) / 1.5) ** 1.5;   // houstne před východem, pak řídne
    const st = wind ? wind.strength : 0.4, calm = Math.max(0, Math.min(1, (1.1 - st) / 0.6));   // 1,5 m/s plně, od 3,3 m/s nic
    return S[1] * (0.55 + 0.45 * rnd(seed + 7)) * ramp * calm;
  }

  // dlaždice šumu 64 × 64 (periodický hodnotový šum ve dvou oktávách): bílá s průhledností, chuchvalce a mezery
  function noiseTile(seed) {
    const N = 64, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), im = g.createImageData(N, N);
    const oct = (x, y, P, s) => {                                       // P buněk na dlaždici, hladká interpolace s přetočením
      const fx = x / N * P, fy = y / N * P, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
      const h = (i, j) => rnd(((i % P) + P) % P * 57 + (((j % P) + P) % P) * 131 + s);
      const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      return (h(x0, y0) * (1 - su) + h(x0 + 1, y0) * su) * (1 - sv) + (h(x0, y0 + 1) * (1 - su) + h(x0 + 1, y0 + 1) * su) * sv;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = 0.55 * oct(x, y, 4, seed) + 0.3 * oct(x, y, 8, seed + 99) + 0.15 * oct(x, y, 16, seed + 55), a = Math.max(0, Math.min(1, (n - 0.28) / 0.5));
      const k = (y * N + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.round(255 * a * a * (3 - 2 * a));
    }
    g.putImageData(im, 0, 0);
    return c;
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.voda?.length) return;
      const cam = api.getCam(), P0 = api.toImg(0, 0, 0);
      const pxM = (Math.hypot(...api.toImg(1, 0, 0).map((v, i) => v - P0[i])) + Math.hypot(...api.toImg(0, 1, 0).map((v, i) => v - P0[i]))) / 2;   // px mapy na metr
      const lift = api.toImg(0, 0, 1.5)[1] - P0[1];                    // opar leží ~1,5 m nad hladinou
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const r of D.voda) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      // maska vody (nejvýš 1024 px): uvnitř plná, k břehu do 40 m slábne (vrstvené tahy destination-out podél všech prstenců)
      const MS = Math.max(2, (x1 - x0) / 1024, (y1 - y0) / 1024), mask = document.createElement('canvas');
      mask.width = Math.ceil((x1 - x0) / MS) + 2; mask.height = Math.ceil((y1 - y0) / MS) + 2;
      {
        const g = mask.getContext('2d'), path = new Path2D();
        for (const r of D.voda) { r.forEach(([x, y], k) => (k ? path.lineTo : path.moveTo).call(path, (x - x0) / MS + 1, (y - y0) / MS + 1)); path.closePath(); }
        g.fillStyle = '#fff'; g.fill(path, 'evenodd');
        g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineJoin = 'round';
        const edge = 40 * pxM / MS;
        for (let k = 10; k >= 1; k--) { g.lineWidth = 2 * edge * k / 10; g.stroke(path); }
      }
      const tiles = [noiseTile(11), noiseTile(23)], F = document.createElement('canvas'), fg = F.getContext('2d');
      let pats = null;
      // vrstvy šumu: texel [podél, napříč] v m a natočení; protažené chuchvalce, každá jinak natočená, ať není vidět mřížka dlaždice
      const LAY = [{ T: [16, 8], a: 0.35, sp: 1, al: 0.8 }, { T: [9, 5], a: -0.6, sp: 0.6, al: 0.55 }];

      api.onFrame((ctx, view) => {
        if (view.eco && !FORCE) return;
        if (view.season === 'winter' && !FORCE) return;                 // zimní dlaždice mají jezero zamrzlé
        const s = FORCE ? 1 : strength(Date.now(), realSeason(Date.now()), view.weather, view.wind, cam.lat0, cam.lon0);
        if (s < 0.02) return;
        const { sx, ox, oy, cw, ch } = view;
        const vx0 = Math.max(x0, -ox / sx), vy0 = Math.max(y0 + lift, -oy / sx), vx1 = Math.min(x1, (cw - ox) / sx), vy1 = Math.min(y1 + lift, (ch - oy) / sx);
        if (vx1 <= vx0 || vy1 <= vy0) return;
        const FS = Math.max(3 / sx, MS / 2);                            // px mapy na pixel plátna: ~3 px obrazovky (pixelový vzhled), ne jemněji než maska
        const fw = Math.min(1024, Math.ceil((vx1 - vx0) / FS)), fh = Math.min(1024, Math.ceil((vy1 - vy0) / FS));
        if (F.width < fw || F.height < fh) { F.width = Math.max(F.width, fw); F.height = Math.max(F.height, fh); pats = null; }
        if (!pats) pats = tiles.map((c) => fg.createPattern(c, 'repeat'));
        const t = view.now / 1000, w = view.wind, wl = w ? Math.hypot(w.dx, w.dy) || 1 : 1;
        const dx = w ? w.dx / wl : 1, dy = w ? w.dy / wl : 0, v = (0.3 + 0.5 * (w ? w.strength : 0.4)) * pxM;   // unášení po větru, m/s → px mapy/s
        const kx = vx1 - vx0, ky = vy1 - vy0;
        fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalCompositeOperation = 'source-over'; fg.globalAlpha = 1; fg.clearRect(0, 0, fw, fh);
        fg.setTransform(fw / kx, 0, 0, fh / ky, -vx0 * fw / kx, -vy0 * fh / ky);   // kreslí se v px mapy
        fg.imageSmoothingEnabled = true;
        for (let i = 0; i < 2; i++) {
          const L = LAY[i], k = 2 ** Math.max(0, Math.ceil(Math.log2(2.5 * FS / (L.T[1] * pxM)))), Tu = L.T[0] * pxM * k, Tv = L.T[1] * pxM * k / 2;   // zdálky větší texel po dvojnásobcích (jinak se šum rozpadne na mřížku a při zoomu by plaval); /2: plocha v dimetrii
          const wob = (i ? 18 : 10) * pxM * Math.sin(t * (i ? 0.07 : 0.05) + i);   // pomalé vlnění napříč větrem
          const Dx = dx * v * L.sp * t - dy * wob, Dy = dy * v * L.sp * t + dx * wob, ca = Math.cos(L.a), sa = Math.sin(L.a);
          const u = ((Dx * ca + Dy * sa) / Tu) % 64, w2 = ((-Dx * sa + Dy * ca) / Tv) % 64;   // posun v texelech dlaždice (modulo bez skoku)
          pats[i].setTransform(new DOMMatrix().rotate(L.a * 180 / Math.PI).scale(Tu, Tv).translate(u, w2));
          fg.globalAlpha = L.al + (i ? 0.2 * Math.sin(t * 0.11) : 0);
          fg.fillStyle = pats[i]; fg.fillRect(vx0, vy0, kx, ky);
        }
        fg.globalAlpha = 1; fg.globalCompositeOperation = 'destination-in';
        fg.drawImage(mask, x0 - MS, y0 + lift - MS, mask.width * MS, mask.height * MS);
        fg.globalCompositeOperation = 'source-atop';                    // barva podle světla: za šera do modrošeda
        const n = Math.min(1, view.night || 0), col = [236 - 70 * n, 240 - 66 * n, 246 - 56 * n].map(Math.round);
        fg.fillStyle = `rgb(${col})`; fg.fillRect(vx0, vy0, kx, ky);
        ctx.globalAlpha = Math.min(1, s) * 0.45;
        ctx.drawImage(F, 0, 0, fw, fh, ox + vx0 * sx, oy + vy0 * sx, kx * sx, ky * sx);
      }, { layer: 'world', priority: -10 });                            // po lodích (lode.js), před kouřem, mraky a popisky
    },
  });
})();
