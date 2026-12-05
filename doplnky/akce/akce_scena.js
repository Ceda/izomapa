// Scény k akcím (doplněk akce), zatím „krampus“: čertovská show – Krampusové s rohy, metlami a zvonci dovádějí v kruhu,
// vybíhají na diváky, jednou za minutu společný tanec s ohňovým výšlehem, ohnivé koše a hustý dav diváků kolem.
// Stahuje se jen v době akce (akce.js), kreslí ilustrační scénu na místě akce; všichni vidí totéž (podle hodin).
// Rozhraní: Izomapa.getLib('akce_scena') = { start(api), nastav([{typ, q: [lat, lon], r, nazev, url}]) }.
(() => {
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('akce_scena')) return;
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  // pevné „náhodné“ číslo 0–1 podle indexu, ať všichni návštěvníci vidí totéž
  const h = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  const RGB = { f: [54, 38, 27], f2: [92, 66, 44], k: [24, 20, 18], m: [200, 164, 122], e: [236, 40, 28], h: [228, 216, 188],
    b: [214, 172, 58], t: [196, 40, 52], r: [116, 86, 48] };
  let palF = -1, P = {};
  const paleta = (night) => {
    const f = Math.round((1 - 0.45 * Math.min(1, night)) * 50) / 50;
    if (f !== palF) { palF = f; P = Object.fromEntries(Object.entries(RGB).map(([k, c]) => [k, `rgb(${c.map((q) => Math.round(q * f)).join(',')})`])); P.e = '#ff3a20'; }
    return P;
  };
  // Krampus čelem doprava, body 10 cm, y = 0 zem: chlupatý kožich, dřevěná maska s rudýma očima a jazykem, dlouhé rohy, zvonce
  const TELO = [[-2.4, -0.8, 2, 0.8, 'k'], [0.6, -0.8, 2, 0.8, 'k'], [-3.6, -15, 7.2, 8.6, 'f'], [-3.6, -13, 1.2, 6, 'f2'], [2.4, -12, 1.2, 5, 'f2'],
    [-3.2, -8.8, 6.4, 0.8, 'k'], [-2.2, -8.4, 1.3, 1.5, 'b'], [0.7, -8.4, 1.3, 1.5, 'b'], [-4.8, -14.2, 1.5, 5.4, 'f'], [3.3, -14.2, 1.5, 4.6, 'f'],
    [-2.8, -18.4, 1.4, 4.6, 'f'], [-1.6, -19.2, 4.4, 4.4, 'm'], [1.1, -18.2, 0.9, 0.8, 'e'], [-0.6, -18.2, 0.9, 0.8, 'e'], [0.2, -16.2, 2, 0.8, 'k'],
    [1.4, -15.6, 0.8, 1.8, 't'], [-1.4, -21.2, 0.9, 2.2, 'h'], [-2.2, -22.6, 0.9, 1.6, 'h'], [-2.9, -23.4, 0.8, 1, 'h'],
    [1.5, -21.2, 0.9, 2.2, 'h'], [2.2, -22.8, 0.9, 1.8, 'h'], [2.9, -23.6, 0.8, 1, 'h']];
  const NOHY = [[[-2.2, -7, 1.6, 6.4, 'f'], [0.8, -7, 1.6, 6.4, 'f']], [[-1.4, -7, 1.6, 6.4, 'f'], [0.2, -7, 1.6, 6.4, 'f']]];
  const SPR = new Map();
  const sprite = (dir, krok, sw, u) => {
    const key = `${dir}|${krok}|${sw}|${palF}|${u.toFixed(2)}`;
    let c = SPR.get(key);
    if (c) return c;
    if (SPR.size > 200) SPR.clear();
    const F = [...NOHY[krok], ...TELO], X = Math.round(9 * u) + 1, Y = Math.round(25 * u) + 1;
    c = document.createElement('canvas'); c.width = Math.ceil(18 * u) + 2; c.height = Math.ceil(26 * u) + 2;
    const g = c.getContext('2d');
    const Q = (x, y, w, hh) => [Math.round(X + (dir > 0 ? x : -x - w) * u), Math.round(Y + y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(hh * u))];
    g.fillStyle = 'rgba(16,12,10,0.85)'; for (const [x, y, w, hh] of F) { const r = Q(x, y, w, hh); g.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2); }
    for (const [x, y, w, hh, cl] of F) { g.fillStyle = P[cl]; g.fillRect(...Q(x, y, w, hh)); }
    g.fillStyle = P.r; for (let j = 0; j < 7; j++) g.fillRect(...Q(4.6 + j * 0.6, -13.5 - j * (0.9 - sw * 0.35), 0.6, 0.6));   // metla, švihá
    SPR.set(key, c); return c;
  };

  let S = [], api = null, unsub = null, drawn = [], pop = null;
  const PERIODA = 60, TANEC = 9;                      // každou minutu 9 s společný tanec uprostřed s výšlehem ohně
  const priprav = (s) => {
    const [cx, cy] = api.latLonToWorld(s.q[0], s.q[1]), R = s.r || 8;
    const kramp = Array.from({ length: s.krampusu || 9 }, (_, i) => ({ i, r0: R * (0.35 + 0.5 * h(i)), w: (h(i + 50) < 0.5 ? -1 : 1) * (0.25 + 0.3 * h(i + 9)), f0: h(i + 3) * 6.28 }));
    const divaci = [];
    for (let i = 0, n = s.divaku || 120; i < n; i++) {   // prstenec diváků za ohni, hustší vepředu (k jihozápadu, kde je kamera)
      const a = h(i + 200) * 6.28, d = R + 1.4 + Math.sqrt(h(i + 400)) * (s.pas || 5);
      divaci.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, i, kid: h(i + 600) < 0.22 });
    }
    const ohne = [0, 1, 2, 3, 4, 5].map((k) => { const a = k * 1.0472 + 0.4; return { x: cx + Math.cos(a) * (R + 0.6), y: cy + Math.sin(a) * (R + 0.6) }; });
    return { ...s, cx, cy, R, kramp, divaci, ohne, ok: [], okT: 0 };
  };
  const poloha = (s, k, t) => {                         // kruh, výpady na diváky; v tanci kruh uprostřed a skoky
    const faze = t % PERIODA;
    if (faze < TANEC) { const a = (k.i / s.kramp.length) * 6.28 + t * 0.9; return { x: s.cx + Math.cos(a) * 2.4, y: s.cy + Math.sin(a) * 2.4, a: a + 1.57, hop: Math.abs(Math.sin(t * 7 + k.i)) * 2.4, tanec: true }; }
    const a = k.f0 + t * k.w, vypad = Math.max(0, Math.sin(t * 0.7 + k.i * 1.7)) ** 6;   // občas vyběhne až k divákům
    const r = k.r0 + (s.R + 0.8 - k.r0) * vypad;
    return { x: s.cx + Math.cos(a) * r, y: s.cy + Math.sin(a) * r, a: a + (k.w > 0 ? 1.57 : -1.57), hop: Math.abs(Math.sin(t * 5 + k.i)) * 1.2, tanec: false };
  };
  const ohen = (ctx, X, Y, u, t, i, sila, night) => {   // plamen z pixelů s mihotáním a záře
    const r = (30 + 24 * sila) * u, gr = ctx.createRadialGradient(X, Y - 6 * u, 0, X, Y - 6 * u, r);
    gr.addColorStop(0, `rgba(255,150,60,${(0.25 + 0.45 * night) * (0.7 + 0.3 * sila)})`); gr.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = gr; ctx.fillRect(X - r, Y - 6 * u - r, 2 * r, 2 * r);
    const v = 8 + 16 * sila;
    for (let j = 0; j < 6; j++) {
      const fl = 0.55 + 0.45 * Math.sin(t * (9 + j) + i * 3 + j), hh = v * fl * (1 - j * 0.1);
      ctx.fillStyle = j < 2 ? '#ffe9a0' : j < 4 ? '#ffae34' : '#e8521c';
      ctx.fillRect(Math.round(X + (j - 2.5) * 1.3 * u), Math.round(Y - (3 + hh) * u), Math.max(1, Math.round(1.3 * u)), Math.max(1, Math.round(hh * u)));
    }
    for (let j = 0; j < 3 + 4 * sila; j++) {           // jiskry
      const p = (t * 0.8 + h(i * 7 + j)) % 1;
      ctx.fillStyle = `rgba(255,${180 + 60 * h(j)},80,${1 - p})`;
      ctx.fillRect(Math.round(X + (h(j + i) - 0.5) * 8 * u + Math.sin(t * 3 + j) * u), Math.round(Y - (6 + v + p * 24) * u), Math.max(1, Math.round(0.5 * u)), Math.max(1, Math.round(0.5 * u)));
    }
  };
  const kresli = (ctx, view) => {
    drawn = [];
    if (!S.length || !layerOn('l-people')) return;
    const { toImg, gz } = api, u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;
    if (u < 0.3) return;
    const t = Date.now() / 1000, pal = paleta(view.night), noc = Math.min(1, view.night), { sx, ox, oy } = view;
    const scr = (x, y, z) => { const ip = toImg(x, y, z); return [ox + ip[0] * sx, oy + ip[1] * sx, ip]; };
    for (const s of S) {
      const C = scr(s.cx, s.cy, gz(s.cx, s.cy));
      if (!view.vis(C[2][0], C[2][1], 120)) continue;
      if (t - s.okT > 2) {                              // zakrytí stojících diváků a košů jednou za 2 s, ne každý snímek
        s.okT = t;
        // zakryti: false = nádvoří uvnitř obrysu budovy (obrys je konvexní obal, nádvoří do U by schoval celé)
        s.ok = s.divaci.map((d) => s.zakryti === false || !api.occluded(d.x, d.y, gz(d.x, d.y) + 1));
        s.okOhne = s.ohne.map((o) => s.zakryti === false || !api.occluded(o.x, o.y, gz(o.x, o.y) + 0.8));
      }
      const faze = t % PERIODA, list = [];
      s.divaci.forEach((d, j) => { if (s.ok[j]) list.push({ typ: 'd', d, Y: scr(d.x, d.y, 0)[1] }); });
      s.ohne.forEach((o, j) => { if (s.okOhne?.[j]) list.push({ typ: 'o', o, j, Y: scr(o.x, o.y, 0)[1] }); });
      for (const k of s.kramp) { const p = poloha(s, k, t); list.push({ typ: 'k', k, p, Y: scr(p.x, p.y, 0)[1] }); }
      list.sort((a, b) => a.Y - b.Y);
      // výšleh uprostřed na začátku tance (pyrotechnika), pod postavami
      if (faze < 2.5) ohen(ctx, C[0], C[1], u * 1.6, t, 99, 1 - faze / 2.5, Math.max(0.6, noc));
      for (const q of list) {
        if (q.typ === 'd') {
          const { d } = q, z = gz(d.x, d.y);
          api.drawPerson(d.x, d.y, z, d.i, { season: view.season, kid: d.kid, dx: s.cx - d.x, dy: s.cy - d.y, frame: faze < TANEC && h(d.i) < 0.4 ? Math.floor(t * 4 + d.i) % 2 : 0 }, view);
        } else if (q.typ === 'o') {
          const { o } = q, z = gz(o.x, o.y), B = scr(o.x, o.y, z);
          ctx.fillStyle = pal.k; ctx.fillRect(Math.round(B[0] - 4 * u), Math.round(B[1] - 4.5 * u), Math.round(8 * u), Math.round(2.2 * u));   // koš
          ctx.fillRect(Math.round(B[0] - 0.5 * u), Math.round(B[1] - 2.5 * u), Math.max(1, Math.round(u)), Math.round(2.5 * u));
          ohen(ctx, B[0], B[1] - 3.5 * u, u, t, q.j, faze < TANEC ? 0.9 : 0.55, noc);
        } else {
          const { k, p } = q, z = gz(p.x, p.y), Sx = scr(p.x, p.y, z), b = scr(p.x + Math.cos(p.a), p.y + Math.sin(p.a), z);
          const krok = Math.floor(t * 5 + k.i) % 2, sw = Math.round(Math.sin(t * (p.tanec ? 9 : 6) + k.i));
          const img = sprite(b[0] >= Sx[0] ? 1 : -1, krok, sw, u);
          const X = Math.round(Sx[0]), Y = Math.round(Sx[1] - p.hop * u), x0 = X - Math.round(9 * u) - 1, y0 = Y - Math.round(25 * u) - 1;
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(X - 3 * u, Math.round(Sx[1] - 0.6 * u), 6 * u, Math.max(1, u));
          if (s.zakryti === false) ctx.drawImage(img, x0, y0);
          else api.drawOccluded(img, (x0 - ox) / sx, (y0 - oy) / sx, img.width / sx, img.height / sx, p.x, p.y, z, view);
          drawn.push([X - 5 * u, Y - 24 * u, 10 * u, 24 * u, s]);
        }
      }
    }
  };
  const lib = {
    start(a) {
      if (api) return;
      api = a;
      unsub = api.onFrame(kresli, { layer: 'world' });
      api.onMapClick?.((e) => {                           // klik na Krampuse: co to je a odkaz na akci
        pop?.remove(); pop = null;
        const hit = [...drawn].reverse().find(([x, y, w, hh]) => e.screenX >= x - 6 && e.screenX <= x + w + 6 && e.screenY >= y - 6 && e.screenY <= y + hh + 6);
        const r = document.getElementById('osd')?.getBoundingClientRect();
        if (!hit || !r) return false;
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = `Krampus · ${hit[4].nazev} · ilustrační`;
        const tx = document.createElement('div'); tx.textContent = 'Scéna je ilustrační: kreslí se po dobu akce z programu, skuteční čerti a diváci vypadají jinak. ';
        if (/^https:\/\//.test(hit[4].url || '')) { const o = document.createElement('a'); o.href = hit[4].url; o.target = '_blank'; o.rel = 'noopener'; o.textContent = 'Detail akce ↗'; o.style.color = '#9fd97a'; tx.append(o); }
        pop.append(b, tx); document.body.append(pop);
        return true;
      }, { priority: 4 });
    },
    nastav(sceny) {
      const klic = (s) => `${s.q}|${s.nazev}`;
      if (sceny.map(klic).join() === S.map(klic).join()) return;
      S = api ? sceny.map(priprav) : [];
      if (!S.length) { pop?.remove(); pop = null; }
    },
  };
  Izomapa.registerLib('akce_scena', lib);
})();
