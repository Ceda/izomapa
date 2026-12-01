# zivi_hraci

Klient živých hráčů: ostatní na téže mapě vidí, kdo hraje minihru. Server a nasazení: `zavody/README.md`.
Knihovnu zapíná doplněk `doplnky/zivi_hraci` (soubor `assets/doplnky/zivi_hraci.json`, volitelně `{"url": …}`);
hry ji na manifest nepotřebují, berou ji volitelně: `api.getLib('zivi_hraci')?.…`, bez ní běží sólo.

- Připojí se až po prvním otevření nabídky 🎮 (událost `izo-minihry-menu` z `knihovny/minihra`). Když se spojení
  nikdy neotevře (server není, 404), do konce návštěvy se už neptá. Po výpadku zkusí znovu za 2, 4, 8 … 60 s,
  nejvýš 6×. Po 60 s ve skryté záložce se odpojí, po návratu připojí.
- `posli({hra, x, y, smer, v, extra})` volej každý snímek; odejde jen při změně kurzu o víc než ~10°, rychlosti
  o víc než 20 % nebo `extra`, nejdřív po 1 s, jinak po 5 s (v režimu `pomaleji` 2×). Ostatní pohyb dopočítají
  rovně po kurzu (nejvýš 12 s), skok při nové zprávě dozní za ~0,5 s.
- `konec()` při konci hry a novém startu (ostatním zmizí, skok na start server nebere za podvod).
- `registrujKresleni(hraId, fn)`: `fn(ctx, view, h)` nakreslí cizího hráče (`h.x`, `h.y` dopočtené, `smer`, `v`,
  `extra`, `nick`) a vrátí výšku v m, nad kterou se napíše jméno, nebo `false` = tady ho nekreslit (ani jméno). Bez ní se kreslí kolečko s ikonou hry.
- Cizí hráč je vidět jen ve hře, kterou jde hrát i v pohledu diváka (`dostupna` hry z knihovny `minihra`: období, denní doba, počasí).
- Kreslí jen když někdo cizí hraje (jinak vrstva `onFrame` vůbec není), jen na obrazovce a ne v moc oddálené mapě.
- V nabídce 🎮 u hry „🟢 Hrají N: [jméno] …“, klik na jméno zavře nabídku a posune mapu k hráči.
