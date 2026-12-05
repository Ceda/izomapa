// Doplněk „Rallye“ (minihra, ilustrační): rychlostní zkouška po skutečných silnicích mapy. Tenhle spouštěč je malý a načítá se
// vždy: zaregistruje línou dlaždici hry v nabídce 🎮 (knihovna minihra, lina); kód hry (rallye_hra.js) a trať
// (trate.json) se stáhnou až po Hrát nebo s ?hra=rallye. Trať a povrch vyrábí overlay_hook.py z dat silnic.
(() => {
  const ID = 'rallye';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  const fmt = (v) => { const d = Math.round(v * 10), m = Math.floor(d / 600), s = (d % 600) / 10; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };   // čas závodu m:ss,d (v rallye_hra.js totéž)

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.otisk || !D.trate?.length) return;
      Izomapa.registerLib(ID, { api, D });                 // pro rallye_hra.js
      Izomapa.getLib('minihra')?.lina(api, {
        id: ID, ikona: '🏁', nazev: 'Rallye', skript: `doplnky/${ID}/rallye_hra.js?${D.otisk}`,
        popis: 'Rychlostní zkouška po skutečných silnicích: kontroly, ruční brzda na hajpinách, penalizace za nárazy. Ilustrační hra.',
        zebricek: { nizsi: true, fmt, tabulky: D.trate.map((t) => [`rallye-${t.id}`, t.nazev]) },
      });
    },
  });
})();
