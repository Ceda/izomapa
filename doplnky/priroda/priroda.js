// Doplněk „Příroda“: chráněná území a památné stromy z otevřených dat AOPK ČR (assets/doplnky/priroda.json, nastroje/priroda.py).
// Hranice území je jemná zelená přerušovaná čára po terénu (zdálky a na středním přiblížení, zblízka zmizí), zdálky s názvem.
// Památný strom má zblízka malou zelenou cedulku, schovanou za domy a korunami. Klik do území doplní kartu místa, klik na
// cedulku nebo název ukáže kartu s údaji AOPK.
(() => {
  const ID = 'priroda';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsub = null, unsubClick = null, timer = 0;
  const $ = (id) => document.getElementById(id);
  const layerOn = (id) => { const e = $(id); return !e || e.checked; };
  const inRing = (x, y, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    return c;
  };
  const inPoly = (x, y, p) => inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h));
  const ha = (v) => (Number.isFinite(v) ? `${v.toLocaleString('cs-CZ', { maximumFractionDigits: v < 10 ? 2 : 0 })} ha` : null);

  // shortcut: API doplňků nemá showCard, proto se plní karta jádra (40-karta.js) přes její prvky; až jádro dostane api.showCard, přejít na něj
  function karta({ title, text, rows, link, keep }) {
    const card = $('card'), t = $('cardTitle'), dl = $('cardDl'), ln = $('cardLinks');
    if (!card || !t || !dl || !ln) return;
    if (!keep) { $('cardClose')?.click(); ln.replaceChildren(); if ($('report')) $('report').hidden = true; }   // zavřít = zrušit výběr budovy
    t.textContent = title;
    if ($('cardText')) { $('cardText').hidden = !text; $('cardText').textContent = text || ''; }
    dl.replaceChildren();
    for (const [k, v] of rows) {
      if (v === undefined || v === null || v === '') continue;
      const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; dl.append(dt, dd);
    }
    if (link) { const a = document.createElement('a'); a.href = link[0]; a.target = '_blank'; a.rel = 'noopener'; a.textContent = link[1]; ln.prepend(a); }
    card.style.transform = ''; card.hidden = false;
  }
  const kartaUzemi = (u, dalsi, zdroj, keep) => karta({
    title: u.n, text: [u.katn, ha(u.ha)].filter(Boolean).join(', '), keep,
    rows: [['Kód lokality', typeof u.kod === 'string' ? u.kod : null], ['Leží také v', dalsi.map((o) => `${o.kat} ${o.n}`).join(', ')], ['Zdroj dat', zdroj]],
    link: u.url ? [u.url, 'Ústřední seznam ochrany přírody ↗'] : null,
  });

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D) return;
      const U = D.uzemi || [], S = D.stromy || [], zdroj = D.zdroj || '© AOPK ČR';
      const bbox = (pts) => pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
      const L = [];                                           // úseky hranic s obdélníkem v pixelech mapy: CHKO a PO pokrývají skoro celou mapu, kreslí se jen hranice na obrazovce
      for (const u of U) { u.ib = bbox(u.q.flatMap((p) => p[0])); for (const l of u.hr) L.push({ l, ib: bbox(l) }); }
      if (!document.getElementById('l-priroda')) {           // vlastní přepínač ve Vrstvách, před „Zvýraznit budovy“
        const lab = document.createElement('label'), box = document.getElementById('l-hover')?.closest('label');
        lab.innerHTML = '<input type="checkbox" id="l-priroda" checked> Chráněná území';
        if (box) box.before(lab); else document.querySelector('.layers')?.append(lab);
      }
      const gC = document.createElement('canvas'), g = gC.getContext('2d');
      let drawnL = [], drawnT = [];

      unsub = api.onFrame((ctx, view) => {
        const { sx, ox, oy, cw, ch } = view;
        drawnL = []; drawnT = [];
        if (!layerOn('l-priroda')) return;                    // hranice, názvy i cedulky stromů vypne přepínač
        const onScr = (b) => ox + b[2] * sx > 0 && oy + b[3] * sx > 0 && ox + b[0] * sx < cw && oy + b[1] * sx < ch;
        const vis = U.filter((u) => onScr(u.ib)), lines = L.filter((o) => onScr(o.ib));
        if (sx < 0.9 && lines.length) {                         // hranice: zblízka (od 0,6) postupně mizí
          // zdálky jsou stromy pod pixel, čára jde rovnou na plátno; od středního přiblížení přes drawGround (vyřízne domy a koruny)
          const ground = sx >= 0.3 && !view.eco && api.drawGround, c = ground ? g : ctx;
          const PW = Math.ceil(cw / 128) * 128, PH = Math.ceil(ch / 128) * 128;
          if (ground) { if (gC.width !== PW || gC.height !== PH) { gC.width = PW; gC.height = PH; } else g.clearRect(0, 0, PW, PH); }
          c.save();
          c.globalAlpha = sx > 0.6 ? (0.9 - sx) / 0.3 : 1;
          c.lineJoin = 'round'; c.lineCap = 'round';
          for (const [w, col, dash] of [[3, 'rgba(240,246,236,0.35)', []], [1.5, 'rgba(46,125,50,0.75)', [7, 5]]]) {   // světlý lem pod čárkovanou čarou
            c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash); c.beginPath();
            for (const { l } of lines) l.forEach(([x, y], k) => (k ? c.lineTo(ox + x * sx, oy + y * sx) : c.moveTo(ox + x * sx, oy + y * sx)));
            c.stroke();
          }
          c.restore();
          if (ground) {
            // stromy a domy jen kolem viditelných hranic: obdélník čar na obrazovce převedený do metrů (+40 m na výšku terénu a koruny)
            const b = bbox(lines.flatMap((o) => [[o.ib[0], o.ib[1]], [o.ib[2], o.ib[3]]]));
            const c0 = [Math.max(b[0], -ox / sx), Math.max(b[1], -oy / sx)], c1 = [Math.min(b[2], (cw - ox) / sx), Math.min(b[3], (ch - oy) / sx)];
            const cor = [[c0[0], c0[1]], [c1[0], c0[1]], [c0[0], c1[1]], [c1[0], c1[1]]].map(([X, Y]) => api.imgToWorld(X, Y));
            api.drawGround(gC, -ox / sx, -oy / sx, PW / sx, PH / sx, [Math.min(...cor.map((p) => p[0])) - 40, Math.min(...cor.map((p) => p[1])) - 40, Math.max(...cor.map((p) => p[0])) + 40, Math.max(...cor.map((p) => p[1])) + 40], view);
          }
        }
        if (sx < 0.35 && layerOn('l-labels')) {               // názvy zdálky, menší území mají přednost, překryvy se vynechají
          ctx.save();
          ctx.font = 'italic 600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
          for (const u of vis) {
            if (!u.lbl) continue;
            const X = Math.round(ox + u.lbl[0] * sx), Y = Math.round(oy + u.lbl[1] * sx), txt = `${u.kat} ${u.n}`, w = ctx.measureText(txt).width + 6, r = [X - w / 2, Y - 8, X + w / 2, Y + 8];
            if (r[2] < 0 || r[3] < 0 || r[0] > cw || r[1] > ch || drawnL.some(([, q]) => q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1])) continue;
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(244,248,240,0.85)'; ctx.strokeText(txt, X, Y);
            ctx.fillStyle = '#2f6b34'; ctx.fillText(txt, X, Y);
            drawnL.push([u, r]);
          }
          ctx.restore();
        }
        if (sx > 0.5 && layerOn('l-labels')) {                // cedulka památného stromu zblízka, kousek před kmenem (k pozorovateli)
          const k = Math.min(1.6, Math.max(1, sx * 0.8));
          for (const s of S) {
            const x = s.w[0] - 1.5, y = s.w[1] - 1.5, z = api.gz(x, y);
            if (!view.vis(s.xy[0], s.xy[1], 40) || api.occluded(x, y, z + 1.2)) continue;
            const p0 = api.toImg(x, y, z), p1 = api.toImg(x, y, z + 1.4), X = Math.round(ox + p0[0] * sx), Y0 = Math.round(oy + p0[1] * sx), Y1 = Math.round(oy + p1[1] * sx);
            const w = Math.round(12 * k), h = Math.round(9 * k), L = X - Math.round(w / 2), T = Y1 - h;
            ctx.fillStyle = '#4a3b2a'; ctx.fillRect(X, T + h, 1, Math.max(1, Y0 - T - h));                       // sloupek
            ctx.fillStyle = '#f4f2ea'; ctx.fillRect(L - 1, T - 1, w + 2, h + 2);                                    // bílý okraj
            ctx.fillStyle = '#2e7d32'; ctx.fillRect(L, T, w, h);
            const q = Math.max(1, Math.round(k));                                                                    // stromek na cedulce
            ctx.fillStyle = '#f4f2ea';
            ctx.fillRect(X - q, T + Math.round(h * 0.2), 2 * q, q); ctx.fillRect(X - 2 * q, T + Math.round(h * 0.2) + q, 4 * q, 2 * q); ctx.fillRect(X - Math.floor(q / 2), T + Math.round(h * 0.2) + 3 * q, q, Math.max(1, h - Math.round(h * 0.2) - 3 * q - 1));
            drawnT.push([s, [L - 4, T - 4, L + w + 4, Y0 + 2]]);
          }
        }
      }, { layer: 'world' });

      unsubClick = api.onMapClick((e) => {
        clearTimeout(timer);
        const at = (list) => list.find(([, r]) => e.screenX >= r[0] && e.screenX <= r[2] && e.screenY >= r[1] && e.screenY <= r[3])?.[0];
        const s = at(drawnT);
        if (s) {
          karta({ title: s.n, text: s.pocet > 1 ? `Památné stromy (${s.pocet})` : 'Památný strom',
            rows: [['Druh', s.druh], ['Obvod kmene', Number.isFinite(s.obvod) ? `${s.obvod} cm` : null], ['Zdroj dat', zdroj]],
            link: s.url ? [s.url, 'Ústřední seznam ochrany přírody ↗'] : null });
          return true;
        }
        const l = at(drawnL);                                 // název území: to je hlavní, ostatní pod ním
        const v = U.filter((u) => u !== l && e.x >= u.ib[0] && e.x <= u.ib[2] && e.y >= u.ib[1] && e.y <= u.ib[3] && u.q.some((p) => inPoly(e.x, e.y, p)));
        if (l) v.unshift(l);
        // klik do území ani na název nepřebíjí budovu, zastávku, vozidlo ani místo: jádro kartu ukáže samo a doplní se jen holé
        // „Vybrané místo“, které jádro právě vykreslilo (nové odkazy v kartě; stará karta po kliku na vozidlo zůstane, jak je)
        const pred = $('cardLinks')?.firstElementChild;
        if (v.length) timer = setTimeout(() => {
          if (!$('card')?.hidden && $('cardTitle')?.textContent === 'Vybrané místo' && $('cardLinks')?.firstElementChild !== pred) kartaUzemi(v[0], v.slice(1), zdroj, true);
        }, 0);
        return false;
      }, { priority: 4 });
    },
    onDestroy() { if (unsub) unsub(); if (unsubClick) unsubClick(); clearTimeout(timer); },
  });
})();
