"""Sport (doplněk): hřiště z klíče sport ve scénách čtverců (prep.py: [cx, cy, natočení, délka, šířka, druh] v m čtverce)
pošle prohlížeči ve světových metrech. Každé hřiště je jen ve scéně čtverce, ve kterém leží jeho střed."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    hriste = []
    for c in geo.CHUNKS:
        sf = Path(geo.chunk_dir(c), 'scene.json')
        if not sf.is_file():
            continue
        ox, oy = geo.chunk_center(c)
        for x, y, a, L, W, druh in json.loads(sf.read_text(encoding='utf-8')).get('sport') or []:
            hriste.append([round(x + ox, 1), round(y + oy, 1), round(a, 3), L, W, druh])
    if not hriste:
        return False
    return {'hriste': hriste, 'max': int(raw.get('max_hracu', 160))}
