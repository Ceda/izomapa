"""Let kluzákem (doplněk, minihra): cíle letu, místa pro stoupavé proudy a vodní plochy pro prohlížeč.
Cíle z `cile` v assets/doplnky/let_kluzakem.json, jinak až 8 míst z mista.json uvnitř mapy (nejblíž středu).
Stoupavé proudy se ohřívají nad poli a loukami (assets/zabaged.json) a nad zástavbou (domy ze scén čtverců), ne nad vodou;
prohlížeč z nich každou hodinu vylosuje 1–2 na čtverec. Voda (jezero z lode.json, rybníky ze scén) = přistání do vody."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any

MAX_CILU = 8
MAX_TEPLO = 400


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    cfg = json.loads(f.read_text(encoding='utf-8'))
    if cfg.get('enabled', True) is False:
        return False
    cile = [[c['nazev'], c['lat'], c['lon']] for c in cfg.get('cile') or []]
    if not ctx.get('build_dir'):                       # bez stavby mapy (testy) jen ruční cíle
        return {'cile': cile, 'teplo': [], 'voda': []}
    import geo
    import shapely
    from shapely.geometry import Point, Polygon, box
    H = geo.HALF
    mapa = shapely.union_all([box(i * 2 * H - H, j * 2 * H - H, i * 2 * H + H, j * 2 * H + H) for i, j in geo.CHUNKS])
    loc = lambda la, lo: tuple(float(v) for v in geo.to_local(lo, la))
    if not cile and Path('mista.json').is_file():
        m = [(x['nazev'], x['lat'], x['lon'], loc(x['lat'], x['lon'])) for x in json.loads(Path('mista.json').read_text(encoding='utf-8'))]
        m = sorted((q for q in m if mapa.contains(Point(q[3]))), key=lambda q: q[3][0] ** 2 + q[3][1] ** 2)
        cile = [[n, la, lo] for n, la, lo, _ in m[:MAX_CILU]]
    # voda ve světě (m): jezero z lode.json a rybníky ze scén stejně jako doplněk mlha
    spec = importlib.util.spec_from_file_location('_izomapa_mlha_hook', Path(__file__).parents[1] / 'mlha' / 'overlay_hook.py')
    mlha = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mlha)
    lake = [[loc(la, lo) for la, lo in r] for r in mlha._rings(Path(ctx['assets_dir']) / 'doplnky' / 'lode.json')]
    ponds, domy = [], []
    for c in geo.CHUNKS:
        src = Path(geo.chunk_dir(c), 'info_src.json')
        if src.is_file():
            ox, oy = geo.chunk_center(c)
            d = json.loads(src.read_text(encoding='utf-8'))
            ponds += [[(x + ox, y + oy) for x, y, *_ in p] for p in d['water']['ponds']]
            domy += [loc(b['lat'], b['lon']) for b in d['buildings'] if b.get('lat') is not None]
    voda = [r for r in lake if len(r) >= 3] + mlha.rybniky(ponds, lake, cfg.get('rybniky_ha', 0.5))
    vg = shapely.union_all([Polygon(r).buffer(0) for r in voda]) if voda else Polygon()
    # teplá místa: body polí a luk a každý 8. dům, uvnitř mapy a mimo vodu
    teplo = []
    z = Path(ctx['assets_dir']) / 'zabaged.json'
    if z.is_file():
        zab = json.loads(z.read_text(encoding='utf-8'))
        for rings in (zab.get('orna_dil') or zab.get('orna') or []) + (zab.get('ttp') or []):
            p = shapely.make_valid(Polygon([loc(q[0], q[1]) for q in rings[0]]))
            if p.area >= 5000:
                teplo.append(p.representative_point().coords[0])
    teplo += domy[::8]
    teplo = [p for p in teplo if mapa.contains(Point(p)) and not vg.contains(Point(p))]
    teplo = teplo[::-(-len(teplo) // MAX_TEPLO) or 1]
    return {'cile': cile, 'teplo': [[round(x), round(y)] for x, y in teplo],
            'voda': [[[round(x), round(y)] for x, y in r] for r in voda]}
