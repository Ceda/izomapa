# Dashboard památek: přidávání staveb, fronta modelování a přehled stavu

## Proč

Dnes dashboard (`npm run pamatky`, `nastroje/pamatky_server.mjs` + `nastroje/pamatky.html`) jen ukazuje před/po a ukládá
rozhodnutí. Přidat stavbu, nechat ji vymodelovat nebo předělat jde jen promptem v Claude Code. Uživatel chce celou práci
řídit z rozhraní a mít přehledně oddělené, co je hotové, co čeká na schválení a co se teprve dělá.

## Cíle

- Přidat stavbu z rozhraní: adresa (našeptávač z `site/search.json`) nebo kandidát z `pamatky/kandidati.json`.
- Server sám projde celou cestu: založení → podklady → model (`claude -p`, role modelář) → náhled → snímky před/po.
- „Předělat“ s komentářem vrátí stavbu do fronty, modelář dostane komentář.
- Přehled podle stavu, ať se nic neplete, a hezčí UI.
- Schvaluje dál jen člověk (tlačítka v dashboardu, `rozhodnuti.json`).

## Ne-cíle

- Render do mapy a nasazení zůstávají ručně (`pamatky/render_mapa.sh`, `private/nasad.sh`): rozhodnutí, kdy to jde ven, je uživatelovo.
- Výběr stavby klikem do mapy (později, adresa + kandidáti stačí).
- Více uživatelů, přístup zvenku: server dál jen na 127.0.0.1.

## Anti-cíle (selhání i kdyby to „fungovalo“)

- Agent, který běží sám, smí víc než psát svůj model: commit, push, nasazení, mazání, zápis `rozhodnuti.json`.
- Tichá spotřeba limitu předplatného: fronta nesmí běžet bez vědomí uživatele.
- Ztráta rozhodnutí nebo modelu při pádu (zápisy dál atomicky).

## Přístupy (vybráno A)

- **A) Dashboard spouští vše sám** – fronta v serveru, skripty přímo, model přes `claude -p`. Vybral uživatel.
- B) Dashboard jen plní frontu, zpracuje ji Claude Code na pokyn – bez promptu to nejde, odmítnuto.
- C) Jako A, ale každý model ručně tlačítkem – méně pohodlné; z C bereme jen přepínač fronty Spustit/Pozastavit.

## Návrh

### Stavy stavby (jeden zdroj pravdy)

Stav se odvodí ze souborů, ne z další databáze, ať sedí i s prací mimo dashboard:

| sekce v UI | podmínka |
|---|---|
| **V mapě** | `rozhodnuti[slug].stav == "ok"` a slug v `pamatky/schvalene.json` |
| **Schváleno, čeká na render** | `stav == "ok"`, ale není v `schvalene.json` (upozornění: spusť `render_mapa.sh`) |
| **Ke schválení** | má `<slug>.js` a snímky novější než `.js`, bez rozhodnutí nebo `pozdeji` |
| **Ve frontě / pracuje se** | záznam ve frontě (krok a čas) |
| **Předělat** | `stav == "predelat"`, ještě nezařazeno |
| **Chyba** | poslední běh fronty skončil chybou (výpis k dispozici) |
| **Přeskočené** | `"preskocit"` v `<slug>.json` |

Nahoře souhrn počtů (dlaždice), pod tím sekce v pořadí: Ke schválení, Ve frontě, Předělat, Chyba, Schváleno čeká na render,
V mapě (sbalené), Přeskočené (sbalené). Hledání podle názvu přes všechny sekce.

### Fronta

- Soubor `podklady-soukrome/pamatky/fronta.json` (atomický zápis): `[{slug, krok, stav: ceka|bezi|chyba|hotovo, od, komentar}]`.
- Kroky: `zalozeni` → `podklady` (`podklady_fotky/orto/laser/md.py <slug>`) → `model` (`claude -p`) → `nahled` (`nahled.mjs`)
  → `snimky` (`pred_po.mjs <slug>`). Krok, který už má výsledek, se přeskočí (stejně jako `postav.sh`).
