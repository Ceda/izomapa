# Knihovna `minihra`

Společný základ miniher: jedno tlačítko 🎮 ve svislé liště otevře nabídku všech her (název, popis, kdy jde hrát), klávesy (šipky, WASD, mezerník, Esc), ovládací panel, kamera za hráčem
a rekord v prohlížeči (`localStorage`). Najednou běží jen jedna hra.

Panel (jako ruční řízení vrtulníku v Liberci): nahoře ikona a název hry, stavový text a tlačítko Konec, pod tím tlačítka
▲◀▼▶ a akce (na PC rozložená jako klávesnice s popisky kláves, na mobilu kříž vpravo a akce vlevo) a řádek nápovědy.

```js
const hra = Izomapa.getLib('minihra').create(api, {
  id: 'rizeni_lodi', ikona: '🚢', nazev: 'Řídit parník',
  klavesy: { up: 'plyn', down: 'zpět', left: 'kormidlo', right: 'kormidlo' },   // popisky; tlačítka bez popisku se skryjí (bez klavesy jsou vidět všechna)
  napoveda: 'Dojeď k zastávce a zastav. Esc konec.',                            // řádek pod tlačítky
  popis: () => 'Rekord 12 b.',                                // řádek v nabídce her (text nebo funkce)
  dostupna: () => api.getEnvironment().season !== 'winter',   // jinak je v nabídce zašedlá a běžící hra skončí
  kdy: 'Jen mimo zimu.',                                      // proč teď nejde hrát (v nabídce)
  souhrn: () => `Body ${body}, rekord ${hra.best(body)}`,   // po konci hry (i po Esc) se chvíli ukáže dole
  onStart() {}, onStop() {},
});
api.onFrame((ctx, view) => {
  if (!hra.active) return;
  // hra.keys.up/down/left/right/action = drženo, hra.pressed('action') = stisk od minula
  hra.follow(x, y);            // kamera za hráčem (svět v m); hra.follow(x, y, z, zoom) i přiblíží (zoom jako u api.panTo)
  hra.hud('Body: 3');          // stavový text; DOM se přepíše jen při změně, jde volat každý snímek
});
hra.hint('Zasekni!');          // změní řádek nápovědy (start ho vrátí na napoveda)
hra.ovladani(el);              // vlastní ovládání (kormidlo, páka) místo šipek; hra.drz('left', true) drží klávesu
                               // pravidlo: každá hra má vlastní pult (ovladače podle toho, co hráč dělá, přístroje, velké tlačítko podle fáze), ne jen kříž šipek; viz CLAUDE.md
hra.best(body);                // rekord (vyšší je lepší), bez čísla jen přečte (0 = zatím žádný)
hra.best(sekundy, { nizsi: true });   // rekord, kde je lepší nižší hodnota (čas závodu); bez rekordu vrátí null
hra.vysledek(body, { tabulka: 'lochneska-2026-w49', tez: ['lochneska'] });   // žebříček; tez = po zápisu totéž i do dalších tabulek
```

Vyzkoušet: `?hra=<id>` hru po načtení spustí sama; když zrovna není dostupná, zkouší to každou sekundu, nejvýš asi 10 s.

V `manifest.json` doplňku: `"libs": ["minihra"]`. Když hra neběží, nestojí nic (kromě kontroly `dostupna` jednou za sekundu).

## Líná hra

Hra, která se nestahuje každému návštěvníkovi: doplněk v manifestu načte jen malý spouštěč a ten zaregistruje dlaždici.
Kód hry se stáhne až po kliknutí na Hrát nebo s `?hra=<id>`; stažený skript zavolá obvyklé `create` se stejným `id`
a hra se rovnou spustí. Když se skript nestáhne, dlaždice zůstane a jde to zkusit znovu.

```js
Izomapa.getLib('minihra').lina(api, {
  id: 'jezisek', ikona: '🎁', nazev: 'Ježíškova nadílka', popis: 'Roznes dárky podle dopisů.',
  dostupna: () => true, kdy: 'Jen v adventu.', zebricek: { tabulka: 'nadilka-2026' },
  skript: 'doplnky/jezisek/jezisek_hra.js?' + otisk,   // v něm: Izomapa.getLib('minihra').create(api, { id: 'jezisek', … })
});
```
