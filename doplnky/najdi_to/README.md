# Doplněk „Najdeš to?“ (`najdi_to`)

Interaktivní hledací hra nad izometrickou mapou města. Funguje v režimu čistě v prohlížeči (`client`) i s anti-cheat serverovým ověřováním přes bezstavové HMAC tickety (`server`), s povinnou přezdívkou po každém levelu, automatickým zápisem do TOP 10 žebříčku pro každou úroveň i celkově, kontrolou 1 soutěžního pokusu a filtrací sprostých slov.

Doplněk využívá sdílené knihovny z `knihovny/` (`profanity` a `server_client`), které si vyžádá v `manifest.json` přes `"libs": ["profanity", "server_client"]`, a vykresluje nalezené body jak do DOM vrstvy doplňku, tak pulzující animací do plátna mapy přes `Izomapa.onFrame`.

## Rychlé zapnutí

1. Zkopírujte `doplnky/najdi_to/priklady/najdi_to.json` do `assets/doplnky/najdi_to.json` (podporován je i zpětně kompatibilní `assets/najdi_to.json`) a upravte úrovně a otázky pro vaše město.
2. Pro výchozí `client` režim není potřeba nic dalšího (`plugins.py` doplněk automaticky aktivuje podle `assets/doplnky/najdi_to.json`).
3. Pro `server` režim vytvořte `assets/doplnky.json`:

```json
{
  "najdi_to": {
    "enabled": true,
    "mode": "server",
    "profanity_filter": true,
    "one_attempt_only": true,
    "server_url": "api/najdi_to.php",
    "private": {
      "server_data_out": "site_server/server_data/najdi_to.targets.json"
    }
  }
}
```

## Nasazení serveru (`server` režim)

- Spusťte `python overlay.py`:
  - Do veřejného `site/overlay.json` se zapíší pouze názvy úrovní a texty otázek (žádné souřadnice ani odpovědi, klíč `"private"` se do `site/overlay.json` nikdy nepropíše).
  - Tajné souřadnice cílů se uloží do `site_server/server_data/najdi_to.targets.json` (mimo veřejný `site/`, včetně `.htaccess`).
  - PHP adaptér `doplnky/najdi_to/server/php/najdi_to.php` se automaticky zkopíruje do `site/api/najdi_to.php`.
- Při prvním požadavku si `najdi_to.php` automaticky vygeneruje tajný HMAC klíč do `site_server/server_data/najdi_to.secret` a SQLite databázi `site_server/server_data/najdi_to.sqlite` (příp. JSON fallback), takže funguje ihned po nahrání `site/` a `site_server/` na PHP hosting. Volitelně lze vytvořit vlastní `site/api/config.php` podle `config.sample.php` (pro vlastní `secret_key`, `admin_key` pro `?audit=1` nebo jiné cesty).
- **Za Cloudflare nebo reverse proxy** nastavte v `site/api/config.php` `'trust_proxy' => true` (proxy musí hlavičku `X-Forwarded-For` přepisovat, ne jen připojovat; bere se první adresa), jinak server uvidí všechny hráče pod adresou proxy a kontrola 1 soutěžního pokusu je po prvním hráči zablokuje všechny. Bez proxy nechte `false` (výchozí): hlavičky `CF-Connecting-IP` a `X-Forwarded-For` si hráč může podvrhnout a hrát znovu. Audit `?audit=1` pouští bez `admin_key` žádosti z 127.0.0.1; za reverse proxy na stejném stroji tak přichází z 127.0.0.1 každý a audit je veřejný, proto tam `?audit` v proxy zakažte.

## Kešky (hádanka, oblast, nápověda, multi‑keš)

Úroveň s keškami je obyčejná úroveň (`levels`), otázka má navíc nepovinné klíče (ukázka v `priklady/najdi_to.json`, úrovně 3 a 4):

- `hadanka`: úkol, ukáže se v panelu u aktivní otázky; `text` zůstává jako krátký název v seznamu,
- `oblast` [lat, lon, poloměr m]: přerušovaný kruh na mapě. Keš má ležet uvnitř, ne uprostřed; kruh zadávejte ručně, hook ho schválně nepočítá z polohy keše (v režimu `server` by ji prozradil). Neplatná oblast se přeskočí,
- `napoveda`: tlačítko 💡 Nápověda se odemkne 60 s poté, co se otázka stala aktivní (v obou režimech stejně, odpočet začíná znovu u každé otázky),
- úroveň s `"multi": true` jde v pevném pořadí (client, Python i PHP server), další keše jsou zamčené a `answer` nese indicii k dalšímu místu (dialog po nálezu má nadpis „Indicie k dalšímu místu“).

Ukazatel ❄ Zima (> 300 m) / 🌤 Vlažno / 🔥 Přihořívá (< 100 m) / 🔥🔥 Hoří (< 30 m) podle vzdálenosti středu pohledu od keše je jen v režimu `client` a u otázky s `oblast`; v režimu `server` prohlížeč polohu keše nezná. Při oddálení na přehled se schová. Polohy kešek ověřte na ortofotu ČÚZK.

## Najdi postavu (týdenní kolo)

Volitelný klíč `postava` v `assets/doplnky/najdi_to.json` (jde i bez `levels`, ukázka `priklady/najdi_macha.json`): pixelová postava se každý týden (od pondělí podle pražského data, všichni vidí totéž) schová na dalším místě ze seznamu, dokola. Kreslí se jen zblízka jako chodci (bod 10 cm), a když je přiblížený pohled u ní, ukáže se zelená lišta s nápovědou místa. Klik na postavu = nález (pamatuje si prohlížeč, žebříček ani server se nepoužívají). Tlačítko v liště ukáže úvod a nápovědu týdne.

- `nazev` (4. pád: „Najdi Máchu“), `uvod`, `ikona`,
- `sprite`: řádky znaků, jeden znak = bod 10 cm, `.` průhledný, nohy na posledním řádku; `barvy` {znak: barva},
- `mista` [{`lat`, `lon`, `napoveda`, volitelně `text` po nalezení}]: místo na volné zemi (postava se kreslí bez zákrytu, v domě by stála na střeše), ověř na ortofotu ČÚZK.

Polohy postavy jsou v `site/overlay.json` vždy veřejné (prohlížeč ji musí nakreslit), i v režimu `server`.
