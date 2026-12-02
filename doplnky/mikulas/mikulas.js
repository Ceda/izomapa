// Doplněk „Mikuláš, anděl a čerti“: ilustrační skupinky chodí 5. 12. večer (pražský čas, výchozí 16:30–20:30) po ulicích
// každé části obce od domu k domu (okruhy z overlay_hook.py v site/doplnky/mikulas/trasy.json, stáhnou se jen v ten večer).
// Poloha z hodin: chůze 1 m/s, u každého domu 45 s, okruh se přes večer opakuje; všichni návštěvníci vidí totéž.
// ?mikulas=1: chodí hned (v konzoli izoMikulas()).
(() => {
  const ID = 'mikulas';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const V = 1.0, STOJI = 45, POSUN = 0.37;               // m/s, s u domu, posun skupin po okruhu
  const min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  // d = pražské datum a čas {m, d, h, min}
  const aktivni = (d, od = '16:30', dok = '20:30') => d.m === 12 && d.d === 5 && d.h * 60 + d.min >= min(od) && d.h * 60 + d.min < min(dok);
  // okruh {l, s, L, d} -> + C (kumulativní délky uzavřené čáry), L, T (doba okruhu)
  const priprav = (g) => {
    const l = g.l.slice(); if (l[0][0] !== l[l.length - 1][0] || l[0][1] !== l[l.length - 1][1]) l.push(l[0]);
    const C = [0]; for (let i = 1; i < l.length; i++) C.push(C[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const L = C[C.length - 1];
    return { ...g, l, C, L, T: L / V + g.s.length * STOJI };
  };
  const podel = (g, s) => {                              // [x, y, úhel] ve vzdálenosti s po okruhu
    s = ((s % g.L) + g.L) % g.L;
    let a = 0, b = g.C.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (g.C[m] <= s) a = m; else b = m; }
    const [p, q] = [g.l[a], g.l[b]], f = (s - g.C[a]) / ((g.C[b] - g.C[a]) || 1);
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])];
  };
  // skupina gi v čase t (s); off = posun postavy po trase za Mikulášem (m, záporně)
  const poloha = (g, gi, t, off = 0) => {
    let tau = (((t + gi * POSUN * g.T) % g.T) + g.T) % g.T, s = 0, stoji = false, dvere = -1, tw = 0;
    for (let i = 0; i < g.s.length; i++) {
      if (tau < STOJI) { s = g.s[i]; stoji = true; dvere = i; tw = tau; break; }
      tau -= STOJI;
      const d = (i + 1 < g.s.length ? g.s[i + 1] : g.L) - g.s[i];
      if (tau * V < d) { s = g.s[i] + tau * V; break; }
      tau -= d / V;
    }
    const [x, y, a] = podel(g, s + off);
    return { x, y, a, stoji, dvere, tw };   // tw = jak dlouho už stojí u domu (s)
  };
  // ---- kreslení
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  const TEST = new URLSearchParams(location.search).get('mikulas') === '1';
  const RGB = { w: [236, 232, 222], r: [176, 30, 36], g: [222, 182, 70], s: [232, 190, 160], b: [246, 246, 240], k: [28, 26, 26],
    c: [34, 30, 30], c2: [70, 60, 56], t: [222, 40, 52], h: [230, 220, 196], br: [120, 82, 44], bt: [86, 58, 30], wi: [214, 226, 246], vl: [236, 200, 96] };
  let palF = -1, PAL = {};
  const palette = (night) => {                             // za tmy ztmavené jako dlaždice (jako zver), lucerna svítí dál
    const f = Math.round((1 - 0.45 * Math.min(1, night)) * 50) / 50;
    if (f !== palF) { palF = f; PAL = Object.fromEntries(Object.entries(RGB).map(([k, c]) => [k, `rgb(${c.map((q) => Math.round(q * f)).join(',')})`])); PAL.lamp = '#ffd77a'; }
    return PAL;
  };
  // postavy: obdélníky [x, y, š, v, barva] v bodech 10 cm, čelem doprava, y = 0 je zem, nahoru záporně
  const FIG = {
    mikulas: [[-4, -13, 3, 13, 'r'], [-3, -12, 6, 12, 'w'], [-4, -14.5, 7, 2.2, 'r'], [-0.6, -12.5, 0.8, 12.5, 'g'], [-1, -17, 3, 3, 's'],
      [-1, -15.2, 3.4, 3, 'b'], [-1.2, -21, 3.4, 4.2, 'w'], [-1.2, -17.6, 3.4, 0.7, 'g'], [0.1, -20.6, 0.8, 2.8, 'g'], [2.8, -11.5, 1.2, 1.2, 's'],
      [4, -20, 0.6, 20, 'g'], [4, -21.6, 2, 0.6, 'g'], [5.4, -21.6, 0.6, 1.8, 'g']],
    andel: [[-6.5, -14.5, 4.5, 6, 'wi'], [-5.5, -9, 3.5, 3, 'wi'], [-2.5, -11, 5, 11, 'w'], [-2.5, -11.5, 5, 1, 'g'], [-1, -14.4, 2.6, 2.8, 's'],
      [-1.4, -15.3, 3.2, 1.2, 'vl'], [-1.5, -14.2, 0.9, 3, 'vl'], [2.4, -9.5, 1, 1, 's'], [3, -9, 0.4, 1.6, 'k'], [2.5, -7.5, 1.5, 2, 'lamp']],
    cert: [[-5.6, -14, 2.8, 6.5, 'br'], [-5.6, -12, 2.8, 0.5, 'bt'], [-5.6, -10, 2.8, 0.5, 'bt'], [-3, -13, 6, 7.5, 'c'], [-3.4, -11, 0.7, 1.2, 'c2'],
      [2.4, -9, 0.8, 1.2, 'c2'], [-1.5, -16.2, 3.6, 3.4, 'c'], [1.2, -15.2, 0.6, 0.6, 'w'], [2.1, -13.8, 0.7, 1.8, 't'], [-1.3, -17.8, 0.6, 1.8, 'h'],
      [1.1, -17.8, 0.6, 1.8, 'h'], [-5, -6.5, 2, 0.5, 'c'], [-5.6, -7, 0.6, 1, 'c']],
  };
  const NOHY = [[[-2, -6, 1.3, 6, 'c'], [1, -6, 1.3, 6, 'c']], [[-1.2, -6, 1.3, 6, 'c'], [0.3, -6, 1.3, 6, 'c']]];   // čert: 2 fáze chůze
  const NAME = { mikulas: 'Mikuláš', andel: 'Anděl', cert: 'Čert' };
  const CLEN = [['mikulas', 0, 0], ['andel', -1.6, 0.8], ['cert', -3.1, -0.7], ['cert', -4.6, 0.6]];   // [postava, za Mikulášem m, do strany m]

  const SPR = new Map();
  const sprite = (f, dir, krok, sw, P, u) => {           // postava jako plátno v pixelech obrazovky, s tmavým obrysem; cache podle vzhledu
    const key = `${f}|${dir}|${krok}|${sw}|${palF}|${u.toFixed(2)}`;
    let c = SPR.get(key);
    if (c) return c;
    if (SPR.size > 300) SPR.clear();
    const F = f === 'cert' ? [...NOHY[krok], ...FIG.cert] : FIG[f], X = Math.round(8 * u) + 1, Y = Math.round(23 * u) + 1;
    c = document.createElement('canvas'); c.width = Math.ceil(16 * u) + 2; c.height = Math.ceil(24 * u) + 2;
    const g = c.getContext('2d');
    const Q = (x, y, w, h) => [Math.round(X + (dir > 0 ? x : -x - w) * u), Math.round(Y + y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))];
    g.fillStyle = 'rgba(20,18,22,0.85)'; for (const [x, y, w, h] of F) { const r = Q(x, y, w, h); g.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2); }
    for (const [x, y, w, h, cl] of F) { g.fillStyle = P[cl]; g.fillRect(...Q(x, y, w, h)); }
    if (f === 'cert') { g.fillStyle = P.h; for (let j = 1; j <= 5; j++) g.fillRect(...Q(3 + j * 0.45 + sw * 0.75 * j / 5, -9 + j * 0.9, 0.5, 0.5)); }   // řetěz
    SPR.set(key, c); return c;
  };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.otisk) return;
      const toImg = api.toImg, gz = api.gz, drawn = [];
      let G = null, skok = false, nacteno = false, akt = TEST, kdy = 0, unsub = null, unsubClick = null, pop = null;
      const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      const hlidej = () => {                               // jednou za minutu: je večer 5. 12.? teprve pak stáhne trasy
        const p = Object.fromEntries(PRG.formatToParts(new Date()).map((q) => [q.type, +q.value]));
        akt = TEST || aktivni({ m: p.month, d: p.day, h: p.hour, min: p.minute }, D.od, D.do);
        if (akt && !nacteno) {
          nacteno = true;
          fetch(`doplnky/${ID}/trasy.json?${D.otisk}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) G = d.g.map(priprav); }).catch(() => {});
        }
      };
      const skryte = (x, y, z) => api.occluded(x, y, z + 0.2) || api.occluded(x, y, z + 1.6);   // nohy a hlava každý snímek jako chodci (na obrazovce je jich pár)
      unsub = api.onFrame((ctx, view) => {
        drawn.length = 0;
        const now = Date.now();
        if (now - kdy > 60000) { kdy = now; hlidej(); }
        if (!akt || !G || !layerOn('l-people')) return;
        if (TEST && !skok) {                                // ?mikulas=1: jednou skočit na první skupinku zblízka
          skok = true; const p = poloha(G[0], 0, now / 1000), ip = toImg(p.x, p.y, gz(p.x, p.y));
          api.panTo(ip[0], ip[1], api.getView().zoom * 4 / view.sx, false); return;
        }
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;   // bod 10 cm jako chodci
        if (u < 0.3) return;
        const t = now / 1000, P = palette(view.night), { sx, ox, oy } = view, list = [], noc = Math.min(1, view.night);
        const scr = (x, y, z) => { const ip = toImg(x, y, z); return [ox + ip[0] * sx, oy + ip[1] * sx, ip]; };
        G.forEach((g, gi) => {
          const lead = poloha(g, gi, t);
          const L0 = scr(lead.x, lead.y, gz(lead.x, lead.y));
          if (!view.vis(L0[2][0], L0[2][1], 60)) return;
          if (lead.stoji && !skryte(lead.x, lead.y, gz(lead.x, lead.y))) {                                 // otevřené dveře: teplé světlo, náběh a dohasnutí 3 s
            const [dx, dy] = g.d[lead.dvere], dd = Math.hypot(dx - lead.x, dy - lead.y) || 1, k = Math.min(dd, 4) / dd;   // adresní bod leží uvnitř domu: světlo jen kousek od skupiny směrem k němu
            const qx = lead.x + (dx - lead.x) * k, qy = lead.y + (dy - lead.y) * k, D0 = scr(qx, qy, gz(qx, qy) + 0.3), f = Math.min(1, lead.tw / 3, (STOJI - lead.tw) / 3);
            const r = 22 * u, gr = ctx.createRadialGradient(D0[0], D0[1], 0, D0[0], D0[1], r);
            gr.addColorStop(0, `rgba(255,206,130,${0.7 * f})`); gr.addColorStop(1, 'rgba(255,206,130,0)');
            ctx.fillStyle = gr; ctx.fillRect(D0[0] - r, D0[1] - r, 2 * r, 2 * r);
          }
          const smer = lead.stoji ? Math.sign(scr(...g.d[lead.dvere], 0)[0] - L0[0]) || 1 : 0;
          CLEN.slice(0, 3 + (gi % 2 ? 0 : 1)).forEach(([f, za, bok], k) => {
            const p = poloha(g, gi, t, za), nx = -Math.sin(p.a), ny = Math.cos(p.a), x = p.x + nx * bok, y = p.y + ny * bok, z = gz(x, y);
            if (view.season === 'winter' && !lead.stoji) for (let j = 1; j <= 5; j++) {   // stopy ve sněhu za postavou
              const q = poloha(g, gi, t, za - j * 0.8), S = scr(q.x + nx * bok, q.y + ny * bok, gz(q.x, q.y));
              ctx.fillStyle = `rgba(110,120,140,${0.45 - j * 0.07})`; ctx.fillRect(Math.round(S[0]), Math.round(S[1]), Math.max(1, Math.round(u * 0.8)), Math.max(1, Math.round(u * 0.5)));
            }
            if (api.occluded(x, y, z + 0.2) && api.occluded(x, y, z + 2)) return;   // celá za domem nebo stromem: nekreslit ani neklikat
            const S = scr(x, y, z), b = scr(x + Math.cos(p.a), y + Math.sin(p.a), z);
            list.push({ S, x, y, z, f, dir: smer || (b[0] >= S[0] ? 1 : -1), jde: !lead.stoji, k: gi * 8 + k, g });
          });
        });
        list.sort((a, b) => a.S[1] - b.S[1]);
        for (const o of list) {                          // postava do malého plátna, jádro z něj vystřihne, co je před ní (koruny, domy), jako u aut
          const krok = Math.floor(t * 2.2 + o.k) % 2, sw = o.f === 'cert' ? Math.round(Math.sin(t * 4 + o.k) * 2) : 0;
          const hop = o.f === 'cert' ? Math.abs(Math.sin(t * (o.jde ? 5 : 3) + o.k)) * (o.jde ? 1.4 : 0.8) : o.jde ? krok * 0.4 : 0;
          const img = sprite(o.f, o.dir, o.f === 'cert' && o.jde ? krok : 0, sw, P, u);
          const X = Math.round(o.S[0]), Y = Math.round(o.S[1] - hop * u), x0 = X - Math.round(8 * u) - 1, y0 = Y - Math.round(23 * u) - 1;
          api.drawOccluded(img, (x0 - ox) / sx, (y0 - oy) / sx, img.width / sx, img.height / sx, o.x, o.y, o.z, view);
          if (o.f === 'andel' && noc > 0.2 && !skryte(o.x, o.y, o.z)) {   // lucerna svítí
            const lx = X + o.dir * 3.2 * u, ly = Y - 6.5 * u, r = 22 * u, gr = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
            gr.addColorStop(0, `rgba(255,214,140,${0.45 * noc})`); gr.addColorStop(1, 'rgba(255,214,140,0)');
            ctx.fillStyle = gr; ctx.fillRect(lx - r, ly - r, 2 * r, 2 * r);
          }
          drawn.push([X - 6.5 * u, Y - 22 * u, 13 * u, 22 * u, o.f, o.g.n]);
        }
      }, { layer: 'world' });
      if (TEST) window.izoMikulas = () => ({ aktivni: akt, skupiny: (G || []).map((g) => `${g.n} ${Math.round(g.L)} m`), drawn: drawn.map((d) => d[4]),
        vedouci: (G || []).map((g, gi) => { const p = poloha(g, gi, Date.now() / 1000); return [g.n, Math.round(p.x), Math.round(p.y), p.stoji]; }) });
      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect(), pad = 6;
        const hit = [...drawn].reverse().find(([x, y, w, h]) => e.screenX >= x - pad && e.screenX <= x + w + pad && e.screenY >= y - pad && e.screenY <= y + h + pad);
        if (!r || !hit) return false;
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = `${NAME[hit[4]]} · ${hit[5]} · ilustrační`; pop.appendChild(b);
        const tx = document.createElement('div');
        tx.textContent = 'Mikulášská obchůzka je ilustrační: 5. prosince večer chodí po každé části obce skupinka od domu k domu, trasa a čas jsou vymyšlené, všichni návštěvníci vidí totéž.';
        pop.appendChild(tx); document.body.appendChild(pop);
        return true;
      }, { priority: 4 });
      this.konec = () => { if (unsub) unsub(); if (unsubClick) unsubClick(); closePop(); };
    },
    onDestroy() { this.konec?.(); },
  });
})();
