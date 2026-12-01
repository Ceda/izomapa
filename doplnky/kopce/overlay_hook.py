"""Kopce (doplněk): z assets/doplnky/kopce.json (nastroje/kopce.py) předá prohlížeči vrcholy ve čtvercích mapy
jako {"k": [[ix, iy, lat, lon, název, výška, wikidata, text]]}, vyšší dřív; ix, iy = poloha v obrázku na terénu."""
from __future__ import annotations

import json
import re
from typing import Any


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
    for k in raw:
        try:                                             # ručně upravený soubor nesmí shodit sdílený overlay.py
            if not isinstance(k, dict) or k.get('skryt') or not str(k.get('nazev') or '').strip():
                continue
            lat, lon = float(k['lat']), float(k['lon'])
            v = round(float(k['vyska'])) if k.get('vyska') is not None else None
        except (KeyError, TypeError, ValueError):
            continue
        x, y = (lon - cam['lon0']) * cam['kx'], (lat - cam['lat0']) * cam['ky']
        if not any(abs(x - g['cx']) <= half and abs(y - g['cy']) <= half for g in grounds):
            continue                                     # mimo čtverce mapy: prohlížeč tam nezná terén
        w = k.get('wikidata') if isinstance(k.get('wikidata'), str) and re.fullmatch(r'Q\d+', k['wikidata']) else None
        ix, iy = ctx['project_xy'](lat, lon)
        out.append([round(ix, 1), round(iy, 1), lat, lon, str(k['nazev']).strip()[:80], v, w, str(k.get('text') or '')[:600] or None])
    out.sort(key=lambda r: -(r[5] or 0))
    return {'k': out} if out else False
