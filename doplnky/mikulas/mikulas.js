// Doplněk „Mikuláš, anděl a čerti“: ilustrační skupinky chodí 5. 12. večer (pražský čas, výchozí 16:30–20:30) po ulicích
// každé části obce od domu k domu (okruhy z overlay_hook.py v site/doplnky/mikulas/trasy.json).
// Tenhle spouštěč je malý a načítá se vždy: hlídá datum, 5. 12. dá zprávu do lišty aktualit (knihovna aktuality)
// a jen v době obchůzky stáhne kreslení (mikulas_kresleni.js) a trasy. ?mikulas=1: chodí hned (v konzoli izoMikulas()).
(() => {
  const ID = 'mikulas';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  // d = pražské datum a čas {m, d, h, min} -> '' mimo 5. 12., 'pred' ráno, 'jde' v okně, 'po' večer po obchůzce
  const faze = (d, od = '16:30', dok = '20:30') => {
    if (d.m !== 12 || d.d !== 5) return '';
    const t = d.h * 60 + d.min;
    return t < min(od) ? 'pred' : t < min(dok) ? 'jde' : 'po';
  };
  const aktivni = (d, od, dok) => faze(d, od, dok) === 'jde';
  // ---- spouštěč
  const TEST = new URLSearchParams(location.search).get('mikulas') === '1';
  const seznam = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} a ${a[a.length - 1]}` : a[0] || '');

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.otisk) return;
      const casti = D.casti || [], PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      let lib = null, nahrava = null, stav = null;
      const nahraj = () => nahrava || (nahrava = new Promise((ok) => {
        const s = document.createElement('script'); s.src = `doplnky/${ID}/mikulas_kresleni.js?${D.otisk}`;
        s.onload = () => { lib = Izomapa.getLib('mikulas_kresleni'); lib?.start(api, D); ok(lib); };
        s.onerror = () => ok(null); document.body.append(s);
      }));
      const hlidej = () => {                               // jednou za minutu podle pražského času
        const p = Object.fromEntries(PRG.formatToParts(new Date()).map((q) => [q.type, +q.value]));
        const f = TEST ? 'jde' : faze({ m: p.month, d: p.day, h: p.hour, min: p.minute }, D.od, D.do);
        if (f === 'jde') nahraj().then((l) => { if (l) l.akt = true; });
        else if (lib) lib.akt = false;
        if (f === stav) return;
        stav = f;
        const akt = Izomapa.getLib('aktuality');
        if (!akt) return;
        if (f === 'pred') akt.nastav(ID, { ikona: '🎅', text: `Dnes od ${D.od} chodí Mikuláš s andělem a čerty: ${seznam(casti)}` });
        else if (f === 'jde') akt.nastav(ID, { ikona: '🎅', text: 'Právě chodí Mikuláš s andělem a čerty, ukaž mi je:',
          odkazy: casti.map((n, gi) => ({ text: n, klik: () => nahraj().then((l) => l?.ukaz(gi)) })) });
        else akt.nastav(ID, null);
      };
      hlidej();
      const t = setInterval(hlidej, 60000);
      this.konec = () => { clearInterval(t); lib?.konec?.(); Izomapa.getLib('aktuality')?.nastav(ID, null); };
    },
    onDestroy() { this.konec?.(); },
  });
})();
