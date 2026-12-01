// Doplněk „Názvy kopců“: pojmenované vrcholy (assets/doplnky/kopce.json z nastroje/kopce.py -> overlay_hook.py).
// Při oddálení u vrcholu malý trojúhelník, název a výška (přepínač Popisky, vyšší kopce mají přednost, překryvy se vynechají).
// Klik na název, nebo na holé místo na svahu kopce (jádro ukáže „Vybrané místo“) ukáže kartu s názvem, výškou a popisem.
(() => {
  const ID = 'kopce';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsub = null, unsubClick = null, timer = 0;
  const $ = (id) => document.getElementById(id);
  const layerOn = (id) => { const e = $(id); return !e || e.checked; };
  const ZDALKY = 0.45;                                   // názvy jen pod tímhle přiblížením, zblízka je kopec vidět sám
  const DOSAH = 250;                                     // m: klik na svah do této vzdálenosti od vrcholu (pískovcové kopce jsou strmé, výšku nehlídá)

  // shortcut: API doplňků nemá showCard, karta jádra (40-karta.js) se plní přes její prvky jako v doplňku priroda; až jádro dostane api.showCard, přejít na něj
  function karta(k, keep) {
    const card = $('card'), t = $('cardTitle'), dl = $('cardDl'), ln = $('cardLinks');
    if (!card || !t || !dl || !ln) return;
    if (!keep) { $('cardClose')?.click(); ln.replaceChildren(); if ($('report')) $('report').hidden = true; }
    t.textContent = k.n;                                 // texty z OSM jen jako textContent
    const text = k.text || (k.v ? `Vrchol, ${k.v} m n. m.` : 'Vrchol');
    if ($('cardText')) { $('cardText').hidden = false; $('cardText').textContent = text; }
    dl.replaceChildren();
    for (const [a, b] of [['Nadmořská výška', k.text && k.v ? `${k.v} m` : null], ['Zdroj dat', '© přispěvatelé OpenStreetMap']]) {
      if (!b) continue;
      const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; dl.append(dt, dd);
    }
    if (k.w) { const a = document.createElement('a'); a.href = `https://www.wikidata.org/wiki/${k.w}`; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Wikidata ↗'; ln.prepend(a); }
    card.style.transform = ''; card.hidden = false;
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.k?.length) return;
      const K = D.k.map(([ix, iy, lat, lon, n, v, w, text]) => {
        const [x, y] = api.latLonToWorld(lat, lon);
        return { ix, iy, n, v, w, text, x, y, g: api.gz(x, y) };
      });
      let drawn = [];                                    // [kopec, obdélník popisku na obrazovce] z posledního snímku
      // bod terénu pod pixelem mapy: api.imgToWorld začíná ve 60 m a na vysokém kopci se nedopočítá (klik na vrchol skončí u paty),
      // proto paprsek od nejvyššího vrcholu dolů po 2 m, první výška, kde je terén nad paprskem; toImg je lineární v x, y, h
      const p0 = api.toImg(0, 0, 0), ax = api.toImg(1, 0, 0), ay = api.toImg(0, 1, 0), ah = api.toImg(0, 0, 1);
      const a = ax[0] - p0[0], b = ay[0] - p0[0], c = ax[1] - p0[1], d = ay[1] - p0[1], det = a * d - b * c;
      const hTop = Math.max(...K.map((k) => k.g)) + 20;
      const povrch = (ix, iy) => {
        for (let h = hTop; h > -50; h -= 2) {
          const u = ix - p0[0] - h * (ah[0] - p0[0]), v = iy - p0[1] - h * (ah[1] - p0[1]);
          const x = (u * d - b * v) / det, y = (a * v - c * u) / det, z = api.gz(x, y);
          if (z >= h) return [x, y, z];
        }
        return null;
      };

      unsub = api.onFrame((ctx, view) => {
        drawn = [];
        const { sx, ox, oy, cw, ch } = view;
        if (sx >= ZDALKY || !layerOn('l-labels')) return;
        ctx.save();
        ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        for (const k of K) {                             // vyšší dřív (seřazené v hooku): při překryvu vyhraje vyšší kopec
          const X = Math.round(ox + k.ix * sx), Y = Math.round(oy + k.iy * sx);
          const txt = k.v ? `${k.n} ${k.v}` : k.n, w = ctx.measureText(txt).width, r = [X - 5, Y - 9, X + 8 + w, Y + 7];
          if (r[2] < 0 || r[3] < 0 || r[0] > cw || r[1] > ch || drawn.some(([, q]) => q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1])) continue;
          ctx.fillStyle = 'rgba(244,240,230,0.9)';       // trojúhelník vrcholu se světlým lemem
          ctx.beginPath(); ctx.moveTo(X, Y - 6); ctx.lineTo(X + 5, Y + 3); ctx.lineTo(X - 5, Y + 3); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#6b4a2b';
          ctx.beginPath(); ctx.moveTo(X, Y - 4); ctx.lineTo(X + 3.5, Y + 2); ctx.lineTo(X - 3.5, Y + 2); ctx.closePath(); ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(244,240,230,0.85)'; ctx.strokeText(txt, X + 7, Y - 1);
          ctx.fillStyle = '#5a3d22'; ctx.fillText(txt, X + 7, Y - 1);
          drawn.push([k, r]);
        }
        ctx.restore();
      }, { layer: 'world' });

      unsubClick = api.onMapClick((e) => {
        clearTimeout(timer);
        const hit = drawn.find(([, r]) => e.screenX >= r[0] && e.screenX <= r[2] && e.screenY >= r[1] && e.screenY <= r[3])?.[0];
        if (hit) { karta(hit, false); return true; }
        // svah: nejbližší vrchol do DOSAH od bodu terénu pod kurzorem
        const P = povrch(e.x, e.y);
        if (!P) return false;
        const [x, y] = P;
        let k = null, kd = DOSAH;
        for (const q of K) { const m = Math.hypot(q.x - x, q.y - y); if (m < kd) { k = q; kd = m; } }
        if (!k) return false;
        // budovu, zastávku, vozidlo ani místo z mista.json nepřebije: doplní jen holé „Vybrané místo“, které jádro právě ukázalo
        const pred = $('cardLinks')?.firstElementChild;
        timer = setTimeout(() => {
          if (!$('card')?.hidden && $('cardTitle')?.textContent === 'Vybrané místo' && $('cardLinks')?.firstElementChild !== pred) karta(k, true);
        }, 0);
        return false;
      }, { priority: 5 });                               // před doplňkem priroda (4): jeho území pak „Vybrané místo“ už nepřepíše
    },
    onDestroy() { if (unsub) unsub(); if (unsubClick) unsubClick(); clearTimeout(timer); },
  });
})();
