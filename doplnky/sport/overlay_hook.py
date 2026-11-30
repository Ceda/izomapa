"""Sport (doplněk): hřiště z klíče sport ve scénách čtverců (prep.py: [cx, cy, natočení, délka, šířka, druh] v m čtverce)
pošle prohlížeči ve světových metrech, volitelně se 7. polem = dresy místního klubu (`kluby` v konfiguraci). Každé hřiště je jen ve scéně čtverce, ve kterém leží jeho střed."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def stromy_u_hrist(hriste: list, sceny: dict, chunk_center, half: float, okraj: float = 30.0) -> list[list]:
    """Stromy ze scén na hřištích a do `okraj` m od nich, [x, y, z, výška, jehličnan, druh] ve světě: data čtverců mají jen
    stromy u cest, bez nich by hráči běhali přes koruny (prohlížeč je přidá přes api.addTrees)."""
    import shapely
    from shapely import affinity
    oblast = shapely.union_all([affinity.rotate(shapely.box(x - L / 2, y - W / 2, x + L / 2, y + W / 2), a, origin=(x, y), use_radians=True).buffer(okraj)
                                for x, y, a, L, W, *_ in hriste])
    shapely.prepare(oblast)
    out = []
    for c, sc in sceny.items():
        ox, oy = chunk_center(c)
        for t in sc.get('trees') or []:
            if (len(t) > 5 and t[5] == 2) or abs(t[0]) > half or abs(t[1]) > half:   # jako v overlay.py: bez druhu 2 a bez pásu sousedů
                continue
            if oblast.contains(shapely.Point(t[0] + ox, t[1] + oy)):
                out.append([round(t[0] + ox, 2), round(t[1] + oy, 2), round(t[2], 1), t[3], t[4], t[5] if len(t) > 5 else 0])
    return out


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    hriste, sceny = [], {}
    for c in geo.CHUNKS:
        sf = Path(geo.chunk_dir(c), 'scene.json')
        if not sf.is_file():
            continue
        ox, oy = geo.chunk_center(c)
        sceny[c] = sc = json.loads(sf.read_text(encoding='utf-8'))
        for x, y, a, L, W, druh in sc.get('sport') or []:
            hriste.append([round(x + ox, 1), round(y + oy, 1), round(a, 3), L, W, druh])
    for k in raw.get('kluby') or []:                     # dresy místního klubu: hřiště se středem do r m od bodu q [lat, lon]
        kx, ky = (float(v) for v in geo.to_local(k['q'][1], k['q'][0]))
        for h in hriste:
            if len(h) == 6 and h[5] in ('fotbal', 'maly_fotbal') and (h[0] - kx) ** 2 + (h[1] - ky) ** 2 < k.get('r', 100) ** 2:
                h.append(k['dresy'])
    if not hriste:
        return False
    stromy = stromy_u_hrist(hriste, sceny, geo.chunk_center, geo.HALF)
    return {'hriste': hriste, 'stromy': stromy, 'max': int(raw.get('max_hracu', 160))}
