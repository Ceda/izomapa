# Dashboard památek: fronta modelování a přehled stavů – plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Z dashboardu `npm run pamatky` přidat stavbu (adresa / kandidát), nechat ji projít frontou až po snímky před/po
(model přes `claude -p`), vidět průběh a mít stavby rozdělené podle stavu v pixelovém UI s posuvníkem Před/Po.

**Architecture:** Server `nastroje/pamatky_server.mjs` zůstává jeden proces na 127.0.0.1; logiku dostanou dva čisté
moduly (`pamatky_stav.mjs` odvodí stav ze souborů, `pamatky_fronta.mjs` pouští kroky přes `child_process.spawn`).
Párování adresy na budovu je v Pythonu (`sestav.py --adresa`). Stránka `nastroje/pamatky.html` je přepsaná, polluje
`/stav.json` po 2 s.

**Tech Stack:** Node (bez závislostí, `node:test` není potřeba – testy jako ostatní `tests/test-*.mjs` přes `assert`),
Python `unittest`, `claude` CLI 2.1.333.

**Spec:** `docs/superpowers/specs/2026-12-01-pamatky-dashboard-design.md`

## Global Constraints

- Server poslouchá jen `127.0.0.1`, kontrola Host/Origin jako dnes; každý POST jen `application/json`, slug přes `/^[a-z0-9-]{1,40}$/`.
- Procesy jen `spawn(cmd, [args], {cwd: ROOT})`, nikdy shell; adresa jde jako jeden argument.
- `rozhodnuti.json` zapisuje jen endpoint `/rozhodnuti` (klik uživatele); fronta ho jen čte.
- Agent: `--allowedTools` jen `Read,Glob,Grep,Edit(pamatky/<slug>.js),Write(pamatky/<slug>.js),Write(podklady-soukrome/pamatky/<slug>/**),Bash(node pamatky/nahled.mjs <slug>)`, `--permission-mode acceptEdits`, `--agent modelar`, `--output-format stream-json --verbose`.
- Fronta je po startu serveru pozastavená. Souběh modelu `IZO_MODELARU` (výchozí 1, max 3), ostatní kroky po jednom.
- Zápisy JSON atomicky (`.tmp` + `rename`).
- Data města (`pamatky/<slug>.*`, `podklady-soukrome/`) se necommitují; commituje se jen kód, testy, návody.
- Vzhled: proměnné a písma z `web/css/00-zaklad-panel.css` (`--panel #232d42`, `--edge #3a4762`, `--ink`, `--muted`, `--tile`, `--lamp`, `--display "Pixelify Sans"`, `--body "Atkinson Hyperlegible"`), ostré rohy, stín `4px 4px 0 rgba(0,0,0,.35)`.

## Review Focus

- Restart serveru uprostřed běhu: položka ve stavu `bezi` se po startu vrátí na `ceka` (ne věčně „běží“). Test v Task 3.
- `claude` chybí v PATH nebo skončí nenulovým kódem bez `.js` → stav `chyba` s posledními řádky výpisu, fronta pokračuje další stavbou. Test v Task 3.
- Adresa, která v `info_src.json` není (nebo je u dvou budov) → `sestav.py` skončí srozumitelnou chybou a nic nezaloží. Test v Task 1.
- Stejná stavba přidaná dvakrát / znovu zařazená, když už ve frontě je → jedna položka. Test v Task 3.
- Snímky starší než `.js` (model změněný mimo dashboard) → sekce „Model změněn, chybí snímky“ místo „Ke schválení“ se starými snímky. Test v Task 2.

---

### Task 1: `sestav.py --adresa`

**Files:**
- Modify: `pamatky/sestav.py` (funkce `novy`, parsování argumentů na konci)
- Test: `tests/test_pamatky_adresa.py`

**Interfaces:**
- Produces: `novy_z_adresy(adresa: str, nazev: str | None, skupina: str) -> str` (vrátí slug); CLI
  `.venv/bin/python pamatky/sestav.py --adresa "Staré Splavy 178" [--nazev "Pošta"] [--skupina "…"]`, poslední řádek
  výstupu `slug: <slug>`; pak sestaví rám jako `sestav(slug)`.

