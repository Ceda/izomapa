# Doplněk `jezisek`: Ježíšek na Štědrý den a minihra „Ježíškova nadílka“

## Proč

Druhý ze svátků podle data (po Mikulášovi). Český Ježíšek, ne Santa: nikdo ho nevidí, prozradí ho jen zlatá jiskra
nad střechami, rozsvícené okno a zvoneček. K tomu adventní minihra, ve které hráč sám roznáší dárky podle dopisů dětí.
Uživatel chce, aby mapa na produkci nestahovala nic, co ten den není potřeba (jako u Mikuláše), a obecně aby se
minihry stahovaly, až když je někdo hraje; Ježíšek je první hra, která to umí.

## Cíle

### Štědrý den (bez hraní)
- 24. 12. podle pražského data, 16:00–20:00 pražského času (konfigurovatelné `od`/`do`), létá nad každou obcí
  a místní částí (adresy ČÚZK `postal_city`, ≥ 15 adres v mapě, nejvýš 8) neviditelný Ježíšek: zlatá jiskra se
  třpytivým ohonem letí nízko nad střechami od domu k domu, u domu se okno na ~20 s rozzáří teplým světlem
  a nad domem krátce zazvoní 🔔 (kreslený zvoneček, který se zhoupne). Poloha z hodin, všichni vidí totéž.
- Lišta aktualit (knihovna `aktuality`): 24. 12. před `od` „🔔 Dnes večer naděluje Ježíšek“, během „🔔 Ježíšek právě
  naděluje:“ s odkazy na části obce (klik přiblíží jiskru), po `do` nic. Od 1. 12. do 23. 12. a 25. 12.–6. 1. zpráva
  o minihře „🎁 Pomoz Ježíškovi roznést dárky“ s odkazem, který hru spustí (× ji schová do konce dne).
- Vrstva Lidé (jiskra a okna), jen zblízka, za tmy výraznější; zakrytí jiskry jako postavy (`api.drawOccluded`),
  záře okna jen když bod není zakrytý.
- Klik na jiskru: bublina „Ježíšek · ilustrační“.

### Minihra „Ježíškova nadílka“ (1. 12.–6. 1.)
- V nabídce 🎮 dlaždice 🎁 „Ježíškova nadílka“, hratelná 1. 12.–6. 1. (pražské datum), za jakékoli denní doby
  a počasí. Knihovna `minihra` při startu nastaví den a jasno; hra si po startu sama přepne zimu a soumrak
  (svíčka, okna a silueta za dne nejsou vidět) a herní hodiny 15:00 → 18:00 posouvají posuvník denní doby
  postupně do tmy. Po konci hry se vrátí, co měl návštěvník nastavené (rozhodnutí stavitele návrhu).
- Hráč řídí zlatou jiskru (let ve výšce ~15 m nad terénem, kreslená ve čtvrtině výšky jako kluzák).
- Dopis: panel ukáže dopis dítěte „Milý Ježíšku, bydlím v <části obce> v ulici <ulice> a moc bych chtěl/a <dárek>.
  <jméno>“. Ulice a část jsou skutečné (adresy ČÚZK `street`, `postal_city`), jméno a dárek vymyšlené z krátkých
  seznamů. Dům = náhodná adresa té ulice v mapě; v jeho okně svítí svíčka (blikající plamínek).
- Šipka na okraji obrazovky ukazuje směr k ulici (k těžišti adres ulice), ne přímo k domu; dům hráč hledá podle svíčky.
- Nikdo nesmí vidět: v okně se občas na 2–5 s objeví dětská silueta. Nadílka = podržet 🔔 ~1 s nad domem (do ~12 m),
  když v okně nikdo není. Zazvonit, když je dítě u okna: „Málem tě viděli!“, −1 dárek, dům se přesune
  (nový dopis). Hotová nadílka: okno se rozzáří, cinkne, další dopis.
- Herní čas 15:00 → 18:00 (Štědrovečerní večeře) za ~3 minuty skutečného času; body = doručené dárky (+bonus za
  rychlost). Rekord v prohlížeči, výsledek (body včetně bonusu) do žebříčku miniher (`hra.vysledek`, tabulka `nadilka-<rok adventu>`:
  hra 2. 1. 2027 jde do `nadilka-2026`, `tez: ['nadilka']`).
- Pult (pravidlo miniher): knipl (táhnutí = směr letu, nahoru zrychlit), hodiny do 18:00, dopis, ukazatel „kouká
  někdo?“ (okno domu v pultu), velké tlačítko 🔔 Nadělit (držet) / Znovu. Klávesy šipky/WASD, mezerník = 🔔, Esc konec.
- Dovednost navíc: načasovat zvonění na chvíli, kdy v okně nikdo není, a najít dům podle ulice.
- `?hra=jezisek` hru spustí (i mimo advent pro zkoušení), `?jezisek=1` vynutí štědrovečerní jiskru.

## Mimo rozsah
Zvuk, sníh padající za jiskrou, stromeček v okně, Tři králové, převod ostatních miniher na líné načítání
(samostatný krok po Ježíškovi).

## Anti-cíle
- Santa, sáně, sobi, viditelná postava Ježíška.
- Jakákoli zátěž mimo období: mimo 1. 12.–6. 1. se stáhne jen spouštěč (pár kB), kód hry jen po kliknutí na Hrát,
  kreslení Štědrého dne jen 24. 12.
