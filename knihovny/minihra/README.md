# Knihovna `minihra`

Společný základ miniher: tlačítko ve svislé liště, klávesy (šipky, WASD, mezerník, Esc) a dotyková tlačítka,
panel nahoře se skóre a tlačítkem konce, kamera za hráčem a rekord v prohlížeči (`localStorage`). Najednou běží jen jedna hra.

```js
const hra = Izomapa.getLib('minihra').create(api, {
  id: 'rizeni_lodi', ikona: '🚢', nazev: 'Řídit parník', napoveda: 'Šipky nebo WASD, Esc konec',
  dostupna: () => api.getEnvironment().season !== 'winter',   // jinak se tlačítko skryje a běžící hra skončí
  onStart() {}, onStop() {},
});
api.onFrame((ctx, view) => { if (!hra.active) return; /* hra.keys.up/down/left/right/action = drženo, hra.pressed('action') = stisk od minula */ hra.follow(x, y); hra.hud('Body: 3'); });
```

Vyzkoušet: `?hra=<id>` hru po načtení spustí sama.

V `manifest.json` doplňku: `"libs": ["minihra"]`. Když hra neběží, nestojí nic (kromě kontroly `dostupna` jednou za sekundu).
