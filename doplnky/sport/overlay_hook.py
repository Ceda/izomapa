"""Sport (doplněk): hřiště z klíče sport ve scénách čtverců (prep.py: [cx, cy, natočení, délka, šířka, druh] v m čtverce)
pošle prohlížeči ve světových metrech, volitelně se 7. polem = dresy místního klubu (`kluby` v konfiguraci). Každé hřiště je jen ve scéně čtverce, ve kterém leží jeho střed."""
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
    for k in raw.get('kluby') or []:                     # dresy místního klubu: hřiště se středem do r m od bodu q [lat, lon]
        kx, ky = (float(v) for v in geo.to_local(k['q'][1], k['q'][0]))
        for h in hriste:
            if len(h) == 6 and h[5] in ('fotbal', 'maly_fotbal') and (h[0] - kx) ** 2 + (h[1] - ky) ** 2 < k.get('r', 100) ** 2:
                h.append(k['dresy'])
    if not hriste:
        return False
    return {'hriste': hriste, 'max': int(raw.get('max_hracu', 160))}
