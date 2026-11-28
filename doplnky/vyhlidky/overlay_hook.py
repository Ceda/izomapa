"""Vyhlídky (doplněk): z assets/doplnky/vyhlidky.json (nastroje/vyhlidky.py) předá prohlížeči body ve čtvercích mapy
jako {"b": [[ix, iy, lat, lon, typ, název, výška, popis, pitná]]}; ix, iy = poloha v obrázku na terénu."""
from __future__ import annotations

import json
from typing import Any

TYPY = {'vyhlidka', 'studanka', 'voda', 'studna', 'lavicka'}


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if not isinstance(raw, list):
        return False
    cam = ctx['cam']
    grounds, half = cam.get('grounds') or [], cam.get('half') or 0
    out = []
    for r in raw:
        try:                                             # ručně upravený soubor nesmí shodit sdílený overlay.py
            if not isinstance(r, list) or len(r) < 4 or not isinstance(r[2], str) or r[2] not in TYPY:
                continue
            lat, lon = float(r[0]), float(r[1])
        except (TypeError, ValueError):
            continue
        x, y = (lon - cam['lon0']) * cam['kx'], (lat - cam['lat0']) * cam['ky']
        if not any(abs(x - g['cx']) <= half and abs(y - g['cy']) <= half for g in grounds):
            continue                                     # mimo čtverce mapy (stažené jsou i s okrajem)
        ix, iy = ctx['project_xy'](lat, lon)
        out.append([round(ix, 1), round(iy, 1), lat, lon, r[2], str(r[3])[:80]] + [(r + [None] * 7)[k] for k in (4, 5, 6)])
    return {'b': out} if out else False
