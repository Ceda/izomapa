// Svoz odpadu: tlačítko 🗑 v liště a okno s nejbližšími svozy pro vybranou část obce. Rozpis je "svoz" z mesto.json,
// den svozu počítá jádro (Izomapa.svozDen, týž výpočet řídí popeláře a popelnice na mapě), dny podle pražského data.
(() => {
  const ID = 'svoz', KLIC = 'izomapa-svoz-cast', KOLIK = 5, DNI = 180;
  const ODPAD = { smesny: ['Směsný odpad', '#8a8d91'], bio: ['Bioodpad', '#7a4e2c'], plast: ['Plast', '#e3b524'], papir: ['Papír', '#2f6fb8'] };
  const DNY = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const zaDni = (k) => (k === 0 ? 'dnes' : k === 1 ? 'zítra' : k < 5 ? `za ${k} dny` : `za ${k} dní`);

  // nejbližší svozy části: [{k: za kolik dní, d: Date (UTC půlnoc dne), wd, odpad}]
  function nejblizsi(rozpis, cast, svozDen, dnes) {
    const out = [], [y, m, d] = [Math.floor(dnes / 1e4), Math.floor(dnes / 100) % 100, dnes % 100];
    for (let k = 0; k < DNI && out.length < KOLIK; k++) {
      const t = new Date(Date.UTC(y, m - 1, d + k)), wd = (t.getUTCDay() + 6) % 7, ymd = t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
      for (const z of rozpis) if (z.casti.includes(cast) && svozDen(z, ymd, wd) && out.length < KOLIK) out.push({ k, d: t, wd, odpad: z.odpad });
    }
    return out;
  }
  if (typeof module !== 'undefined') { module.exports = { nejblizsi, zaDni }; return; }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.rozpis?.length || !D.casti?.length || !Izomapa.svozDen) return;
      const btn = el('button', 'px-btn', '🗑️'); btn.type = 'button'; btn.title = 'Svoz odpadu: kdy jedou popeláři.'; btn.setAttribute('aria-label', 'Svoz odpadu');
      const dlg = el('dialog', 'help svoz-dlg'); dlg.setAttribute('aria-labelledby', 'svozTitle');
      const zavri = el('button', 'px-btn close', '×'); zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => dlg.close());
      const h = el('h2', '', '🗑️ Svoz odpadu'); h.id = 'svozTitle';
      const sel = el('select'); sel.setAttribute('aria-label', 'Část obce');
      for (const c of D.casti) sel.append(new Option(c.nazev, c.nazev));
      try { const u = localStorage.getItem(KLIC); if (D.casti.some((c) => c.nazev === u)) sel.value = u; } catch {}
      const ukaz = el('a', 'svoz-ukaz', '📍 ukázat'), radek = el('div', 'svoz-vyber'), ul = el('ul', 'svoz');
      ukaz.addEventListener('click', () => dlg.close());
      radek.append(sel, ukaz);
      const kresli = () => {
        const c = D.casti.find((q) => q.nazev === sel.value);
        ukaz.hidden = !(c && c.lat); if (c && c.lat) ukaz.href = `${location.pathname}${location.search}#@${c.lat},${c.lon},1.2`;
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((q) => [q.type, q.value]));
        const S = nejblizsi(D.rozpis, sel.value, Izomapa.svozDen, +(p.year + p.month + p.day));
        ul.replaceChildren(...S.map((s) => {
          const li = el('li'), b = el('span', 'svoz-barva'); b.style.background = ODPAD[s.odpad][1];
          li.append(el('span', 'svoz-den', `${DNY[s.wd]} ${s.d.getUTCDate()}. ${s.d.getUTCMonth() + 1}.`), b, el('span', 'svoz-odpad', ODPAD[s.odpad][0]), el('span', 'svoz-za', zaDni(s.k)));
          return li;
        }));
        if (!S.length) ul.append(el('li', 'muted', 'V nejbližším půlroce tu rozpis žádný svoz nemá.'));
      };
      sel.addEventListener('change', () => { try { localStorage.setItem(KLIC, sel.value); } catch {} kresli(); });
      dlg.append(zavri, h, el('p', '', 'Kdy jedou popeláři podle svozového kalendáře. V den svozu stojí před domy popelnice a po mapě jezdí popelářské vozy v barvě odpadu.'), radek, ul);
      if (D.zdroj?.text) {
        const z = el('p', 'muted', 'Zdroj: ');
        if (D.zdroj.url) { const a = el('a', '', D.zdroj.text); a.href = D.zdroj.url; a.target = '_blank'; a.rel = 'noopener'; z.append(a); } else z.append(D.zdroj.text);
        dlg.append(z);
      }
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      btn.addEventListener('click', () => { kresli(); dlg.showModal(); });
      document.body.append(dlg); btn.dataset.poradi = 60; api.getUiSlot('sidebar-tabs')?.appendChild(btn);
    },
  });
})();
