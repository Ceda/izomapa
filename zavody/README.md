# Živí hráči: server

Kdo na mapě hraje minihru (zatím Lední jachta), je vidět ostatním návštěvníkům téže mapy: jejich jachta se jménem
jede po jezeře a v nabídce 🎮 je u hry „Hrají N“ (klik ukáže hráče na mapě). Server je Cloudflare Worker s jedním
Durable Objectem (SQLite) na mapu a WebSockety v režimu hibernace: diváci a hráči bez pohybu nic nestojí.

Bez serveru se nic nemění: prohlížeč se po prvním nepovedeném spojení přestane ptát a hry běží sólo.

## Co server dělá a nedělá

- Přeposílá stav hráčů (poloha, kurz, rychlost, malé `extra`) ostatním na téže mapě. Nic neukládá kromě denního
  počítadla spotřeby. Žádné IP, účty ani přezdívky na disku.
- Přezdívka je ta z žebříčku miniher (`izomapa-jmeno` v prohlížeči), nejvýš 16 znaků, sprostá → „Hráč N“
  (`knihovny/profanity`).
- Kontroluje čísla (rozsah, zaokrouhlení), zahodí nemožný skok (rychleji než 60 m/s), limit zpráv ~1/s s malou
  dávkou, nejvýš 20 hráčů na mapu (další se dívají), nejvýš 200 spojení.
- Připojit se smí jen stránka z adresy v `POVOLENE_ORIGINY`; host té adresy je zároveň jméno objektu mapy.
- Denní pojistka (`DENNI_POZADAVKY`, `DENNI_GBS`, reset 00:00 UTC jako u Cloudflare): od 70 % klienti posílají
  dvakrát řidčeji, od 90 % jen sólo (v nabídce poznámka). Je to odhad jednoho objektu, ne měření účtu: když na
  účtu běží i jiné workery nebo mapy, nastav limity nižší.

Na plánu Workers Free (bez platby) se při vyčerpání limitu nic neúčtuje, jen požadavky do půlnoci UTC selžou.
Orientačně: hráč jachty pošle ~1 zprávu za s, ceník počítá 20 příchozích zpráv WebSocketu jako 1 požadavek.

## Nasazení (dělá uživatel sám)

1. Účet Cloudflare a `npx wrangler login` (jednou).
2. `cp zavody/wrangler.example.jsonc zavody/wrangler.jsonc` (je v `.gitignore`) a uprav `name` a `POVOLENE_ORIGINY`
   (adresa mapy, např. `https://moje-mesto.cz`; pro zkoušení lokálně i `http://localhost:8000`).
3. `npx wrangler deploy -c zavody/wrangler.jsonc`. Vypíše adresu workeru, např. `https://moje-mesto-hraci.<účet>.workers.dev`.
4. Prohlížeči řekni, kde server je, jednou z cest:
   - **Vlastní adresa:** `assets/doplnky/zivi_hraci.json` = `{"url": "wss://moje-mesto-hraci.<účet>.workers.dev"}`
     (ukázka `priklady/zivi_hraci.sample.json`). Nejjednodušší, funguje s jakýmkoli hostingem mapy.
   - **Stejná doména na Cloudflare:** v `wrangler.jsonc` odkomentuj `routes` (`moje-mesto.cz/api/hraci`)
     a v `assets/doplnky/zivi_hraci.json` stačí `{}` (výchozí `api/hraci` vedle mapy).
   - **Cloudflare Pages:** `functions/api/hraci.js` předá spojení workeru přes service binding `HRACI`
     (Pages → Settings → Bindings → Service binding, proměnná `HRACI`, služba = název workeru). Pozor: předání
     WebSocketu přes service binding z Pages Function není v dokumentaci Cloudflare výslovně potvrzené a nebylo
     vyzkoušené; když nepojede, použij vlastní adresu nebo `routes`.
   - **Worker z `hlaseni/`:** cestu `/api/hraci` předá stejně přes binding `HRACI` (`services` v jeho wrangler.jsonc);
     stejně jako u Pages nevyzkoušené.
5. `.venv/bin/python overlay.py` (zapne doplněk `zivi_hraci`), `build_html.py` a nasazení mapy.

## Zkouška lokálně

```sh
cp zavody/wrangler.example.jsonc zavody/wrangler.jsonc     # v POVOLENE_ORIGINY nech http://localhost:8000
npx wrangler dev -c zavody/wrangler.jsonc --port 8799       # bez přihlášení, nic nenasadí
node zavody/zkouska.mjs                                     # dva klienti se vidí, limity, ~20 s
```

