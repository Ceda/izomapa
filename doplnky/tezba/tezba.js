// Doplněk „Těžba dřeva“: ilustrační těžba na čerstvých pasekách (assets/paseky.json z nastroje/paseky.py, hook overlay_hook.py).
// Velká paseka: harvestor jede pomalu podél kraje paseky, každou chvíli skácí strom z kraje lesa (strom padne do paseky,
// harvestor ho odvětví a nařeže) a vyvážecí souprava vozí klády na skládku u cesty a zpátky. Menší paseka: dva dřevorubci
// s pilou a lesní traktor, který vláčí klády ke skládce. Na kterých pasekách se těží, se mění po týdnech, práce jen ve všední
// dny 7–15:30 podle pražského času, takže všichni návštěvníci vidí totéž; skládka klád u cesty leží celý týden. Stromy na mapě
// jsou v dlaždicích, kácený strom je jen kresba navíc. Stroje patří k vrstvě Doprava, dřevorubci k vrstvě Lidé.
// Vyzkoušení: ?tezba=1 v adrese pustí práci hned na všech pasekách (bez ohledu na den a hodinu), v konzoli izoTezba() vypíše stroje ve výřezu.
(() => {
  const ID = 'tezba';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  const FORCE = new URLSearchParams(location.search).get('tezba') === '1';
  let unsub = null;

  const NDIR = 32;
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const lit = (rgb, d) => { const f = (0.62 + 0.42 * Math.max(0, d)) / 0.88; return `rgb(${rgb.map((q) => Math.min(255, Math.round(q * f))).join(',')})`; };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // posun Europe/Prague proti UTC v sekundách (rozpis je podle pražského času); jednou za minutu, jako v doplňku pole
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let offT = -1e15, off = 0;
  const pragueOff = (t) => {
    if (Math.abs(t - offT) > 60000) {
      const p = Object.fromEntries(PRG.formatToParts(new Date(t)).map((q) => [q.type, +q.value]));
      offT = t; off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t) / 1000);
    }
    return off;
  };
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  const DK = [40, 40, 42], GL = [70, 92, 112], WOOD = [156, 112, 70], END = [214, 182, 132];
  const PAINT = [[222, 176, 40], [70, 128, 56]];               // žlutý nebo zelený lesní stroj
  const START = 7 * 3600, KONEC = 15.5 * 3600;

  // modely: kvádry [s0, s1, t0, t1, z0, z1, rgb] (s dopředu, t doleva, z nahoru; metry); sd = strana jeřábu, full = naložené klády
  function model(kind, c, sd, full) {
    const B = [], box = (...a) => B.push(a);
    if (kind === 'harvestor') {
      for (const t of [-1, 1]) for (const s of [2.0, 0.9, -1.0, -2.1]) box(s - 0.5, s + 0.5, t * 1.0, t * 1.45, 0, 1.1, DK);
      box(-2.9, -0.3, -1.05, 1.05, 0.8, 2.1, c); box(0.3, 3.0, -1.0, 1.0, 0.8, 1.5, c);
      box(0.8, 2.4, -0.9, 0.9, 1.5, 3.2, GL); box(0.7, 2.5, -1.0, 1.0, 3.2, 3.4, c);
      box(-0.4, 0.4, -0.4, 0.4, 2.1, 2.9, c); box(-0.2, 0.2, sd * 0.4, sd * 5.6, 2.6, 2.9, c);   // jeřáb do strany, k lesu
      box(-0.45, 0.45, sd * 5.4, sd * 6.2, 0.7, 2.6, [70, 70, 74]);                         // hlavice
    } else if (kind === 'vyvazecka') {
      for (const t of [-1, 1]) for (const s of [2.4, 1.3, -2.6, -3.7]) box(s - 0.5, s + 0.5, t * 1.0, t * 1.45, 0, 1.1, DK);
      box(0.8, 3.4, -1.05, 1.05, 0.8, 1.9, c); box(1.2, 2.6, -0.9, 0.9, 1.9, 3.2, GL); box(1.1, 2.7, -1.0, 1.0, 3.2, 3.4, c);
      box(-4.6, 0.6, -1.0, 1.0, 0.8, 1.2, DK);
      if (full) { box(-4.8, 0.3, -1.0, 1.0, 1.2, 2.5, WOOD); box(-4.85, -4.75, -1.0, 1.0, 1.2, 2.5, END); }
      for (const s of [-4.3, -2.4, -0.5]) for (const t of [-1, 1]) box(s, s + 0.15, t * 1.0, t * 1.15, 1.2, 2.8, DK);
      box(0.4, 0.9, -0.3, 0.3, 1.2, 3.0, c); box(-3.2, 0.9, -0.18, 0.18, 3.0, 3.25, c);   // složený jeřáb nad klanicemi
    } else if (kind === 'traktor') {                         // lesní kolový traktor s navijákem, klády vláčí za sebou
      for (const t of [-1, 1]) { box(1.0, 2.2, t * 0.75, t * 1.25, 0, 1.3, DK); box(-1.8, -0.6, t * 0.75, t * 1.25, 0, 1.3, DK); }
      box(-1.9, 2.6, -0.75, 0.75, 0.8, 1.7, c); box(-0.6, 0.8, -0.75, 0.75, 1.7, 3.0, GL); box(-0.7, 0.9, -0.85, 0.85, 3.0, 3.15, c);
      box(2.6, 2.85, -1.2, 1.2, 0.15, 1.0, DK); box(-2.3, -1.9, -1.0, 1.0, 0.5, 2.2, c);
      if (full) { box(-8.5, -2.3, -0.45, 0.45, 0, 0.55, WOOD); box(-8.55, -8.45, -0.45, 0.45, 0, 0.55, END); }
    } else if (kind === 'hromada') {                         // skládka klád podél cesty
      for (const [w, z0, z1] of [[1.4, 0, 0.6], [1.2, 0.6, 1.2], [0.9, 1.2, 1.75]]) for (let t = -w; t < w - 0.1; t += 0.45) {   // řady klád, čela světlá
        const L = 2.6 + rnd(t * 7 + z0) * 0.5;
        box(-L, L, t, t + 0.4, z0, z1, WOOD); box(L, L + 0.06, t + 0.03, t + 0.37, z0 + 0.03, z1 - 0.03, END); box(-L - 0.06, -L, t + 0.03, t + 0.37, z0 + 0.03, z1 - 0.03, END);
      }
    } else if (kind === 'drevorubec') {                      // ochranná přilba a oranžová bunda, pila v rukou
      box(-0.12, 0.12, -0.16, 0.16, 0, 0.85, [58, 62, 56]); box(-0.15, 0.15, -0.23, 0.23, 0.85, 1.5, [222, 100, 34]);
      box(-0.1, 0.1, -0.1, 0.1, 1.5, 1.72, [226, 188, 152]); box(-0.13, 0.13, -0.13, 0.13, 1.72, 1.86, [238, 120, 28]);
      box(0.15, 0.8, -0.06, 0.06, 0.8, 0.98, [226, 96, 32]);
    }
    return B;
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !(D.paseky || []).length) return;
      // stromy u pasek (stroj za korunou se schová): soubory po čtvercích, stáhnou se, až je paseka vidět zblízka
      const maStromy = new Set(), stromy = (i) => { for (const k of D.paseky[i].st || []) if (!maStromy.has(k)) { maStromy.add(k); fetch(`doplnky/${ID}/stromy_${k}.json?${D.stromy[k]}`).then((r) => (r.ok ? r.json() : [])).then(api.addTrees).catch(() => {}); } };
      const toImg = api.toImg, gz = api.gz, W = (q) => api.latLonToWorld(q[0], q[1]);

      // kraj paseky po 4 m: bod, tečna a normála ven (do lesa)
      const sites = D.paseky.map((P, i) => {
        const R = P.q.map(W), n = R.length;
        const inside = (x, y) => { let c = false; for (let k = 0, j = n - 1; k < n; j = k++) { const [ax, ay] = R[k], [bx, by] = R[j]; if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) c = !c; } return c; };
        const E = []; let L = 0;
        for (let k = 0; k < n; k++) {
          const [ax, ay] = R[k], [bx, by] = R[(k + 1) % n], l = Math.hypot(bx - ax, by - ay); if (!l) continue;
          const tx = (bx - ax) / l, ty = (by - ay) / l, m = Math.ceil(l / 4);
          for (let j = 0; j < m; j++) {
            const x = ax + (bx - ax) * j / m, y = ay + (by - ay) * j / m, o = inside(x - ty * 3, y + tx * 3) ? -1 : 1;
            E.push({ x, y, tx, ty, nx: -ty * o, ny: tx * o, o, d: L + l * j / m });
          }
          L += l;
        }
        const S = W(P.s), mid = R.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
        const rad = Math.max(...R.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
        const s0 = E.reduce((b, e) => (Math.hypot(e.x - S[0], e.y - S[1]) < Math.hypot(b.x - S[0], b.y - S[1]) ? e : b), E[0]);
        const S2 = [S[0] - s0.nx * 6, S[1] - s0.ny * 6];      // kde stroj u skládky stojí (kousek v pasece)
        const Dmax = Math.max(...E.map((e) => Math.hypot(e.x - S2[0], e.y - S2[1])));
        return { i, ha: P.ha, E, L, S, S2, sh: Math.atan2(s0.ty, s0.tx), mid, rad, Dmax, big: P.ha >= (D.harvestor_ha ?? 1) };
      }).filter((s) => s.E.length > 2);
      const edge = (F, d) => { d = ((d % F.L) + F.L) % F.L; let k = 0; while (k < F.E.length - 1 && F.E[k + 1].d <= d) k++; return F.E[k]; };

      // stroj mezi skládkou S a pracovištěm Wp: tam prázdný, nakládání, zpět plný, vykládka (120 s); délka kola podle nejvzdálenějšího
      // kraje paseky, ať se při pomalém posunu pracoviště nemění rychlost
      function shuttle(F, Wp, v, t) {
        const S = F.S2, dist = Math.hypot(Wp[0] - S[0], Wp[1] - S[1]), tt = dist / v, T = 2 * F.Dmax / v + 420, p = ((t % T) + T) % T;
        const at = (f) => [S[0] + (Wp[0] - S[0]) * f, S[1] + (Wp[1] - S[1]) * f], h = Math.atan2(Wp[1] - S[1], Wp[0] - S[0]);
        if (p < tt) return { q: at(p / tt), h, full: false };
        if (p < T - 120 - tt) return { q: Wp, h, full: (p - tt) / (T - 120 - 2 * tt) > 0.5 };
        if (p < T - 120) return { q: at(1 - (p - (T - 120 - tt)) / tt), h: h + Math.PI, full: true };
        return { q: S, h: h + Math.PI, full: p < T - 60 };
      }

      const SPR = new Map();
      function sprite(kind, c, sd, full, k) {
        const key = `${kind}${c}${sd}${full}${k}`; if (SPR.has(key)) return SPR.get(key);
        const a = k / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), sxv = -fy, syv = fx;
        const O = toImg(0, 0, 0), R = (s, t, h) => { const p = toImg(fx * s + sxv * t, fy * s + syv * t, h); return [p[0] - O[0], p[1] - O[1]]; };
        const vis = (nx, ny) => nx + ny < 0, sun = (nx, ny, nz) => nx * SUNV[0] + ny * SUNV[1] + nz * SUNV[2];
        const boxes = model(kind, c, sd, full).map((b) => [b, b[4], R((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, 0)[1]]).sort((p, q) => p[1] - q[1] || p[2] - q[2]);
        const faces = [];
        for (const [[s0, s1, t0, t1, z0, z1, rgb]] of boxes) {
          for (const [nx, ny, P0, P1] of [[fx, fy, [s1, t0], [s1, t1]], [-fx, -fy, [s0, t1], [s0, t0]], [sxv, syv, [s1, t1], [s0, t1]], [-sxv, -syv, [s0, t0], [s1, t0]]])
            if (vis(nx, ny)) faces.push([[R(P0[0], P0[1], z0), R(P1[0], P1[1], z0), R(P1[0], P1[1], z1), R(P0[0], P0[1], z1)], lit(rgb, sun(nx, ny, 0))]);
          faces.push([[R(s0, t0, z1), R(s1, t0, z1), R(s1, t1, z1), R(s0, t1, z1)], lit(rgb, sun(0, 0, 1))]);
        }
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [pts] of faces) for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
        const cw = Math.ceil(x1) - x0 + 2, chh = Math.ceil(y1) - y0 + 2, cv = document.createElement('canvas'); cv.width = cw; cv.height = chh;
        const g = cv.getContext('2d');
        for (const [pts, fill] of faces) { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0))); g.closePath(); g.fill(); }
        const im = g.getImageData(0, 0, cw, chh), d = im.data, solid = new Uint8Array(cw * chh);
        for (let i = 0; i < cw * chh; i++) { solid[i] = d[i * 4 + 3] >= 110 ? 1 : 0; d[i * 4 + 3] = solid[i] ? 255 : 0; }
        if (kind !== 'drevorubec') for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {   // obrys 1 px (postava by se v něm ztratila)
          const i = y * cw + x; if (solid[i]) continue;
          if ((x > 0 && solid[i - 1]) || (x < cw - 1 && solid[i + 1]) || (y > 0 && solid[i - cw]) || (y < chh - 1 && solid[i + cw])) d.set([27, 28, 34, 255], i * 4);
        }
        g.putImageData(im, 0, 0);
        const spr = { c: cv, x0, y0 }; SPR.set(key, spr); return spr;
      }

      // kácený strom (borovice): stojí, padá do paseky, leží a zkracuje se (odvětvení a řezání), pak zmizí; cyklus `cyk` s
      function tree(b, dir, ph, view, ctx) {
        let a, len = 1, crown = true;
        if (ph < 2) a = 0;
        else if (ph < 4.5) a = ((ph - 2) / 2.5) ** 2 * Math.PI / 2;
        else if (ph < 20) { a = Math.PI / 2; crown = ph < 9; len = ph < 9 ? 1 : 1 - (ph - 9) / 11; }
        else return;
        const z = gz(b[0], b[1]); if (api.occluded(b[0], b[1], z + 3)) return;
        const { sx, ox, oy } = view, H = 17, S = (f) => { const h = f * H * len, x = b[0] + dir[0] * Math.sin(a) * h, y = b[1] + dir[1] * Math.sin(a) * h; const p = toImg(x, y, Math.max(gz(x, y) + 0.3, z + Math.cos(a) * h)); return [ox + p[0] * sx, oy + p[1] * sx]; };
        const p0 = S(0), p1 = S(1), m = S(crown ? 0.55 : 1);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgb(150,92,60)'; ctx.lineWidth = Math.max(1, 0.45 / 0.2 * sx);
        ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...(crown ? m : p1)); ctx.stroke();
        if (crown) for (const [col, w, f0] of [['rgb(40,66,38)', 3.6, 0], ['rgb(74,112,58)', 2.2, 0.15]]) {   // koruna: tmavý obrys a světlejší horní vrstva
          const a0 = S(0.55 + 0.45 * f0); ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, w / 0.2 * sx);
          ctx.beginPath(); ctx.moveTo(a0[0], a0[1] - (f0 ? 0.6 / 0.2 * sx : 0)); ctx.lineTo(p1[0], p1[1] - (f0 ? 0.6 / 0.2 * sx : 0)); ctx.stroke();
        }
      }

      const draws = [];
      window.izoTezba = () => draws.filter((b) => !b.tree).map((b) => [b.kind, ...api.worldToLatLon(b.x, b.y).map((v) => +v.toFixed(5))]);   // test: co se kreslí, v konzoli
      unsub = api.onFrame((ctx, view) => {
        if (view.night > 0.45) return;
        const { sx } = view, now = Date.now(), loc = now / 1000 + pragueOff(now);
        const day = Math.floor(loc / 86400), wd = (day + 3) % 7, week = Math.floor((day + 3) / 7), sec = loc - day * 86400;
        const work = FORCE || (wd < 5 && sec >= START && sec < KONEC), t = FORCE ? sec : sec - START, t0 = wd * (KONEC - START) + t;   // t0: od pondělního rána, ať práce navazuje
        const active = FORCE ? sites : sites.map((F) => [rnd(week * 31 + F.i), F]).sort((p, q) => p[0] - q[0]).slice(0, Math.max(0, D.pracoviste ?? 3)).map((e) => e[1]);
        const machines = layerOn('l-traffic'), people = layerOn('l-people');
        draws.length = 0;
        for (const F of active) {
          if (view.eco && F.i % 2) continue;
          if (sx <= 0.12 || !view.vis(...toImg(F.mid[0], F.mid[1], 0), F.rad / 0.2 * sx + 50)) continue;
          stromy(F.i);
          if (machines) draws.push({ x: F.S[0], y: F.S[1], h: F.sh, kind: 'hromada', c: WOOD });   // skládka leží celý týden
          if (!work) continue;
          const c = PAINT[Math.floor(rnd(week + F.i * 7) * 2)], o = rnd(week * 7 + F.i) * F.L;
          if (F.big) {
            const e = edge(F, o + t0 * 0.02), hx = e.x - e.nx * 6, hy = e.y - e.ny * 6, cyk = 50, ph = ((t + F.i * 17) % cyk + cyk) % cyk;
            if (machines) {
              draws.push({ x: hx, y: hy, h: Math.atan2(e.ty, e.tx), kind: 'harvestor', c, sd: e.o });
              const f = Math.hypot(e.tx - e.nx * 0.5, e.ty - e.ny * 0.5);   // padá podél kraje před harvestor (vyvážečka čeká za ním)
              draws.push({ x: e.x + e.nx, y: e.y + e.ny, tree: true, dir: [(e.tx - e.nx * 0.5) / f, (e.ty - e.ny * 0.5) / f], ph });
              const s = shuttle(F, [hx - e.nx * 5 - e.tx * 8, hy - e.ny * 5 - e.ty * 8], 1.4, t0 + F.i * 101);
              draws.push({ x: s.q[0], y: s.q[1], h: s.h, kind: 'vyvazecka', c, full: s.full });
            }
          } else {
            const d = o + t0 * 0.004;
            for (const [j, dd] of [[0, 0], [1, 14]]) {
              const e = edge(F, d + dd), ph = ((t + F.i * 23 + j * 37) % 70 + 70) % 70;
              if (people) draws.push({ x: e.x - e.nx * 1.4, y: e.y - e.ny * 1.4, h: Math.atan2(e.ny, e.nx), kind: 'drevorubec', c: DK, saw: ph < 8 });
              if (machines || people) { const f = Math.hypot(e.nx - e.tx * 0.8, e.ny - e.ty * 0.8); draws.push({ x: e.x + e.nx * 0.4, y: e.y + e.ny * 0.4, tree: true, dir: [-(e.nx - e.tx * 0.8) / f, -(e.ny - e.ty * 0.8) / f], ph: ph < 8 ? 0 : ph - 8 + 2 }); }
            }
            const e = edge(F, d + 7);
            if (machines) { const s = shuttle(F, [e.x - e.nx * 10, e.y - e.ny * 10], 1.6, t0 + F.i * 101); draws.push({ x: s.q[0], y: s.q[1], h: s.h, kind: 'traktor', c, full: s.full }); }
          }
        }
        if (!draws.length) return;
        const q = Math.max(1, Math.round(sx)), { ox, oy } = view, ts = now / 1000;
        draws.sort((a, b) => toImg(a.x, a.y, 0)[1] - toImg(b.x, b.y, 0)[1]);
        for (const b of draws) {
          if (b.tree) { tree([b.x, b.y], b.dir, b.ph, view, ctx); continue; }
          if (b.kind === 'drevorubec' && sx < 0.3) continue;   // postavy jen zblízka
          const z = gz(b.x, b.y), [ix, iy] = toImg(b.x, b.y, z), k = ((Math.round(b.h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR;
          const spr = sprite(b.kind, b.c, b.sd ?? 1, !!b.full, k);
          api.drawOccluded(spr.c, ix + spr.x0, iy + spr.y0, spr.c.width, spr.c.height, b.x, b.y, z + 0.5, view);
          if (b.saw && !api.occluded(b.x, b.y, z + 1)) {      // piliny od pily
            ctx.fillStyle = 'rgba(228,204,150,0.8)';
            for (let j = 0; j < 5; j++) { const r = rnd(j + Math.floor(ts * 6)), pp = toImg(b.x + Math.cos(b.h) * 0.9 + (r - 0.5), b.y + Math.sin(b.h) * 0.9 + (rnd(j * 3 + Math.floor(ts * 6)) - 0.5), z + 0.4 + r * 0.6); ctx.fillRect(Math.round(ox + pp[0] * sx), Math.round(oy + pp[1] * sx), q, q); }
          }
        }
      }, { layer: 'world' });
    },
    onDestroy() { if (unsub) unsub(); },
  });
})();
