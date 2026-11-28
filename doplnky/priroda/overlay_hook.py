"""Příroda (doplněk): z assets/doplnky/priroda.json (nastroje/priroda.py, data AOPK ČR) předá prohlížeči chráněná území
(hranice a plochy v pixelech mapy, místo popisku) a památné stromy (bod v pixelech mapy i v metrech pro zakrytí)."""
from __future__ import annotations

import json
from typing import Any, Callable

KATEGORIE = {
    'NP': 'Národní park', 'CHKO': 'Chráněná krajinná oblast', 'NPR': 'Národní přírodní rezervace', 'PR': 'Přírodní rezervace',
    'NPP': 'Národní přírodní památka', 'PP': 'Přírodní památka', 'PO': 'Ptačí oblast (Natura 2000)',
    'EVL': 'Evropsky významná lokalita (Natura 2000)',
}


def postav(raw: dict[str, Any], project_xy: Callable, to_local: Callable, to_lonlat: Callable, mapa: Any = None) -> dict[str, Any]:
    """project_xy(lat, lon) -> pixely mapy na terénu, to_local(lon, lat) -> metry, to_lonlat(x, y) -> (lon, lat); mapa = obdélník mapy v metrech (shapely)"""
    import shapely
    from shapely.geometry import LineString, Polygon

    px = lambda r: [[round(float(v), 1) for v in project_xy(q[0], q[1])] for q in r]
    m = lambda r: [tuple(float(v) for v in to_local(q[1], q[0])) for q in r]
    uzemi = []
    for u in raw.get('uzemi') or []:
        polys = [p for p in u.get('q') or [] if p and len(p[0]) >= 3]
        if not polys or not u.get('nazev'):
            continue
        g = shapely.make_valid(shapely.union_all([Polygon(m(p[0]), [m(r) for r in p[1:] if len(r) >= 3]) for p in polys]))
        hr = [l for l in u.get('hranice') or [] if len(l) >= 2]
        velke = mapa is not None and g.area > 0.5 * mapa.area
        # popisek: u malého území uvnitř, u velkého (pokrývá většinu mapy) u viditelné hranice, jinak žádný
        if velke:
            pas = g.intersection(shapely.union_all([LineString(m(l)) for l in hr]).buffer(150)) if hr else None
            lbl = pas.representative_point() if pas is not None and not pas.is_empty else None
        else:
            lbl = g.representative_point()
        x0, y0, x1, y1 = g.bounds
        uzemi.append({
            'n': u['nazev'], 'kat': u.get('kat'), 'katn': KATEGORIE.get(u.get('kat'), u.get('kat')), 'ha': u.get('ha'),
            'kod': u.get('kod'), 'url': u['url'] if str(u.get('url') or '').startswith('https://') else None,
            'q': [[px(r) for r in p] for p in polys], 'hr': [px(l) for l in hr],
            'bb': [round(x0), round(y0), round(x1), round(y1)], 'a': round(g.area),
            'lbl': px([to_lonlat(lbl.x, lbl.y)[::-1]])[0] if lbl is not None else None,
        })
    uzemi.sort(key=lambda u: u['a'])                     # menší dřív: popisek má přednost, při kliku je to hlavní území
    stromy = []
    for s in raw.get('stromy') or []:
        if not s.get('nazev') or len(s.get('q') or []) != 2:
            continue
        lat, lon = s['q']
        x, y = to_local(lon, lat)
        stromy.append({'n': s['nazev'], 'druh': s.get('druh'), 'obvod': s.get('obvod'), 'pocet': s.get('pocet'),
                       'url': s['url'] if str(s.get('url') or '').startswith('https://') else None,
                       'xy': px([s['q']])[0], 'w': [round(float(x), 1), round(float(y), 1)]})
    return {'uzemi': uzemi, 'stromy': stromy, 'zdroj': raw.get('zdroj') or '© AOPK ČR'}


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    from shapely.geometry import box
    out = postav(raw, ctx['project_xy'], geo.to_local, geo.to_lonlat, box(*geo.extent(geo.MARGIN)))
    return out if out['uzemi'] or out['stromy'] else False