- [ ] **Step 1: Test** – v dočasném adresáři (`ROOT` přes `os.chdir` + monkeypatch `sestav.D`, `sestav.info`) s jedním
  `info_src.json` o dvou budovách (`addr: ["Náměstí 1"]`, `addr: ["Náměstí 2"]`):
  `test_adresa_zalozi`: `novy_z_adresy("Náměstí 1", None, "1. výběr")` → slug `"namesti-1"`, `pamatky/namesti-1.json` má
  `oids == [oid budovy]`, `nazev == "Náměstí 1"`, slug v `seznam.json`.
  `test_nazev_slug`: s `nazev="Stará pošta"` → slug `"stara-posta"`.
  `test_kolize`: druhé založení jiné budovy se stejným názvem → `"stara-posta-2"`; stejné budovy → `SystemExit` „už je“.
  `test_neznama`: `"Nikde 9"` → `SystemExit` se zprávou obsahující „nenalezena“, žádný soubor nevznikl.
- [ ] **Step 2:** `PYTHONUTF8=1 .venv/bin/python -m unittest tests.test_pamatky_adresa -v` → FAIL.
- [ ] **Step 3:** Implementace: projde `build/*/info_src.json` (glob, ne jen čtverec 0,0), najde budovy, kde `adresa in b['addr']`;
  více různých oid → chyba „adresa je u N budov“. Slug: `unicodedata` NFKD bez diakritiky, malá písmena, `[^a-z0-9]+` → `-`, max 40.
  `lat/lon` z budovy, `druh: "adresa"`, `oids: [oid]`. Volba `--adresa` vedle `--novy` v CLI.
- [ ] **Step 4:** Test PASS, `ruff check pamatky/sestav.py tests/test_pamatky_adresa.py` čistý.
- [ ] **Step 5:** Commit `Památky: založení stavby podle adresy (sestav.py --adresa)`.

### Task 2: Stav staveb ze souborů

**Files:**
- Create: `nastroje/pamatky_stav.mjs`
- Test: `tests/test-pamatky-stav.mjs`

**Interfaces:**
- Produces: `export function stavStavby({ slug, json, maJs, jsMtime, snimkyMtime, rozhodnuti, vMape, fronta })` →
  `{ sekce, stitek }`, kde `sekce ∈ 'fronta'|'chyba'|'predelat'|'schvalit'|'snimky'|'render'|'mapa'|'preskoceno'|'novy'`;
  `export function prehled(root)` → `{ mesto, stavby: [{slug, nazev, skupina, sekce, stitek, rozhodnuti, fronta, obrazky}], pocty: {sekce: n} }`
  (čte `pamatky/seznam.json`, `<slug>.json`, `schvalene.json`, `podklady-soukrome/pamatky/{rozhodnuti,fronta}.json`, mtime `<slug>.js` a `img/<slug>_po.jpg`).

- [ ] **Step 1: Test** `stavStavby` tabulkou (každý řádek jedna aserce):
  `json.preskocit` → `preskoceno`; fronta `{stav:'ceka'|'bezi'}` → `fronta` (přednost před vším kromě přeskočení);
  fronta `{stav:'chyba'}` → `chyba`; rozhodnutí `predelat` → `predelat`; `ok` + `vMape` → `mapa`; `ok` bez `vMape` → `render`;
  `maJs`, snímky novější, bez rozhodnutí nebo `pozdeji` → `schvalit`; `maJs`, `snimkyMtime < jsMtime` → `snimky`; bez `.js` → `novy`.
  `prehled` na dočasném adresáři se dvěma stavbami: `pocty` sedí a chybějící `fronta.json` nespadne.
- [ ] **Step 2:** `node tests/test-pamatky-stav.mjs` → FAIL.
- [ ] **Step 3:** Implementace (čisté funkce, `prehled` čte soubory synchronně; nečitelný JSON = prázdný).
- [ ] **Step 4:** Test PASS.
- [ ] **Step 5:** Commit `Památky: stav staveb pro dashboard`.

### Task 3: Fronta a průběh

**Files:**
- Create: `nastroje/pamatky_fronta.mjs`
- Test: `tests/test-pamatky-fronta.mjs`

