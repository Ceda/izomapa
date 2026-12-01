// Předpověď počasí: tlačítko v liště (ikona a teplota teď) a okno s počasím teď, dalšími 18 h po 3 h, 5 dny a na
// požádání dalšími 11 (Open-Meteo, bez klíče, s CORS, takže bez prostředníka). Obnova po 15 min, jen když je stránka vidět.
(() => {
  const ID = 'predpoved';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  // kód počasí WMO → [ikona ve dne, v noci, popis]
  const WMO = (c) => c <= 0 ? ['☀️', '🌙', 'jasno'] : c <= 2 ? ['🌤️', '☁️', 'polojasno'] : c === 3 ? ['☁️', '☁️', 'zataženo']
    : c <= 48 ? ['🌫️', '🌫️', 'mlha'] : c <= 57 ? ['🌦️', '🌧️', 'mrholení'] : c <= 67 ? ['🌧️', '🌧️', 'déšť']
    : c <= 77 ? ['🌨️', '🌨️', 'sněžení'] : c <= 82 ? ['🌦️', '🌧️', 'přeháňky'] : c <= 86 ? ['🌨️', '🌨️', 'sněhové přeháňky'] : ['⛈️', '⛈️', 'bouřka'];
  const ik = (c, den = 1) => WMO(c)[den ? 0 : 1];
  const st = (t) => `${Math.round(t) === 0 ? 0 : Math.round(t)}°`;
  const DEN = new Intl.DateTimeFormat('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' });
  let timer = null, btn = null, dlg = null;

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D) return;
      const nazev = D.nazev || `u ${document.querySelector('h1')?.textContent.replace(/^Izometrick\S+\s*/, '') || 'mapy'}`;
      btn = el('button', 'px-btn pred-btn'); btn.type = 'button'; btn.title = 'Předpověď počasí: teď, po 3 hodinách a na 16 dní'; btn.setAttribute('aria-label', 'Předpověď počasí');
      btn.hidden = true;
      dlg = el('dialog', 'help pred-dlg'); dlg.setAttribute('aria-labelledby', 'predTitle');
      const zavri = el('button', 'px-btn close', '×'); zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => dlg.close());
      const h = el('h2', '', `Počasí ${nazev}`); h.id = 'predTitle';
      const obsah = el('div');
      dlg.append(zavri, h, obsah);
      const zdroj = el('p', 'muted', 'Předpověď: '); const a = el('a', '', 'Open-Meteo'); a.href = 'https://open-meteo.com/'; a.target = '_blank'; a.rel = 'noopener';
      zdroj.append(a, ' (CC BY 4.0).'); dlg.append(zdroj);
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      btn.addEventListener('click', () => dlg.showModal());
      document.body.append(dlg); btn.dataset.poradi = 10; api.getUiSlot('sidebar-tabs')?.appendChild(btn);

      const url = `https://api.open-meteo.com/v1/forecast?latitude=${D.lat}&longitude=${D.lon}&timezone=Europe%2FPrague&forecast_days=16&wind_speed_unit=ms`
        + '&current=temperature_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum';
      let vse = false, data = null;
      function kresli() {
        const { current: c, hourly: H, daily: d } = data;
        btn.replaceChildren(el('span', 'pred-ik', ik(c.weather_code, c.is_day)), el('span', 'pred-t', `${Math.round(c.temperature_2m)} °C`));
        btn.hidden = false;
        const i0 = Math.max(0, H.time.indexOf(c.time.slice(0, 14) + '00'));
        const top = el('div', 'pred-ted');
        const t = el('div');
        t.append(el('b', '', WMO(c.weather_code)[2]), el('div', 'muted', `vítr ${c.wind_speed_10m.toFixed(1).replace('.', ',')} m/s · srážky ${H.precipitation_probability[i0] ?? 0} %`),
          el('div', 'muted', `dnes ${st(d.temperature_2m_min[0])} až ${st(d.temperature_2m_max[0])}`));
        top.append(el('span', 'pred-velka', ik(c.weather_code, c.is_day)), el('span', 'pred-teplota', `${Math.round(c.temperature_2m)} °C`), t);
        const hod = el('div', 'pred-hod');
        for (let k = 1; k <= 6; k++) {                      // dalších 18 h po 3 h od nejbližší celé třetí hodiny
          const i = i0 + 3 * k - (Number(c.time.slice(11, 13)) % 3);
          if (i >= H.time.length) break;
          const b = el('div', 'pred-box');
          b.append(el('div', 'muted', H.time[i].slice(11, 16)), el('div', 'pred-ik', ik(H.weather_code[i], H.is_day[i])), el('b', '', st(H.temperature_2m[i])), el('div', 'pred-pct', `${H.precipitation_probability[i] ?? 0} %`));
          hod.append(b);
        }
        const tab = el('table', 'pred-dny'), hl = el('tr');
        hl.append(el('th', '', 'Den'), el('th'), el('th', 'r', 'Noc / den'), el('th', 'r pred-pct', 'Srážky')); tab.append(hl);
        d.time.slice(0, vse ? 16 : 5).forEach((den, i) => {
          const r = el('tr'), mm = d.precipitation_sum[i];
          r.append(el('td', '', i === 0 ? 'Dnes' : DEN.format(new Date(den + 'T12:00:00'))), el('td', '', ik(d.weather_code[i])),
            el('td', 'r', `${st(d.temperature_2m_min[i])} / ${st(d.temperature_2m_max[i])}`), el('td', 'r pred-pct', mm >= 0.1 ? `${mm.toFixed(1).replace('.', ',')} mm` : ''));
          tab.append(r);
        });
        obsah.replaceChildren(top, hod, tab);
        if (!vse && d.time.length > 5) {
          const dal = el('button', 'px-btn pred-dal', `Dalších ${d.time.length - 5} dní`); dal.type = 'button';
          dal.addEventListener('click', () => { vse = true; kresli(); });
          obsah.append(dal);
        }
      }
      const nacti = () => {
        if (document.hidden) return;
        fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => { data = j; kresli(); }).catch(() => {});   // výpadek: tlačítko zůstane, jak bylo
      };
      nacti(); timer = setInterval(nacti, 15 * 60e3);
    },
    onDestroy() { clearInterval(timer); btn?.remove(); dlg?.remove(); },
  });
})();
