// Doplněk „Ježíšek“: na Štědrý den večer (pražský čas, výchozí 16:00–20:00) létá nad obcí zlatá jiskra, rozsvěcí okna
// a zvoní zvoneček; od 1. 12. do 6. 1. minihra Ježíškova nadílka. Tenhle spouštěč je malý a načítá se vždy: hlídá datum,
// píše do lišty aktualit, v adventu zaregistruje línou dlaždici hry (kód jezisek_hra.js až po Hrát) a jen 24. 12. v okně
// stáhne jezisek_vecer.js. ?jezisek=1: jiskra hned (v konzoli izoJezisek()), ?hra=jezisek: hra i mimo advent.
(() => {
  const ID = 'jezisek';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  // d = pražské datum {r, m, d, h, min} -> '' mimo advent, 'advent' 1. 12.–6. 1., 24. 12. 'vecer-pred' a 'vecer' (okno nadílky)
  const faze = (d, od = '16:00', dok = '20:00') => {
    if (!(d.m === 12 || (d.m === 1 && d.d <= 6))) return '';
    if (d.m !== 12 || d.d !== 24) return 'advent';
    const t = d.h * 60 + d.min;
    return t < min(od) ? 'vecer-pred' : t < min(dok) ? 'vecer' : 'advent';
  };
  const rokAdventu = (d) => (d.m === 1 ? d.r - 1 : d.r);   // hra 2. 1. patří do žebříčku loňského adventu
  // ---- spouštěč
  const Q = new URLSearchParams(location.search), TEST = Q.get('jezisek') === '1', HRA = Q.get('hra') === ID;
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const ted = () => { const p = Object.fromEntries(PRG.formatToParts(new Date()).map((q) => [q.type, +q.value])); return { r: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute }; };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.otisk) return;
      const casti = D.casti || [], f0 = () => faze(ted(), D.od, D.do);
      Izomapa.registerLib(ID, { api, D, rok: () => rokAdventu(ted()), dostupna: () => HRA || f0() !== '' });   // pro jezisek_hra.js a jezisek_vecer.js
      let lib = null, nahrava = null, stav = null, spust = null;
      const nahraj = () => nahrava || (nahrava = new Promise((ok) => {
        const s = document.createElement('script'); s.src = `doplnky/${ID}/jezisek_vecer.js?${D.otisk}`;
        s.onload = () => { lib = Izomapa.getLib('jezisek_vecer'); lib?.start(api, D); ok(lib); };
        s.onerror = () => { nahrava = null; ok(null); }; document.body.append(s);
      }));
      const hlidej = () => {                               // jednou za minutu podle pražského času
        const f = TEST ? 'vecer' : f0();
        if (D.hra && !spust && (f || HRA)) spust = Izomapa.getLib('minihra')?.lina(api, {
          id: ID, ikona: '🎁', nazev: 'Ježíškova nadílka', skript: `doplnky/${ID}/jezisek_hra.js?${D.otisk}`,
          popis: 'Roznes dárky podle dopisů dětí, ať tě nikdo nevidí. Do 18:00 musí být hotovo.',
          dostupna: Izomapa.getLib(ID).dostupna, kdy: 'Jen v adventu (1. 12.–6. 1.).',
          zebricek: { tabulka: `nadilka-${rokAdventu(ted())}`, fmt: (v) => `${v} b` },
        });
        if (f === 'vecer') nahraj().then((l) => { if (l) l.akt = true; });
        else if (lib) lib.akt = false;
        if (f === stav) return;
        stav = f;
        const akt = Izomapa.getLib('aktuality'), hraj = spust ? [{ text: 'Hrát', klik: spust }] : [];
        if (!akt) return;
        if (f === 'vecer-pred') akt.nastav(ID, { ikona: '🔔', text: `Dnes od ${D.od} naděluje Ježíšek.${spust ? ' Pomoz mu roznést dárky:' : ''}`, odkazy: hraj });
        else if (f === 'vecer') akt.nastav(ID, { ikona: '🔔', text: `Ježíšek právě naděluje${casti.length ? ', ukaž mi ho:' : '.'}`,
          odkazy: casti.map((n, gi) => ({ text: n, klik: () => nahraj().then((l) => l?.ukaz(gi)) })) });
        else if (f === 'advent' && spust) akt.nastav(ID, { ikona: '🎁', text: 'Pomoz Ježíškovi roznést dárky podle dopisů dětí:', odkazy: hraj });
        else akt.nastav(ID, null);
      };
      hlidej();
      const t = setInterval(hlidej, 60000);
      this.konec = () => { clearInterval(t); lib?.konec?.(); Izomapa.getLib('aktuality')?.nastav(ID, null); };
    },
    onDestroy() { this.konec?.(); },
  });
})();