**Interfaces:**
- Consumes: CLI z Task 1 (`--novy <slug>` / `--adresa`).
- Produces: `export class Fronta { constructor({ root, spawn = child_process.spawn, modelaru = 1, claude = process.env.IZO_CLAUDE || 'claude' }); pridej({ slug, adresa?, nazev?, poznamka? }) -> {slug?, chyba?}; zarad(slug, komentar?); spust(); pozastav(); zastav(slug); stav() -> {bezi: bool, polozky: [...]} }`.
  Položka `{ slug, stav: 'ceka'|'bezi'|'chyba'|'hotovo', krok, kroky: [{id, stav, od, do}], akci, posledni, poznamka, komentar, chyba }`.
  `export const KROKY = ['zalozeni','podklady','model','nahled','snimky']`.
  `export function popisUdalosti(evt) -> string|null` (stream-json řádek → „čte podklad.md“, „píše hotel-port.js“, „spouští náhled“).
- Kroky (příkazy): `podklady` = postupně `podklady_fotky.py`, `podklady_orto.py`, `podklady_laser.py`, `podklady_md.py` se `<slug>`
  (přeskočit, když existuje `podklady-soukrome/pamatky/<slug>/podklad.md`); `model` = `claude` (přeskočit jen při prvním
  zařazení, když `<slug>.js` existuje a není komentář); `nahled` = `node pamatky/nahled.mjs <slug>`; `snimky` = `node pamatky/pred_po.mjs <slug>`.
- Prompt modeláře: „Jsi modelář <jméno>. Stavba: <slug>. Postupuj podle pamatky/ZADANI_MODELARE.md, jen tahle jedna stavba, bez zámku ve frontě.“
  + `Poznámka uživatele: …` + u předělávky `Komentář uživatele k předchozí verzi: …` a obsah `podklady-soukrome/pamatky/<slug>/model.md`.
- Výpis: každý krok připisuje do `podklady-soukrome/pamatky/<slug>/beh.log` (přepsán při novém zařazení).
- Stav fronty v `podklady-soukrome/pamatky/fronta.json` (atomicky po každé změně).

- [ ] **Step 1: Testy** s falešným `spawn` (vrací EventEmitter se `stdout`, volitelně vypíše stream-json řádky, skončí kódem):
  `prochazi_kroky`: po `spust()` projde všech 5 kroků v pořadí, položka `hotovo`, falešný model vytvoří `pamatky/<slug>.js`.
  `pozastavena_po_startu`: nový `Fronta` s položkou `ceka` nespustí nic, dokud není `spust()`.
  `restart`: `fronta.json` s položkou `bezi` → po konstrukci `ceka`.
  `chyba_bez_js`: model skončí 0 bez `.js` → `chyba`, `chyba` obsahuje „nevznikl“; další položka pokračuje.
  `claude_chybi`: spawn vyhodí `error` ENOENT → `chyba` „claude není nainstalovaný“.
  `duplicita`: `pridej({slug})` dvakrát → jedna položka.
  `souběh`: `modelaru: 1`, dvě položky → dva modely nikdy neběží současně.
  `zastav`: `zastav(slug)` zavolá `kill()` na procesu, položka `chyba` „zastaveno“.
  `prubeh`: stream-json `{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Write","input":{"file_path":".../pamatky/x.js"}}]}}` → `akci` 1, `posledni == "píše x.js"`.
  `argumenty`: spawn modelu dostal `--allowedTools` přesně podle Global Constraints a žádné `shell: true`.
- [ ] **Step 2:** `node tests/test-pamatky-fronta.mjs` → FAIL.
- [ ] **Step 3:** Implementace.
- [ ] **Step 4:** Test PASS.
- [ ] **Step 5:** Commit `Památky: fronta modelování s průběhem`.

### Task 4: Server – nové endpointy

**Files:**
- Modify: `nastroje/pamatky_server.mjs`
- Test: `tests/test-pamatky-server.mjs`

