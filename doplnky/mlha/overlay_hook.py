"""Ranní opar (doplněk): obrys jezera z assets/doplnky/lode.json (`voda`), ruční plochy z assets/doplnky/mlha.json (`voda`)
a větší rybníky z dat čtverců (build/…/info_src.json, od `rybniky_ha`, výchozí 2 ha; 0 = bez nich) promítne do pixelů mapy
na úrovni terénu (hladiny). Prohlížeč prstence plní sudo-lichým pravidlem jako lode.js: ostrovy uvnitř jezera jsou díry."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def _rings(f: Path) -> list:
    if not f.is_file():
        return []
    return [r for r in json.loads(f.read_text(encoding='utf-8')).get('voda') or [] if len(r) >= 3]


def rybniky(ponds_world: list, lake_world: list, min_ha: float) -> list:
    """Rybníky ve světě (metry) sloučené přes švy čtverců, bez jezera (a 30 m kolem něj), od min_ha: prstence [[x, y], …]."""
    import shapely
    if not ponds_world:
        return []
    g = shapely.union_all([shapely.Polygon(p).buffer(0.5) for p in ponds_world if len(p) >= 3]).buffer(-0.5)   # kusy z čtverců se dotýkají na hraně
    if lake_world:
        g = g.difference(shapely.union_all([shapely.Polygon(r).buffer(0) for r in lake_world if len(r) >= 3]).buffer(30))
    out = []
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon' and p.area >= min_ha * 1e4:
            p = p.simplify(1.0)
            out += [list(r.coords)[:-1] for r in [p.exterior, *p.interiors]]
    return out


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    cfg = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    if cfg.get('enabled', True) is False:
        return False
    xy = ctx['project_xy']
    rings = _rings(Path(ctx['assets_dir']) / 'doplnky' / 'lode.json') + _rings(f)
    out = [[[round(v, 1) for v in xy(lat, lon)] for lat, lon in r] for r in rings]
    min_ha = cfg.get('rybniky_ha', 2)
    if min_ha and ctx.get('build_dir'):                # jen ze stavby mapy (overlay.py), ne v testech bez města
        import geo
        ponds = []
        for c in geo.CHUNKS:
            src = Path(geo.chunk_dir(c), 'info_src.json')
            if src.is_file():
                ox, oy = geo.chunk_center(c)
                ponds += [[(x + ox, y + oy) for x, y, *_ in p] for p in json.loads(src.read_text(encoding='utf-8'))['water']['ponds']]
        lake = [[geo.to_local(lon, lat) for lat, lon in r] for r in rings]
        out += [[[round(v, 1) for v in xy(x, y, True)] for x, y in r] for r in rybniky(ponds, lake, min_ha)]
    return {'voda': out} if out else False             # bez vodní plochy není nad čím kreslit
