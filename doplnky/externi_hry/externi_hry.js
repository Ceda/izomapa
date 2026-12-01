// Externí hry: dlaždice v nabídce 🎮 Minihry, které vedou na hru na jiném webu (nová záložka).
(() => {
  Izomapa.registerPlugin('externi_hry', {
    onInit(api) {
      const lib = api.getLib('minihra');
      for (const h of api.getPluginData('externi_hry')?.hry || []) lib?.odkaz(api, h);
    },
  });
})();