- Souběh: deterministické kroky po jednom; model nejvýš `IZO_MODELARU` (výchozí 1, max 3, jako zadání modeláře).
- Přepínač **Spustit / Pozastavit frontu** (výchozí pozastaveno po startu serveru) a **Zastavit** u běžící stavby (kill procesu).
- Výpis každého běhu do `podklady-soukrome/pamatky/<slug>/beh.log`; dashboard ho ukáže živě (polling 2 s, žádné websockety).
- **Průběh v UI (přání uživatele):** u každé stavby ve frontě řada kroků (hotovo ✓ / běží / čeká) s pixelovým ukazatelem,
  čas běhu kroku a poslední činnost. U kroku `model` server čte `stream-json` z `claude -p` a ukazuje počet akcí agenta
  a poslední z nich („čte podklad.md“, „píše hotel-port.js“, „náhled“); celkový ukazatel fronty nahoře (x z y staveb).
- Po skončení modelu server ověří, že vznikl `pamatky/<slug>.js`, jinak stav `chyba`.

### Přidání stavby

- **Adresa:** našeptávač nad `site/search.json` (`[adresa, čtverec, x, y, index budovy]`) → server vezme budovu z
  `build/<čtverec>/info_src.json` (oid) a založí kandidáta. Nová volba `sestav.py --adresa "…" [--nazev "…"]`, ať logika
  zůstane v Pythonu u ostatního párování (slug z názvu nebo adresy, `oids` z budovy, `lat/lon` z jejího středu).
- **Kandidát:** seznam z `kandidati.json` (ještě nevybraní, seřazení podle viditelnosti) → `sestav.py --novy <slug>`.
- Volitelné pole „Poznámka pro modeláře“ (jde do fronty a do promptu).

### Spuštění modeláře

```
claude -p "<prompt>" --agent modelar --permission-mode acceptEdits \
  --allowedTools "Read,Glob,Grep,Edit(pamatky/<slug>.js),Write(pamatky/<slug>.js),Write(podklady-soukrome/pamatky/<slug>/**),Bash(node pamatky/nahled.mjs <slug>)" \
  --output-format stream-json
```

Prompt: jméno modeláře, jeden slug, poznámka uživatele, u předělávky komentář z `rozhodnuti.json` a předchozí `model.md`.
Přepínače `-p`, `--agent`, `--allowedTools`, `--permission-mode`, `--output-format stream-json` v `claude --help` (2.1.333) ověřeny.

### Bezpečnost

- Server dál jen 127.0.0.1, kontrola Host/Origin jako teď; nové POST endpointy (`/pridat`, `/fronta/spustit|pozastavit|zastavit`)
  jen JSON, slug přes `SLUG` regex, adresa jen jako parametr `sestav.py` (pole argumentů, ne shell).
- Procesy spouštět `spawn` s polem argumentů, `cwd` = kořen repa, bez shellu.

### UI

Pixelový vzhled jako mapa (přání uživatele): stejné písmo, barvy a tlačítka `px-btn` jako `web/css/` (proměnné `--panel`,
`--edge`, `--ink`, `--lamp`…), ostré rohy, pixelové ikony stavů. Horní lišta: souhrn (dlaždice s počty) + pole Přidat
stavbu + přepínač fronty. Karty v mřížce po sekcích, barevný štítek stavu, u běžící stavby krok fronty s ukazatelem.

**Před/Po posuvníkem** jako v doplňku `tehdy` (`doplnky/tehdy/`): oba snímky přes sebe, svislá dělicí čára tažením
nebo šipkami, mezerník přepne naráz. V kartě i ve velkém náhledu. Pod tím pohledy ze 4 stran, fotky z Commons,
poznámky modeláře a akce podle stavu (Schválit / Předělat / Později, Zařadit, Zastavit, Výpis).

## Co nechávám na implementaci

- Slug z adresy (bez diakritiky, `-` místo mezer, kolize → `-2`).
- Přesný vzhled karet a ikon.
- Jak dlouho držet `beh.log` (přepisuje se při dalším běhu).
