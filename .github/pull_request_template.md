## Co a proč

<!-- Co se mění a proč. Jedno téma na PR, bez dat a úprav města (navody/review.md). -->

## Jak je to ověřené

- [ ] `./tests/run.sh` a `ruff check .` prošly
- [ ] změna `prep.py`: `scene.json` postaveného čtverce před a po (`cmp`), případně proč se mění
- [ ] změna `render.html`: znamená nový render celé mapy u všech uživatelů

## Výkon prohlížeče

<!-- Vyplň, když se mění web/js/ nebo doplnky/*/*.js, jinak smaž. Měřeno na main + této větvi, na posledním commitu:
     node nastroje/vykon.mjs "místo=lat,lon,km" …            (s doplňkem)
     node nastroje/vykon.mjs "místo=lat,lon,km" … bez=<id>   (bez něj; podle potřeby i noc a posun)
     Rozpočet: nejvýš +2 ms JS na snímek při 4× zpomaleném CPU (navody/review.md, bod 7). -->

| místo (mapa, lat,lon,km) | bez změny | se změnou |
|---|---|---|
| | ms | ms |

## Co ověřené není

<!-- Prohlížeče, zařízení, města nebo případy, které jsi nezkoušel. -->
