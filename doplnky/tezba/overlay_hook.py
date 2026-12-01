"""Těžba dřeva (doplněk): z assets/paseky.json (nastroje/paseky.py) vybere paseky větší než `min_ha`, ořízne je na mapu,
ke každé najde skládku (bod na kraji paseky nejblíž cestě) a pošle prohlížeči obrysy. assets/doplnky/tezba.json má jen volby."""
from __future__ import annotations

import hashlib
import importlib.util
import json
from pathlib import Path
from typing import Any, Callable

CESTY = {'track', 'service', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'unknown'}   # kudy jezdí auto pro dřevo


def postav(raw: dict[str, Any], paseky: list[dict], cesty: list, to_local: Callable[[float, float], tuple[float, float]],
           to_ll: Callable[[float, float], tuple[float, float]], mapa: Any = None) -> dict[str, Any]:
    """cesty = shapely čáry v m; skládka je bod na kraji paseky nejblíž cestě (do 150 m), jinak nejjižnější bod obrysu"""
    import shapely
    from shapely.geometry import Polygon
    from shapely.ops import nearest_points
    min_m2 = float(raw.get('min_ha', 0.3)) * 1e4
    sit = shapely.union_all(cesty) if cesty else None
    out = []
    for P in paseky:
        g = shapely.make_valid(Polygon([to_local(la, lo) for la, lo in P['q']]))
        if mapa is not None:
            g = g.intersection(mapa)
        polys = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
        if not polys:
            continue
        g = max(polys, key=lambda p: p.area)
        if g.area < min_m2:
            continue
        kraj = g.exterior
        if sit is not None and kraj.distance(sit) <= 150:
            s = nearest_points(kraj, sit)[0]
        else:
            s = min((shapely.Point(c) for c in kraj.coords), key=lambda p: p.y)
        out.append({'q': [[round(float(v), 6) for v in to_ll(x, y)] for x, y in list(kraj.coords)[:-1]],
                    's': [round(float(v), 6) for v in to_ll(s.x, s.y)], 'ha': round(g.area / 1e4, 2)})
    return {'paseky': out, 'pracoviste': int(raw.get('pracoviste', 3)), 'harvestor_ha': float(raw.get('harvestor_ha', 1))}


def _pole_hook():
    # stromy kolem plochy počítá doplněk pole (stejná úloha: co zakrývá stroje a stopu na ploše)
    spec = importlib.util.spec_from_file_location('_izomapa_pole_hook', Path(__file__).parents[1] / 'pole' / 'overlay_hook.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f, p = ctx['data_file'], ctx['assets_dir'] / 'paseky.json'
    if not f.is_file() or not p.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    import shapely
    from shapely.geometry import Polygon, box
    from shapely.ops import unary_union
    H = geo.HALF
    mapa = unary_union([box(i * 2 * H - H, j * 2 * H - H, i * 2 * H + H, j * 2 * H + H) for i, j in geo.CHUNKS])
    to_local = lambda la, lo: tuple(float(v) for v in geo.to_local(lo, la))
    cesty = []
    if Path('data_all/segment.parquet').is_file():
        import pyarrow.parquet as pq
        for r in pq.read_table('data_all/segment.parquet', columns=['subtype', 'class', 'geometry']).to_pylist():
            if r['subtype'] == 'road' and r['class'] in CESTY:
                g = shapely.from_wkb(r['geometry'])
                cesty.append(shapely.LineString([geo.to_local(x, y) for x, y in g.coords]))
    out = postav(raw, json.loads(p.read_text(encoding='utf-8'))['paseky'], cesty, to_local,
                 lambda x, y: tuple(float(v) for v in geo.to_lonlat(x, y))[::-1], mapa)
    if not out['paseky']:
        return False
    if ctx.get('build_dir'):
        polys = [Polygon([to_local(la, lo) for la, lo in P['q']]) for P in out['paseky']]
        # stromy u pasek po čtvercích do site/doplnky/tezba/stromy_<i>_<j>.json: prohlížeč je stáhne, až je paseka vidět zblízka;
        # v datech otisk souboru a u paseky seznam čtverců `st`
        cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
        cil.mkdir(parents=True, exist_ok=True)
        out['stromy'] = {}
        for c in geo.CHUNKS:
            s = Path(geo.chunk_dir(c), 'scene.json')
            if not s.is_file():
                continue
            t = _pole_hook().stromy_u_poli(polys, [(*geo.chunk_center(c), H, json.loads(s.read_text(encoding='utf-8'))['trees'])], okraj=15.0)   # shortcut: dál před pasekou zakryje stroj jen špička koruny
            if t:
                txt = json.dumps(t, separators=(',', ':'))
                (cil / f'stromy_{c[0]}_{c[1]}.json').write_text(txt, encoding='utf-8')
                out['stromy'][f'{c[0]}_{c[1]}'] = hashlib.md5(txt.encode()).hexdigest()[:8]
        for P, G in zip(out['paseky'], polys):
            x0, y0, x1, y1 = G.buffer(18).bounds
            P['st'] = [k for k in out['stromy'] if (c := tuple(map(int, k.split('_')))) and abs(c[0] * 2 * H - (x0 + x1) / 2) < H + (x1 - x0) / 2
                       and abs(c[1] * 2 * H - (y0 + y1) / 2) < H + (y1 - y0) / 2]
    return out
