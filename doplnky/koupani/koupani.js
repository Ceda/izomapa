// Doplněk „Kvalita koupací vody“: u pláží cedulka s kapkou v barvě posledního hodnocení hygieniků, jen zblízka. Data živě
// z api/koupani (functions/api/koupani.js, jen na Cloudflare), jinak (404, chyba) zapečená při buildu (nastroje/koupani_stahni.mjs). Jsou to periodické odběry, ne živé měření: starší výsledek (mimo sezónu nebo neobnovená data) má kapku
// šedou, aby nevypadal jako dnešní stav, a bublina vždy ukáže datum odběru a odkaz na oficiální zdroj.
(() => {
  const ID = 'koupani';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsubFrame = null, unsubClick = null, pop = null, onMove = null;
  const STUPEN = { 1: 'voda vhodná ke koupání', 2: 'voda vhodná ke koupání se zhoršenými smyslově postižitelnými vlastnostmi',
    3: 'zhoršená jakost vody; nevhodná ke koupání pro vnímavé jedince', 4: 'voda nevhodná ke koupání', 5: 'voda nebezpečná ke koupání' };
  const BARVA = { 1: '#3d8fd6', 2: '#7fb84a', 3: '#e3a23a', 4: '#d9483b', 5: '#7a1f1f' };
  const STARY = '#9a9a9a', CERSTVE_DNU = 14, VYSKA = 2.2;   // m, výška cedulky nad terénem
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  const cz = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d}. ${m}. ${y}`; };
  const dnes = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });   // YYYY-MM-DD, pražské datum
  const stariDni = (iso) => Math.round((Date.parse(dnes()) - Date.parse(iso)) / 864e5);
  const kdy = (iso) => { const t = new Date(iso); return Number.isNaN(+t) ? null : iso.length > 10   // čas stažení, u starých dat jen den
    ? t.toLocaleString('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : cz(iso); };
  const URL_OK = /^https:\/\/www\.khslbc\.cz\/koupaci-sezona\/[a-z0-9-]+$|^https:\/\/www\.koupaci-vody\.cz\/$/, DATUM = /^\d{4}-\d{2}-\d{2}$/;
  // živá odpověď ve tvaru koupani.json -> tvar z overlay_hook.py (stejné kontroly jako misto() tam: cizí data)
  const zive = (r, [la0, la1, lo0, lo1]) => {
    const lat = Number(r?.lat), lon = Number(r?.lon);
    if (!r?.nazev || !(lat >= la0 && lat <= la1 && lon >= lo0 && lon <= lo1)) return null;
    return { lat, lon, n: String(r.nazev).slice(0, 80), d: DATUM.test(r.datum) ? r.datum : null, s: [1, 2, 3, 4, 5].includes(r.stupen) ? r.stupen : null,
      t: Number.isFinite(r.teplota) ? r.teplota : null, p: r.pozn ? String(r.pozn).slice(0, 120) : null, url: URL_OK.test(r.url) ? r.url : 'https://www.koupaci-vody.cz/' };
  };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const B = api.getPluginData(ID);
      if (!B || !B.bbox) return;
      let D = B, P = [];
      const nastav = (d) => {
        D = d; dalsi = 0;
        P = d.m.map((m) => {
          const [x, y] = api.latLonToWorld(m.lat, m.lon), g = api.gz(x, y), [ix, iy] = api.toImg(x, y, g);
          return { ...m, x, y, g, ix, iy, h: iy - api.toImg(x, y, g + VYSKA)[1] };
        });
      };
      // živě; 404 = hosting bez prostředníka, chyba nebo výpadek MZd = zůstanou data z buildu
      fetch(`api/koupani?lamin=${B.bbox[0]}&lamax=${B.bbox[1]}&lomin=${B.bbox[2]}&lomax=${B.bbox[3]}`, { signal: AbortSignal.timeout(12000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d || d.chyba || !Array.isArray(d.mista) || typeof d.stazeno !== 'string') return;
          let m = d.mista.map((r) => zive(r, B.bbox)).filter(Boolean);
          if (!m.length) return;                                   // prázdná živá odpověď build nepřepíše
          // bez KHS chybí teplota a poznámka (i „zákaz koupání“): místo z buildu (stejný bod MZd) se stejným nebo novějším odběrem vyhraje
          if (d.chyba_khs) m = m.map((z) => B.m.find((b) => Math.abs(b.lat - z.lat) < 1e-5 && Math.abs(b.lon - z.lon) < 1e-5 && b.d && (!z.d || b.d >= z.d)) || z);
          nastav({ stazeno: d.stazeno, m });
        })
        .catch(() => {});
      const cerstve = (p) => p.d && p.s && stariDni(p.d) <= CERSTVE_DNU;
      let drawn = [], hover = null, dalsi = 0, barvy = new Map();
      nastav(B);

      unsubFrame = api.onFrame((ctx, view) => {
        drawn = [];
        const { sx, ox, oy } = view;
        if (sx <= 0.2 || !layerOn('l-traffic')) return;
        if (view.now > dalsi) { dalsi = view.now + 60000; barvy = new Map(P.map((p) => [p, cerstve(p) ? BARVA[p.s] : STARY])); }   // stáří odběru jednou za minutu, ne každý snímek
        const u = Math.max(3, Math.round(sx * 3)), R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
        for (const p of P) {
          if (!view.vis(p.ix, p.iy, 40) || api.occluded(p.x, p.y, p.g + VYSKA * 0.6)) continue;
          const X = Math.round(ox + p.ix * sx), Y = Math.round(oy + p.iy * sx), H = Math.max(u, Math.round(p.h * sx));
          R('#7a7d82', X - u / 3, Y - H, u * 0.6, H);                               // sloupek
          R('#f4f0e4', X - u * 1.5, Y - H - u * 2.6, u * 3, u * 2.6);               // bílá cedulka
          R('#2b2d33', X - u * 1.5, Y - H - u * 0.2, u * 3, Math.max(1, u * 0.2));
          const s = u * 0.8, cx = X, cy = Y - H - u * 1.0;                          // kapka v barvě hodnocení, špička nahoře
          ctx.fillStyle = barvy.get(p); ctx.beginPath(); ctx.moveTo(cx, cy - s * 1.6); ctx.lineTo(cx + s, cy - s * 0.2); ctx.arc(cx, cy - s * 0.2, s, 0, Math.PI); ctx.closePath(); ctx.fill();
          drawn.push([X, Y - H - u, p]);
          if (hover === p) {
            ctx.font = `bold ${Math.max(11, Math.round(12 * Math.min(1.4, sx)))}px system-ui, sans-serif`;
            const lab = p.n + (p.d ? ` · odběr ${cz(p.d)}` : ''), tw = ctx.measureText(lab).width, bx = X - tw / 2 - 5, by = Y - H - u * 2.6 - 24;
            ctx.fillStyle = 'rgba(27,35,51,.92)'; ctx.fillRect(bx, by, tw + 10, 18); ctx.fillStyle = barvy.get(p); ctx.fillRect(bx, by + 17, tw + 10, 2);
            ctx.fillStyle = '#e9e6dc'; ctx.textBaseline = 'middle'; ctx.fillText(lab, bx + 5, by + 9); ctx.textBaseline = 'alphabetic';
          }
        }
      }, { layer: 'world' });

      const at = (mx, my) => { let best = null, bd = 24; for (const [X, Y, p] of drawn) { const d = Math.hypot(X - mx, Y - my); if (d < bd) { bd = d; best = p; } } return best; };
      const osd = document.getElementById('osd');
      onMove = (e) => {
        if (!layerOn('l-hover') || e.pointerType === 'touch') { hover = null; return; }
        const r = osd.getBoundingClientRect();
        hover = at(e.clientX - r.left, e.clientY - r.top);
        if (hover) osd.style.cursor = 'pointer';
      };
      osd?.addEventListener('pointermove', onMove);

      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      const radek = (txt, css) => { const d = document.createElement('div'); d.textContent = txt; if (css) d.style.cssText = css; pop.appendChild(d); };
      unsubClick = api.onMapClick((e) => {
        closePop();
        const r = osd?.getBoundingClientRect(), p = r && at(e.screenX, e.screenY);
        if (!p) return false;
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:280px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) {
          Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        } else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 292)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 90)}px`; }
        const b = document.createElement('b'); b.textContent = p.n; pop.appendChild(b);   // texty ze zdroje jen jako textContent
        if (!p.d) radek('Výsledek odběru zatím není k dispozici.');
        else {
          const dnesM = Number(dnes().slice(5, 7));
          if (!cerstve(p)) radek(dnesM < 5 || dnesM > 9 || p.d.slice(0, 4) !== dnes().slice(0, 4)
            ? `Mimo koupací sezónu – poslední výsledek z ${cz(p.d)}` : `Poslední známý výsledek je z ${cz(p.d)} (starší než ${CERSTVE_DNU} dní)`, 'color:#f0c674');
          radek(`Odběr ${cz(p.d)}: ${STUPEN[p.s] || 'hodnocení neuvedeno'}`);
          if (p.t != null) radek(`Teplota vody: ${String(p.t).replace('.', ',')} °C`);
          if (p.p) radek(`Poznámka: ${p.p}`);
        }
        radek(`Periodický odběr hygieniků, ne živé měření.${D.stazeno && kdy(D.stazeno) ? ` Údaje stažené ${kdy(D.stazeno)}.` : ''}`, 'opacity:.75;font-size:12px');
        const a = document.createElement('a'); a.target = '_blank'; a.rel = 'noopener'; a.style.color = '#8cc4ff'; a.href = p.url;
        a.textContent = p.url.includes('khslbc.cz') ? 'Výsledky odběrů – KHS Libereckého kraje' : 'Koupací vody – Ministerstvo zdravotnictví';
        pop.appendChild(a);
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
