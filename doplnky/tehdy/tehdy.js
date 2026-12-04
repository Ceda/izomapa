// Tehdy a teď: dnešní ortofoto ČÚZK a historická ortofotomapa CENIA z 50. let pro střed pohledu, přes sebe s posuvníkem.
// Okno je přes celou obrazovku; snímky jdou posouvat tažením a přibližovat kolečkem, dvěma prsty nebo tlačítky (nový výřez se doptá WMS).
// Obrázky jsou obyčejné <img> z WMS GetMap (CORS není potřeba), roky snímků se doptá metadat (obě služby CORS mají).
(() => {
  const ID = 'tehdy', START = 600, MPP = [0.2, 6], MAXPX = 2000;   // na začátku měřítko mapy (záloha 600 m na kratší stranu); m na bod obrazovky od–do (historické snímky mají ~0,5 m)
  const WMS_DNES = 'https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=0&STYLES=&CRS=EPSG:5514&FORMAT=image/jpeg';
  const WMS_TEHDY = 'https://gis.cenia.cz/mapcache/ortofotomapa_historicka/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=orto&STYLES=&SRS=EPSG:5514&FORMAT=image/jpeg';
  const META_DNES = (lat, lon) => `https://ags.cuzk.gov.cz/arcgis/rest/services/Metadata/MapServer/12/query?geometryType=esriGeometryPoint&geometry=${lon},${lat}&inSR=4326&outFields=ROK_AKTUALIZACE,DATUM_AKTUALIZACE&returnGeometry=false&f=json`;
  const META_TEHDY = (lat, lon) => `https://gis.cenia.cz/geoserver/ortofotomapa_historicka_roky/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=ortofotomapa_historicka_roky&QUERY_LAYERS=ortofotomapa_historicka_roky&STYLES=&SRS=EPSG:4326&BBOX=${lon - 0.001},${lat - 0.001},${lon + 0.001},${lat + 0.001}&WIDTH=3&HEIGHT=3&X=1&Y=1&INFO_FORMAT=application/json`;

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const data = api.getPluginData(ID);
      if (!data?.sjtsk) return;
      const [cx, cy] = data.sjtsk;
      const sjtsk = (x, y) => {                 // svět mapy (m) -> EPSG:5514, náhrada Křováka z overlay_hook.py
        const k = x / 1000, l = y / 1000, v = [1, k, l, k * k, k * l, l * l];
        return [v.reduce((s, a, i) => s + a * cx[i], 0), v.reduce((s, a, i) => s + a * cy[i], 0)];
      };

      const btn = el('button', 'px-btn tehdy-fold', '🕰');
      btn.type = 'button'; btn.title = 'Tehdy a teď: letecký snímek z 50. let a dnes'; btn.setAttribute('aria-label', 'Tehdy a teď');
      btn.dataset.poradi = 50; api.getUiSlot('sidebar-tabs')?.appendChild(btn);

      const dlg = el('dialog', 'tehdy-dlg', `
        <div class="tehdy-hlava"><h2>Tehdy a teď</h2>
          <button class="px-btn tehdy-zoom" type="button" data-z="0.5" aria-label="Přiblížit">+</button>
          <button class="px-btn tehdy-zoom" type="button" data-z="2" aria-label="Oddálit">−</button>
          <button class="px-btn tehdy-zavri" type="button" aria-label="Zavřít">×</button></div>
        <div class="tehdy-cmp">
          <div class="tehdy-v tehdy-dnes"><img alt="Dnešní letecký snímek" draggable="false"></div>
          <div class="tehdy-v tehdy-tehdy"><img alt="Letecký snímek z 50. let" draggable="false"></div>
          <div class="tehdy-cara"><span class="tehdy-uchop" aria-hidden="true">◀ ▶</span></div>
          <span class="tehdy-rok l"></span><span class="tehdy-rok r"></span>
          <span class="tehdy-meritko"></span>
          <p class="tehdy-chyba" hidden></p>
          <input type="range" min="0" max="100" value="50" aria-label="Posuvník tehdy a teď">
        </div>
        <p class="tehdy-zdroj">Tažením posouvej, kolečkem, dvěma prsty nebo tlačítky + − přibližuj, žlutým úchytem porovnávej. Sever nahoře (podle souřadnic S-JTSK, o pár stupňů pootočený).
          Tehdy: <a href="https://micka.cenia.cz/record/basic/62208754-7a50-452b-8f4b-729ac0a80164" target="_blank" rel="noopener">Historická ortofotomapa</a> © CENIA 2010 a © GEODIS BRNO 2010, snímky VGHMÚř Dobruška © MO ČR 2009,
          <a href="https://creativecommons.org/licenses/by/4.0/deed.cs" target="_blank" rel="noopener">CC BY 4.0</a>.
          Dnes: Ortofoto ČR, <a href="https://www.cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-sitovych-sluzeb-CUZK.aspx" target="_blank" rel="noopener">ČÚZK – on-line</a>.</p>`);
      document.body.appendChild(dlg);
      const $q = (s) => dlg.querySelector(s);
      const cmp = $q('.tehdy-cmp'), range = $q('input'), chyba = $q('.tehdy-chyba'), rokL = $q('.tehdy-rok.l'), rokR = $q('.tehdy-rok.r'), meritko = $q('.tehdy-meritko');
      const imgD = $q('.tehdy-dnes img'), imgT = $q('.tehdy-tehdy img');
      const posun = () => cmp.style.setProperty('--p', `${range.value}%`);
      range.addEventListener('input', posun); posun();
      $q('.tehdy-zavri').addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   // klik na pozadí zavře

      // pohled: střed v S-JTSK a metry na bod obrazovky; nacteno = výřez, který je právě v obrázcích. Mezi tím se obrázky jen posunou a zvětší (CSS).
      const P = { X: 0, Y: 0, mpp: 1 }; let nacteno = null, beh = 0, casovac = 0;
      const kresli = () => {
        if (nacteno) { const s = nacteno.mpp / P.mpp; cmp.style.setProperty('--t', `translate(${(nacteno.X - P.X) / P.mpp}px, ${(P.Y - nacteno.Y) / P.mpp}px) scale(${s})`); }
        const m = [5, 10, 20, 50, 100, 200, 500, 1000].find((q) => q / P.mpp >= 60) || 2000;
        meritko.textContent = m >= 1000 ? `${m / 1000} km` : `${m} m`; meritko.style.width = `${m / P.mpp}px`;
      };
      const nacti = () => {
        const w = cmp.clientWidth, h = cmp.clientHeight; if (!w || !h || !dlg.open) return;
        const k = Math.min(window.devicePixelRatio || 1, 2, MAXPX / Math.max(w, h)), cil = { ...P }, id = ++beh;
        const bbox = [cil.X - w * cil.mpp / 2, cil.Y - h * cil.mpp / 2, cil.X + w * cil.mpp / 2, cil.Y + h * cil.mpp / 2].map((c) => c.toFixed(1)).join(',');
        const q = `&BBOX=${bbox}&WIDTH=${Math.round(w * k)}&HEIGHT=${Math.round(h * k)}`;
        const stahni = (url) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(url); i.onerror = () => ok(null); i.src = url; });
        Promise.all([stahni(WMS_DNES + q), stahni(WMS_TEHDY + q)]).then(([d, t]) => {
          if (id !== beh) return;                // mezitím se pohled posunul dál
          chyba.hidden = !!(d && t); if (!d || !t) chyba.textContent = 'Snímek se nepodařilo načíst, služba možná neodpovídá.';
          if (d) imgD.src = d; if (t) imgT.src = t;
          if (d || t) { nacteno = cil; kresli(); }
        });
      };
      const zmena = () => { kresli(); clearTimeout(casovac); casovac = setTimeout(nacti, 250); };
      const zoom = (f, px, py) => {              // f < 1 přiblíží; bod obrazovky (px, py od středu) zůstane na místě
        const m = Math.max(MPP[0], Math.min(MPP[1], P.mpp * f));
        P.X += px * (P.mpp - m); P.Y -= py * (P.mpp - m); P.mpp = m; zmena();
      };
      for (const b of dlg.querySelectorAll('.tehdy-zoom')) b.addEventListener('click', () => zoom(+b.dataset.z, 0, 0));
      cmp.addEventListener('wheel', (e) => { e.preventDefault(); const r = cmp.getBoundingClientRect(); zoom(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); }, { passive: false });
      // tah: úchyt posuvníku mění porovnání, jinde posouvá snímky; dva prsty přibližují
      const prsty = new Map(); let uchop = false, roztec = 0;
      cmp.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.tehdy-rok, a')) return;
        cmp.setPointerCapture(e.pointerId); prsty.set(e.pointerId, [e.clientX, e.clientY]);
        uchop = prsty.size === 1 && !!e.target.closest('.tehdy-cara'); if (uchop) range.focus({ preventScroll: true });
        roztec = 0;
      });
      cmp.addEventListener('pointermove', (e) => {
        const p = prsty.get(e.pointerId); if (!p) return;
        const r = cmp.getBoundingClientRect(), dx = e.clientX - p[0], dy = e.clientY - p[1]; prsty.set(e.pointerId, [e.clientX, e.clientY]);
        if (uchop) { range.value = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)); posun(); return; }
        if (prsty.size === 2) {
          const [a, b] = [...prsty.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (roztec && d) zoom(roztec / d, (a[0] + b[0]) / 2 - r.left - r.width / 2, (a[1] + b[1]) / 2 - r.top - r.height / 2);
          roztec = d; return;
        }
        P.X -= dx * P.mpp; P.Y += dy * P.mpp; zmena();
      });
      const pust = (e) => { prsty.delete(e.pointerId); roztec = 0; uchop = false; };
      cmp.addEventListener('pointerup', pust); cmp.addEventListener('pointercancel', pust);
      window.addEventListener('resize', () => { if (dlg.open) zmena(); });

      let otevreno = 0;
      btn.addEventListener('click', async () => {
        const v = api.getView(), [x, y] = api.imgToWorld(v.x, v.y), [lat, lon] = api.worldToLatLon(x, y);
        chyba.hidden = true; imgD.removeAttribute('src'); imgT.removeAttribute('src'); nacteno = null; cmp.style.removeProperty('--t');
        rokL.textContent = data.rok ? String(data.rok) : '50. léta'; rokR.textContent = data.rok_dnes ? String(data.rok_dnes) : 'dnes';
        if (!dlg.open) dlg.showModal();
        // stejné měřítko jako mapa pod oknem: metry na bod obrazovky z přiblížení mapy (vodorovně), bez něj 600 m na kratší stranu
        const [x2, y2] = api.imgToWorld(v.x + 100, v.y), mapa = Math.hypot(x2 - x, y2 - y) / 100 * api.getCam().w / (v.zoom * (document.querySelector('.openseadragon-container')?.clientWidth || innerWidth));
        [P.X, P.Y] = sjtsk(x, y); P.mpp = Math.max(MPP[0], Math.min(MPP[1], mapa > 0 ? mapa : START / Math.min(cmp.clientWidth, cmp.clientHeight))); kresli(); nacti();
        const id = ++otevreno;
        const [m, h] = await Promise.all([getJson(META_DNES(lat, lon)), getJson(META_TEHDY(lat, lon))]);
        if (id !== otevreno) return;              // mezitím otevřeno jinde
        const rokH = h?.features?.[0]?.properties?.rok, a = m?.features?.[0]?.attributes;
        if (rokH) rokL.textContent = String(rokH);
        if (a?.ROK_AKTUALIZACE) rokR.textContent = String(a.ROK_AKTUALIZACE).trim();
        if (a?.DATUM_AKTUALIZACE) rokR.title = `snímkováno ${new Date(a.DATUM_AKTUALIZACE).toLocaleDateString('cs-CZ')}`;
      });
    },
  });
})();