V mapě (`npm run nahled`) pak `assets/doplnky/zivi_hraci.json` = `{"url": "ws://127.0.0.1:8799"}`, `overlay.py`,
a otevři mapu ve dvou oknech.

## Protokol

JSON přes WebSocket. Klient → server: `{t:'hello', nick}`, `{t:'stav', hra, x, y, smer, v, extra}` (svět v m, kurz
v rad, m/s; `extra` do 120 znaků), `{t:'konec'}` (konec hry nebo nový start). Server → klient: `{t:'vitej', id, nick,
rezim, hraci:[…, a = stáří v ms]}`, `{t:'stav', id, nick, …}`, `{t:'odchod', id}`, `{t:'limit', rezim?, duvod?}`.
Logika bez Cloudflare API je v `logika.js` (testy `tests/test-zivi-hraci.mjs`), klient v `knihovny/zivi_hraci/`.

## Hry pro AI agenty

Stejný worker umí minihry i pro AI agenty (jako vylez.to): agent otevírá obyčejné odkazy a dostane prostý text s popisem
a seznamem **CO DÁL** (celé adresy dalších tahů). Lidé, kteří mapu právě prohlížejí, ho vidí jako živého hráče „🤖 jméno“.

- Vstup: `https://<worker>/agent/<host mapy>/` (host = jedna z `POVOLENE_ORIGINY`), např. `/agent/moje-mesto.cz/rybareni/start/Kapitan`.
- Trénink mimo sezónu: `/agent/<host>/<hra>/leto|jaro|podzim|zima[/<jmeno>]` pustí hru s hodinami posunutými na 15. den období ve 12:00 (rozcestník ho nabídne u hry, která teď nejde). Agent pošle divákům období (`sez`) a prohlížeč ho ukáže jen tomu, kdo má přepnuté stejné. Výstup s `Accept: text/html` je stejný text jako HTML s odkazy `<a href>` (nástroj ChatGPT sleduje jen ty).
  Na adrese mapy: na Cloudflare Pages stačí service binding `HRACI` (jako u živých hráčů výše), `functions/agent/[[path]].js` předá `/agent/…` workeru
  a `agenti` v `zivi_hraci.json` je pak `https://moje-mesto.cz/agent/moje-mesto.cz/`; s vlastní doménou workeru jde i route `moje-mesto.cz/agent/*`.
- Hry jsou v `zavody/hry/<id>.js` (`rybareni`, `penalty`, `lov_lochnesky`, `plavcik`, `najdi_postavu` = postava z `najdi_to`, potřebuje `ll` míst z jeho hooku, `ledni_jachta`, `plachetnice`, `bruslar`, `rizeni_lodi`, `let_kluzakem`, `seskok`, `rizeni_vlacku`; mimo období nebo v noci rozcestník napíše „teď ne“): tahová verze minihry nad její logikou. `zavody/sestav-hry.mjs` při stavbě
  (`build.command` ve `wrangler.jsonc`) vyřízne z `doplnky/<id>/<id>.js` oddíl `// ---- logika` do `zavody/hry/_gen/`
  (Workers nedovolí `new Function`), takže pravidla jsou stejná jako u lidí. Data mapy (`overlay.json`, název z `manifest.webmanifest`)
  si worker stáhne z adresy mapy.
- Odkaz nese číslo tahu: opakovaný nebo starý odkaz tah znovu neprovede, jen vrátí aktuální stav (fetch nástroje cachují a opakují).
- Sezení jsou v úložišti objektu mapy. Alarm každých 15 s obnoví agenty u diváků; po 5 min bez tahu agent z mapy zmizí,
  po 30 min se sezení smaže. Nejvýš 8 agentů naráz (v rámci 20 hráčů), jeden tah za sekundu, každý odkaz i alarm se počítá
  do denního rozpočtu a v režimu `jen_solo` nové hry nezačnou.
- `llms.txt` a tlačítko 🤖 Pro agenty: v `assets/doplnky/zivi_hraci.json` vyplň `agenti` (adresa výše) a `overlay.py` zapíše `site/llms.txt` s odkazem na hry; v liště mapy přibude 🤖 s návodem a zadáním pro agenta ke zkopírování.
- Zkouška: `npx wrangler dev -c zavody/wrangler.jsonc --port 8799`, náhled mapy na 127.0.0.1:8000 v `POVOLENE_ORIGINY`, pak
  `curl http://127.0.0.1:8799/agent/127.0.0.1:8000/` a odkazy z odpovědí. Logika bez Cloudflare: `node tests/test-agent-hry.mjs`.