- Objemná data v `overlay.json`; +2 ms/snímek.
- Skutečná jména dětí nebo cokoli, co by šlo vyložit jako skutečný dům konkrétní rodiny s dětmi (dům je náhodný
  a mění se každé kolo, bublina i dopis říkají „ilustrační“).

## Výchozí stav a závislosti (rozhodnutí)
- Větev `doplnky/jezisek` z `machovo-jezero` (jen tam je knihovna `minihra`) se sloučenou `doplnky/mikulas` (knihovna
  `aktuality`; sloučení je bez konfliktu), jen do forku `origin`, žádné PR do upstreamu.
- Funkce pro výběr částí a zastávek se do hooku Ježíška zkopírují (doplňky jsou samostatné složky, nesdílí Python moduly).
- Knihovna `minihra` (~18 kB) se v manifestu načítá vždy jako u ostatních her; „mimo období jen spouštěč“ se týká
  kódu doplňku. Doksy ji načítají kvůli ostatním hrám tak jako tak.

## Postupy (zvolený 1)
1. **Jeden doplněk, všechno líně** (zvoleno). `jezisek.js` = malý spouštěč (vždy): hlídá datum, posílá zprávy
   do lišty, v adventu zaregistruje dlaždici hry bez kódu hry; `jezisek_hra.js` se stáhne po kliknutí na Hrát,
   `jezisek_vecer.js` jen 24. 12. v okně. Hook kopíruje oba soubory do `site/doplnky/jezisek/` jako Mikuláš.
   Knihovna `minihra` dostane obecnou volbu pro líné načtení hry (viz níže), kterou pak převezmou ostatní hry.
2. Dva doplňky (`jezisek` + `nadilka`) postavené jako ostatní hry: kód hry by stahoval každý návštěvník celý rok.

## Návrh

### Build (`doplnky/jezisek/overlay_hook.py`)
- Adresy ČÚZK uvnitř čtverců mapy (stejný výběr jako `mikulas`: `postal_city`, ≥ 15 adres, nejvýš 8 částí);
  sdílené funkce z hooku Mikuláše zkopírovat nebo importovat (rozhodne stavitel podle toho, co je čistší
  s ohledem na to, že doplňky jsou samostatné složky).
- `site/doplnky/jezisek/domy.json`: pro hru ulice `{n: ulice, c: část, a: [[x, y], …]}` (adresy po 0,1 m),
  pro Štědrý den okruhy přeletu po částech `{n, d: [[x, y], …] zastávek}` (14 domů jako u Mikuláše, let rovně,
  bez grafu silnic). Do `overlay.json` jen otisk, `od`, `do`, názvy částí.
- Bez adres doplněk nic nevyrobí a vypne se.

### Knihovna `minihra`: líné načtení hry
- `Izomapa.getLib('minihra').lina(api, { id, ikona, nazev, popis, dostupna, kdy, skript })`: zaregistruje dlaždici
  v nabídce hned (bez kódu hry); po Hrát (nebo `?hra=<id>`) stáhne `skript`, ten zavolá obvyklé `create(api, {...})`
  se stejným `id` a knihovna hru hned spustí. Dlaždice, žebříček a `?hra=` fungují stejně jako u běžné hry.
- Přesné rozhraní nechávám na staviteli; podmínka: běžné hry (`create`) se nezmění.

### Prohlížeč
- `jezisek.js` (spouštěč, cíl < 4 kB): pražské datum jednou za minutu, `faze` (advent / štědrý-před / štědrý-během /
  po), zprávy do lišty, `lina(...)` v adventu, stažení `jezisek_vecer.js` v okně.
- `jezisek_vecer.js`: jiskra (zlatý bod s ohonem částic, třpyt), záře okna (radiální gradient jako dveře Mikuláše),
  zvoneček (malý sprite, zhoupnutí), zakrytí, klik, `izoJezisek()` jen s `?jezisek=1`.
- `jezisek_hra.js`: hra podle Cílů, `hra.ovladani(el)` s pultem, deterministické dopisy jen v rámci kola (seed z času
  startu), jména a dárky z krátkých seznamů v kódu.

### Konfigurace
`assets/doplnky/jezisek.json`, `{}` stačí; volitelně `od`/`do` Štědrého večera, `casti` (nejvýš), `hra: false`
(bez minihry).

## Ověření
- `tests/test-jezisek.mjs`: `faze` pro 30. 11., 1. 12., 24. 12. 10:00/17:00/21:00, 6. 1., 7. 1.; poloha jiskry
  deterministická z času; generátor dopisu vrací skutečnou ulici z dat.
- Test knihovny `minihra`: líná hra je v nabídce před stažením skriptu, po startu se skript stáhne jednou.
- Na Doksech: snímky 1. 12. (dlaždice + zpráva v liště, žádný `jezisek_hra.js` v síti), 24. 12. 17:30 (jiskra, okno,
  zvoneček), hra (dopis, svíčka, silueta, nadílka, konec v 18:00), výkon s doplňkem a bez.
- Novinka v `assets/doplnky/novinky.json` (data města) s odkazem `?hra=jezisek`.

## Nechávám na stavitele
Přesné barvy a tvar jiskry, délky siluety v okně, seznamy jmen a dárků, bodování bonusu, rozložení pultu,
umístění okna u adresního bodu (adresní bod leží uvnitř domu: okno = bod posunutý k nejbližší hraně půdorysu
nebo jen zvednutý o ~3 m, podle toho, co líp vypadá).
