// Průvodce mapou: prohlídka po zastávkách (kamera přeletí, panel s textem a tlačítky Zpět/Dál/Konec). Zastávka může přepnout
// roční období a denní dobu, po skončení se vrátí vzhled, jaký měl návštěvník předtím. Novým návštěvníkům ji jednou nabídne.
(() => {
  const ID = 'pruvodce', KLIC = 'izo-pruvodce';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const btn = (text, cls = '') => { const b = el('button', `px-btn ${cls}`.trim(), text); b.type = 'button'; return b; };
  const stat = (k) => dispatchEvent(new CustomEvent('izo-stat', { detail: ['g', k] }));
  const pamet = { get: () => { try { return localStorage.getItem(KLIC); } catch { return '1'; } }, set: () => { try { localStorage.setItem(KLIC, '1'); } catch {} } };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const data = api.getPluginData(ID), Z = data?.zastavky;
      if (!Z?.length) return;

      const spust = btn('🧭', 'pruvodce-btn');
      spust.title = data.nazev; spust.setAttribute('aria-label', data.nazev);
      spust.dataset.poradi = 30; api.getUiSlot('sidebar-tabs')?.appendChild(spust);

      const panel = el('section', 'pruvodce-panel'); panel.hidden = true; panel.setAttribute('aria-live', 'polite');
      const hlava = el('div', 'pruvodce-hlava'), krok = el('span', 'pruvodce-krok'), nadpis = el('h2'), text = el('p');
      const konec = btn('×', 'pruvodce-x'); konec.setAttribute('aria-label', 'Ukončit prohlídku');
      const zpet = btn('← Zpět'), dal = btn('Dál →', 'pruvodce-dal'), tlac = el('div', 'pruvodce-tlac');
      hlava.append(krok, konec); tlac.append(zpet, dal); panel.append(hlava, nadpis, text, tlac);
      document.body.appendChild(panel);

      let i = -1, puvodni = null;
      const jdi = (n) => {
        i = Math.max(0, Math.min(Z.length - 1, n));
        const z = Z[i], cam = api.getCam(), [ix, iy] = api.latLonToImg(z.lat, z.lon);
        api.setEnvironment({ season: z.obdobi || puvodni.season, night: z.noc ?? 0, weather: 'clear' });
        const vyska = z.km * 1000 / cam.mpp * innerHeight / innerWidth;          // výška výřezu v pixelech mapy
        api.panTo(ix, iy + 0.12 * vyska, cam.w * cam.mpp / (z.km * 1000));         // cíl nad střed, ať ho nezakryje panel
        krok.textContent = `${i + 1} / ${Z.length}`; nadpis.textContent = z.nazev; text.textContent = z.text;
        zpet.disabled = i === 0; dal.textContent = i === Z.length - 1 ? 'Hotovo ✓' : 'Dál →';
      };
      const zacni = () => {
        nabidka.remove(); pamet.set();
        if (!panel.hidden) return;
        puvodni = api.getEnvironment(); panel.hidden = false; stat(`${data.nazev}: start`); jdi(0); dal.focus();
      };
      const skonci = () => {
        if (panel.hidden) return;
        if (i === Z.length - 1) stat(`${data.nazev}: dokončeno`);
        panel.hidden = true; i = -1;
        const p = puvodni;           // vzhled jako před prohlídkou (skutečný čas a počasí se zase zapnou, když byly zapnuté)
        api.setEnvironment({ season: p.season, weather: p.weather, realWeather: p.realWeather, realTime: p.realTime, ...(p.realTime ? {} : { night: p.night }) });
        spust.focus();
      };
      spust.addEventListener('click', () => (panel.hidden ? zacni() : skonci()));
      konec.addEventListener('click', skonci);
      zpet.addEventListener('click', () => jdi(i - 1));
      dal.addEventListener('click', () => (i === Z.length - 1 ? skonci() : jdi(i + 1)));
      addEventListener('keydown', (e) => {
        if (panel.hidden || e.target.closest?.('input, textarea, select, dialog')) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); dal.click(); } else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); jdi(i - 1); } else if (e.key === 'Escape') skonci();
      }, { capture: true });

      // nabídka jen poprvé, ne z odkazu na konkrétní místo a ne v přehledu statistiky
      const nabidka = el('div', 'pruvodce-nabidka');
      const ano = btn('Projít mapu', 'pruvodce-dal'), ne = btn('Ne, díky');
      nabidka.append(el('p', '', data.nabidka || `${data.nazev} (${Z.length} zastávek)?`), ano, ne);
      ano.addEventListener('click', zacni);
      ne.addEventListener('click', () => { pamet.set(); nabidka.remove(); stat(`${data.nazev}: odmítnuto`); });
      if (!pamet.get() && !location.hash.includes('@') && !location.hash.includes('heat') && !navigator.webdriver && !/[?&]hra=/.test(location.search)) setTimeout(() => panel.hidden && !document.querySelector('.minihra-panel:not([hidden])') && document.body.appendChild(nabidka), 2500);   // ne z odkazu ?hra= a ne při běžící minihře
    },
  });
})();
