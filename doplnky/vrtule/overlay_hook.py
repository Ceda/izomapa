"""Větrné elektrárny (doplněk): z assets/doplnky/vrtule.json (nastroje/vrtule.py, OSM) připraví polohy
ve světových metrech a pozná, zda už na místě stojí vlastní statický tubus v 3D scéně (dominanta lm='vte')."""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any


def _staticke_tubusy(build_dir: str | Path | None) -> list[tuple[float, float]]:
    """Najde v postavených scénách dominanty s vlastním statickým tubusem VTE (lm='vte')."""
    if not build_dir:
        return []
    import geo
    out: list[tuple[float, float]] = []
    for c in geo.CHUNKS:
        sf = Path(geo.chunk_dir(c), 'scene.json')
        if not sf.is_file():
            continue
        ox, oy = geo.chunk_center(c)
        sc = json.loads(sf.read_text(encoding='utf-8'))
        for b in sc.get('buildings') or []:
            if b.get('lm') != 'vte' or b.get('gh'):
                continue
            tw = (b.get('tw') or [None])[0]
            if tw and 'x' in tw and 'y' in tw:
                out.append((float(tw['x']) + ox, float(tw['y']) + oy))
    return out


def _lokalni_mista(root: Path | None) -> list[tuple[float, float]]:
    """Načte souřadnice (lat, lon) lokálních míst z mista.json a obce/*.json."""
    if not root:
        return []
    pts: list[tuple[float, float]] = []
    mf = root / 'mista.json'
    if mf.is_file():
        try:
            for m in json.loads(mf.read_text(encoding='utf-8')):
                if isinstance(m, dict) and 'lat' in m and 'lon' in m:
                    pts.append((float(m['lat']), float(m['lon'])))
        except (OSError, ValueError):
            pass
    od = root / 'obce'
    if od.is_dir():
        for of in sorted(od.glob('*.json')):
            try:
                for m in json.loads(of.read_text(encoding='utf-8')).get('mista') or []:
                    if isinstance(m, dict) and 'lat' in m and 'lon' in m:
                        pts.append((float(m['lat']), float(m['lon'])))
            except (OSError, ValueError):
                pass
    return pts


def _vzd_m(a_lat: float, a_lon: float, b_lat: float, b_lon: float) -> float:
    k = math.cos(math.radians((a_lat + b_lat) / 2))
    return math.hypot((a_lat - b_lat) * 111320, (a_lon - b_lon) * 111320 * k)


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f: Path = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    items = raw.get('vrtule') or []
    if not items:
        return False

    cam = ctx['cam']
    lon0, lat0, kx, ky = float(cam['lon0']), float(cam['lat0']), float(cam['kx']), float(cam['ky'])
    staticke = _staticke_tubusy(ctx.get('build_dir'))
    root = Path(ctx['root_dir']) if ctx.get('root_dir') else (Path('.') if ctx.get('build_dir') else None)
    mista = _lokalni_mista(root)
    out = []
    for it in items:
        if 'lat' not in it or 'lon' not in it:
            continue
        lat, lon = float(it['lat']), float(it['lon'])
        x = round((lon - lon0) * kx, 2)
        y = round((lat - lat0) * ky, 2)
        h = float(it.get('h', 65.0))
        r = float(it.get('r', round(max(12.0, min(65.0, h * 0.38)), 1)))
        if 'tubus' in it:
            tubus = bool(it['tubus'])
        else:
            tubus = not any(math.hypot(x - sx, y - sy) < 15.0 for sx, sy in staticke)
        ma_misto = any(_vzd_m(lat, lon, ml, mlo) < 35.0 for ml, mlo in mista)
        pol: dict[str, Any] = {
            'nazev': str(it.get('nazev') or 'Větrná elektrárna'),
            'lat': round(lat, 6),
            'lon': round(lon, 6),
            'x': x,
            'y': y,
            'h': round(h, 1),
            'r': round(r, 1),
            'tubus': tubus,
        }
        if ma_misto:
            pol['ma_misto'] = True
        if it.get('popis'):
            pol['popis'] = str(it['popis'])
        if it.get('vykon'):
            pol['vykon'] = str(it['vykon'])
        out.append(pol)
    if not out:
        return False
    return {'vrtule': out}


if __name__ == '__main__':          # samokontrola bez města: python doplnky/vrtule/overlay_hook.py
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        p = Path(td, 'vrtule.json')
        p.write_text(json.dumps({'vrtule': [{'lat': 50.871, 'lon': 15.029, 'h': 65, 'r': 25, 'vykon': '2 MW'}]}), encoding='utf-8')
        res = build_overlay({'data_file': p, 'cam': {'lon0': 15.0, 'lat0': 50.8, 'kx': 70000.0, 'ky': 110574.0}})
        assert isinstance(res, dict) and len(res['vrtule']) == 1 and res['vrtule'][0]['tubus'] is True
        p.write_text(json.dumps({'enabled': False, 'vrtule': [{'lat': 50.871, 'lon': 15.029}]}), encoding='utf-8')
        assert build_overlay({'data_file': p, 'cam': {'lon0': 15.0, 'lat0': 50.8, 'kx': 70000.0, 'ky': 110574.0}}) is False
    print('ok')
