(() => {
  // „Najdi postavu“: jedna pixelová postava se každý týden schová na jiném místě (podle pražského data, všichni vidí totéž).
  // Kreslí se jen zblízka jako chodci (bod 10 cm), se zapnutým hledáním (tlačítko v liště) se zelená lišta s nápovědou ukáže, až je přiblížený pohled u ní; klik na ni = nález.
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  const MIN_U = 0.3;                                         // nejmenší velikost bodu postavy na obrazovce (jako chodci)

  const prahaDatum = (d) => {                                // [rok, měsíc, den] v Praze
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(d).map((x) => [x.type, x.value]));
    return [+p.year, +p.month, +p.day];
  };
  // pořadové číslo týdne od pondělí 5. 1. 1970; mění se v pondělí jako ISO týden, ale bez skoku na přelomu roku
  const tyden = (d) => { const [y, m, dd] = prahaDatum(d); return Math.floor((Date.UTC(y, m - 1, dd) / 864e5 + 3) / 7); };
  const vyberMisto = (mista, w) => (mista?.length ? mista[w % mista.length] : null);   // w = tyden(datum)
  // klik [x, y] v pixelech mapy; xy = nohy postavy, hpx = pixely mapy na 1 m výšky, sx = měřítko obrazovky
  const zasah = (x, y, xy, hpx, sx) => hpx * 0.1 * sx >= MIN_U && Math.hypot(x - xy[0], y - (xy[1] - hpx * 0.8)) <= Math.max(hpx * 1.2, 14 / sx);

  Izomapa.registerLib('najdi_to_postava', { tyden, vyberMisto, zasah });   // kvůli testům

  let cleanupFn = null;
  Izomapa.registerPlugin('najdi_to_postava', {
    onInit(api) {
      const P = api.getPluginData('najdi_to')?.postava;
      if (!P?.mista?.length || !Array.isArray(P.sprite) || !P.sprite.length) return;
      const nazev = P.nazev || 'postavu', KEY = 'izo-najdito-postava';
      let found = {};
      try { found = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}

      // obrázek postavy jednou do plátna, s tmavým obrysem jako chodci
      const GH = P.sprite.length, GW = Math.max(...P.sprite.map((r) => r.length));
      const at = (x, y) => (y >= 0 && y < GH && x >= 0 && x < GW ? P.barvy?.[P.sprite[y][x]] || null : null);
      const spr = document.createElement('canvas'); spr.width = GW + 2; spr.height = GH + 2;
      const q = spr.getContext('2d');
      q.fillStyle = 'rgba(24,26,32,0.85)';
      for (let y = -1; y <= GH; y++) for (let x = -1; x <= GW; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) q.fillRect(x + 1, y + 1, 1, 1);
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const c = at(x, y); if (c) { q.fillStyle = c; q.fillRect(x + 1, y + 1, 1, 1); } }

      const bar = document.createElement('div');
      bar.className = 'najdi-postava-bar'; bar.hidden = true; bar.setAttribute('role', 'status');
      document.body.appendChild(bar);
      let barText = '', barUntil = 0;
      const showBar = (txt, ms = 0) => {
        if (ms) barUntil = Date.now() + ms;
        if (txt === barText) return;
        barText = txt; bar.textContent = txt; bar.hidden = !txt;
      };

      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'game-fold'; btn.textContent = P.ikona || '🎩';
      btn.title = `Najdi ${nazev}: zapne hledání s nápovědou, kde se tento týden schoval(a)`; btn.setAttribute('aria-label', `Najdi ${nazev}`);
      btn.dataset.poradi = 71; api.getUiSlot('sidebar-tabs')?.appendChild(btn);
      const hpx = Math.abs(api.toImg(0, 0, 1)[1] - api.toImg(0, 0, 0)[1]);
      let lastSx = 0, wk = 0, wkT = -1e9;
      const week = () => { const n = Date.now(); if (n - wkT > 60000) { wkT = n; wk = tyden(new Date()); } return wk; };   // Intl jen jednou za minutu, ne každý snímek
      const misto = () => vyberMisto(P.mista, week());
      // lišta „je blízko“ jen při zapnutém hledání (tlačítko přepíná, pamatuje si prohlížeč); postava se kreslí vždy
      let hledam = false;
      try { hledam = localStorage.getItem(KEY + '-hledam') === '1'; } catch {}
      const nastav = (v) => { hledam = v; btn.setAttribute('aria-pressed', String(v)); try { localStorage.setItem(KEY + '-hledam', v ? '1' : '0'); } catch {} };
      nastav(hledam);
      btn.addEventListener('click', () => {
        const m = misto(), t = week();
        nastav(!hledam);
        if (!hledam) { barUntil = 0; showBar(''); return; }
        showBar(found[t] ? `✓ ${nazev} jsi tento týden už našel(a). Další kolo od pondělí.`
          : `${P.uvod || `Najdi ${nazev}! Každý týden se schová jinde.`} Nápověda: ${m.napoveda || '…'}`, 9000);
      });

      const unsubFrame = api.onFrame((ctx, view) => {
        lastSx = view.sx;
        const m = misto(), u = hpx * 0.1 * view.sx, near = m && u >= MIN_U && view.vis(m.xy[0], m.xy[1], Math.max(view.cw, view.ch) / 2);
        if (Date.now() > barUntil) showBar(near && hledam ? (found[week()] ? `✓ ${nazev} už máš, další kolo od pondělí.` : `Hledáš ${nazev}? Je někde blízko! ${m.napoveda || ''}`.trim()) : '');
        if (!near || !view.vis(m.xy[0], m.xy[1], 30)) return;
        const [X, Y] = view.toScreen(m.xy[0], m.xy[1]);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(X - 2.5 * u, Y - 0.6 * u, 5 * u, Math.max(1, u));
        ctx.drawImage(spr, X - (GW / 2 + 1) * u, Y - (GH + 1) * u, (GW + 2) * u, (GH + 2) * u);
      }, { layer: 'world' });

      const unsubClick = api.onMapClick((e) => {
        const m = misto(), t = week();
        if (!m || !zasah(e.x, e.y, m.xy, hpx, lastSx)) return false;
        if (!found[t]) { found[t] = 1; try { localStorage.setItem(KEY, JSON.stringify(found)); } catch {} }
        showBar(`🎉 Našel(a) jsi ${nazev}! ${m.text || ''} Nalezeno už ${Object.keys(found).length}×, další kolo od pondělí.`.replace(/\s+/g, ' '), 8000);
        return true;
      }, { priority: 50 });

      cleanupFn = () => { unsubFrame(); unsubClick(); bar.remove(); btn.remove(); };
    },
    onDestroy() { if (cleanupFn) { cleanupFn(); cleanupFn = null; } },
  });
})();
