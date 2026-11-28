// Doplněk „Vyhlídky a studánky“: body z OpenStreetMap (nastroje/vyhlidky.py -> overlay_hook.py) jako malé pixelové ikonky
// jen zblízka, stejně jako turistické rozcestníky v jádru (89-kresleni.js): vyhlídka = dřevěný sloupek s cedulkou a dalekohledem,
// studánka a studna = dřevěná stříška nad modrou kapkou, pítko = šedý sloupek s kapkou, lavička u vyhlídky = dřevěná lavice.
// Stojí na terénu, za domem nebo korunou stromu se nekreslí; po najetí myší popisek, kliknutím bublina s typem a výškou.
(() => {
  const ID = 'vyhlidky';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsubFrame = null, unsubClick = null, pop = null, onMove = null;
  const TYP = { vyhlidka: 'Vyhlídka', studanka: 'Studánka (pramen)', voda: 'Pitná voda', studna: 'Studna', lavicka: 'Lavička u vyhlídky' };
  const VYSKA = { vyhlidka: 2.4, studanka: 1.6, voda: 1.3, studna: 1.8, lavicka: 0.6 };   // m, výška ikonky nad terénem
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.b || !D.b.length) return;
      const P = D.b.map(([ix, iy, lat, lon, t, n, e, popis, pit]) => {
        const [x, y] = api.latLonToWorld(lat, lon), g = api.gz(x, y);
        return { ix, iy, lat, lon, t, n, e, popis, pit, x, y, g, h: api.toImg(x, y, g)[1] - api.toImg(x, y, g + VYSKA[t])[1] };   // jako u rozcestníků: obě výšky z gz prohlížeče
      });
      let drawn = [], hover = null;                       // drawn: [X, Y středu ikonky, bod] na obrazovce z posledního snímku

      unsubFrame = api.onFrame((ctx, view) => {
        drawn = [];
        const { sx, ox, oy } = view;
        if (sx <= 0.3 || !layerOn('l-traffic')) return;
        const u = Math.max(2, Math.round(sx * 2.4)), R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
        const kapka = (X, Y, s) => {                      // modrá kapka se světlým odleskem, špička nahoře
          ctx.fillStyle = '#3d8fd6'; ctx.beginPath(); ctx.moveTo(X, Y - s * 1.6); ctx.lineTo(X + s, Y - s * 0.2); ctx.arc(X, Y - s * 0.2, s, 0, Math.PI); ctx.closePath(); ctx.fill();
          R('#cfe8ff', X - s * 0.5, Y - s * 0.5, s * 0.35, s * 0.35);
        };
        for (const p of P) {
          if (!view.vis(p.ix, p.iy, 40) || api.occluded(p.x, p.y, p.g + VYSKA[p.t] * 0.6)) continue;
          const X = Math.round(ox + p.ix * sx), Y = Math.round(oy + p.iy * sx), H = Math.max(u, Math.round(p.h * sx));
          if (p.t === 'vyhlidka') {
            R('#6b4a2b', X - u / 3, Y - H, u * 0.6, H);                             // sloupek
            R('#8a6038', X - u * 1.6, Y - H - u * 1.4, u * 3.2, u * 1.4);           // cedulka
            R('#f4f0e4', X - u * 1.2, Y - H - u * 1.1, u * 2.4, u * 0.8);
            R('#2b2d33', X - u * 1.0, Y - H - u * 1.0, u * 0.8, u * 0.6); R('#2b2d33', X + u * 0.2, Y - H - u * 1.0, u * 0.8, u * 0.6);   // dalekohled
            R('#2b2d33', X - u * 0.2, Y - H - u * 0.85, u * 0.4, u * 0.3);
          } else if (p.t === 'lavicka') {
            R('#5a3d22', X - u * 1.5, Y - H * 0.5, u * 0.4, H * 0.5); R('#5a3d22', X + u * 1.1, Y - H * 0.5, u * 0.4, H * 0.5);
            R('#9a6c40', X - u * 1.7, Y - H * 0.6, u * 3.4, Math.max(1, u * 0.4));  // sedák
            R('#9a6c40', X - u * 1.7, Y - H * 1.1, u * 3.4, Math.max(1, u * 0.35)); // opěradlo
          } else if (p.t === 'voda') {
            R('#7a7d82', X - u / 3, Y - H, u * 0.6, H);
            kapka(X, Y - H - u * 0.2, u * 0.8);
          } else {                                                                  // studánka, studna: stříška na dvou sloupcích nad kapkou
            R('#6b4a2b', X - u * 1.3, Y - H, u * 0.4, H); R('#6b4a2b', X + u * 0.9, Y - H, u * 0.4, H);
            ctx.fillStyle = p.t === 'studna' ? '#8c3b2a' : '#7a5230';
            ctx.beginPath(); ctx.moveTo(X - u * 2, Y - H + u * 0.2); ctx.lineTo(X, Y - H - u * 1.4); ctx.lineTo(X + u * 2, Y - H + u * 0.2); ctx.closePath(); ctx.fill();
            if (p.t === 'studna') R('#9a9690', X - u * 1.3, Y - u * 0.8, u * 2.6, u * 0.8);   // kamenná roubení
            kapka(X, Y - u * (p.t === 'studna' ? 1.0 : 0.3), u * 0.7);
          }
          if (p.t !== 'lavicka') drawn.push([X, Y - H * 0.6, p]);
          if (hover === p) {
            ctx.font = `bold ${Math.max(11, Math.round(12 * Math.min(1.4, sx)))}px system-ui, sans-serif`;
            const lab = p.n + (p.e ? ` · ${p.e} m` : ''), tw = ctx.measureText(lab).width, bx = X - tw / 2 - 5, by = Y - H - u * 1.6 - 24;
            ctx.fillStyle = 'rgba(27,35,51,.92)'; ctx.fillRect(bx, by, tw + 10, 18); ctx.fillStyle = p.t === 'vyhlidka' ? '#c8955a' : '#3d8fd6'; ctx.fillRect(bx, by + 17, tw + 10, 2);
            ctx.fillStyle = '#e9e6dc'; ctx.textBaseline = 'middle'; ctx.fillText(lab, bx + 5, by + 9); ctx.textBaseline = 'alphabetic';
          }
        }
      }, { layer: 'world' });

      const at = (mx, my) => { let best = null, bd = 16; for (const [X, Y, p] of drawn) { const d = Math.hypot(X - mx, Y - my); if (d < bd) { bd = d; best = p; } } return best; };
      const osd = document.getElementById('osd');
      onMove = (e) => {                                   // jádro nemá hover pro doplňky: vlastní posluchač, běží po jádru
        if (!layerOn('l-hover') || e.pointerType === 'touch') { hover = null; return; }
        const r = osd.getBoundingClientRect();
        hover = at(e.clientX - r.left, e.clientY - r.top);
        if (hover) osd.style.cursor = 'pointer';
      };
      osd?.addEventListener('pointermove', onMove);

      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick((e) => {
        closePop();
        const r = osd?.getBoundingClientRect(), p = r && at(e.screenX, e.screenY);
        if (!p) return false;                             // jen přesný zásah do nakreslené ikonky, jinak klik dostane jádro (zastávky, budovy)
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) {   // telefon: dole nad lištou jako karta místa (40-mobil.css)
          Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        } else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = p.n; pop.appendChild(b);   // texty z OSM jen jako textContent
        const t = document.createElement('div');
        t.textContent = TYP[p.t] + (p.e ? `, ${p.e} m n. m.` : '') + (p.pit === true ? ', voda označená jako pitná' : p.pit === false ? ', voda není pitná' : '');
        pop.appendChild(t);
        if (p.popis) { const d = document.createElement('div'); d.textContent = p.popis; d.style.opacity = '.85'; pop.appendChild(d); }
        const a = document.createElement('a'); a.target = '_blank'; a.rel = 'noopener'; a.style.color = '#8cc4ff';
        a.href = `https://mapy.cz/zakladni?x=${p.lon.toFixed(6)}&y=${p.lat.toFixed(6)}&z=18&source=coor&id=${p.lon.toFixed(6)}%2C${p.lat.toFixed(6)}`;
        a.textContent = 'Ukázat ve skutečnosti (Mapy.cz)'; pop.appendChild(a);
        const s = document.createElement('div'); s.textContent = 'Zdroj: © přispěvatelé OpenStreetMap'; s.style.cssText = 'opacity:.6;font-size:11px'; pop.appendChild(s);
        document.body.appendChild(pop);
        return true;
      }, { priority: 5 });
    },
    onDestroy() {
      if (unsubFrame) unsubFrame(); if (unsubClick) unsubClick(); if (pop) pop.remove();
      if (onMove) document.getElementById('osd')?.removeEventListener('pointermove', onMove);
    },
  });
})();