**Interfaces:**
- Consumes: `prehled(root)` (Task 2), `Fronta` (Task 3).
- Produces (HTTP): `GET /stav.json` → `{...prehled, fronta: fronta.stav()}`; `GET /adresy.json` → `[[adresa, ctverec]]` z `site/search.json`
  (jen položky s indexem budovy); `GET /kandidati.json` → nevybraní kandidáti `{slug, nazev, adresa, druh}` v pořadí souboru;
  `GET /log/<slug>` → posledních 200 řádků `beh.log` (text); `POST /pridat {slug}|{adresa, nazev?, poznamka?}`;
  `POST /fronta {akce: 'spust'|'pozastav'}`; `POST /zarad {slug, komentar?}`; `POST /zastav {slug}`.
  `POST /rozhodnuti` se stavem `predelat` a komentářem stavbu rovnou zařadí (`fronta.zarad(slug, komentar)`).
  Kořen přepsatelný `IZO_ROOT` (kvůli testu), port `PORT`.

- [ ] **Step 1: Test** – spustí server (`IZO_ROOT` = dočasný adresář, `PORT` volný, `IZO_CLAUDE=/bin/false` jako příkaz modelu):
  `GET /stav.json` 200 a má `pocty`; `POST /pridat` s `content-type: text/plain` → 415; s cizím `Origin` → 403;
  `POST /zarad {slug:"../x"}` → 400; `GET /log/neexistuje` → 404; `POST /fronta {akce:'spust'}` → `stav.fronta.bezi === true`.
- [ ] **Step 2:** `node tests/test-pamatky-server.mjs` → FAIL.
- [ ] **Step 3:** Implementace (sdílená funkce na čtení JSON těla, limit 1e5 B, jako dnešní `/rozhodnuti`).
- [ ] **Step 4:** Test PASS + `./tests/run.sh` celé → `testy OK`.
- [ ] **Step 5:** Commit `Památky: dashboard přidává stavby a řídí frontu`.

### Task 5: Pixelové UI

**Files:**
- Modify (přepis): `nastroje/pamatky.html`

**Interfaces:**
- Consumes: endpointy z Task 4, obrázky `img/<slug>_{pred,po,jz,jv,sz,sv}.jpg`.

- [ ] **Step 1:** Horní lišta: název + dlaždice počtů po sekcích (klik = skok na sekci), pole Přidat stavbu
  (`<input list>` nad `/adresy.json` + výběr z `/kandidati.json`, poznámka, tlačítko), přepínač Spustit/Pozastavit frontu a ukazatel „x z y“.
- [ ] **Step 2:** Sekce v pořadí Ve frontě, Ke schválení, Chyba, Předělat, Model změněn – chybí snímky, Schváleno – čeká na render
  (s textem `pamatky/render_mapa.sh`), V mapě (sbalené `<details>`), Nové, Přeskočené (sbalené); hledání podle názvu.
- [ ] **Step 3:** Karta ve frontě: řada 5 kroků (✓ / běží s pixelovým pruhem / čeká), čas kroku, „N akcí · poslední činnost“, Zastavit, Výpis (`/log`, obnovuje se).
- [ ] **Step 4:** Před/Po posuvník podle `doplnky/tehdy/tehdy.js` (dva obrázky přes sebe, `--p` přes `<input type=range>`, tažení,
  šipky, mezerník přepne 0/100 %) v kartě i ve velkém náhledu; pod ním 4 pohledy, fotky, poznámky; akce Schválit / Předělat (komentář povinný) / Později.
- [ ] **Step 5:** Ověření v prohlížeči (`npm run pamatky`, http://127.0.0.1:8792): screenshot přehledu, posuvník, přidání
  adresy (bez spuštění fronty), šířka 390 px bez vodorovného scrollu. Konzole bez chyb.
- [ ] **Step 6:** Commit `Památky: nový dashboard s přehledem stavů, frontou a posuvníkem před/po`.

### Task 6: Návody a ostrý průchod

**Files:**
- Modify: `pamatky/README.md` (krok 6 Dashboard), `CLAUDE.md` (odrážka Vlastní modely památek: dashboard umí přidat stavbu a frontu)

- [ ] **Step 1:** Doplnit návody (2–4 řádky každý, bez dat města).
- [ ] **Step 2:** Ostrý průchod jedné malé stavby (zeptat se uživatele, kterou; spotřebuje limit): přidat v UI, Spustit,
  sledovat průběh až po snímky, ověřit, že `git status` neukazuje změny mimo `pamatky/<slug>.*` a `podklady-soukrome/`.
- [ ] **Step 3:** `./tests/run.sh` a `ruff check .` zelené, commit `Památky: návod k dashboardu`.
