"""Tehdy a teď (doplněk): předá prohlížeči převod světových metrů mapy na S-JTSK (EPSG:5514), ve kterém umí obě WMS
(dnešní ortofoto ČÚZK i historická ortofotomapa CENIA z 50. let jen v 5514). Kvadratická náhrada Křováka přes celou
mapu, chyba pod 1 cm; prohlížeč tak nepotřebuje knihovnu projekcí."""
from __future__ import annotations

import json
from typing import Any

KLICE = ('rok', 'rok_dnes')     # záložní roky snímků, když se prohlížeč nedoptá metadat


def sjtsk_fit(to_lonlat, extent) -> list[list[float]]:
    """koeficienty [1, x, y, x², xy, y²] (x, y v km světa mapy) pro X a Y v EPSG:5514"""
    import numpy as np
    from pyproj import Transformer
    x0, y0, x1, y1 = extent
    gx, gy = np.meshgrid(np.linspace(x0, x1, 21), np.linspace(y0, y1, 21))
    gx, gy = gx.ravel(), gy.ravel()
    lon, lat = to_lonlat(gx, gy)
    X, Y = Transformer.from_crs(4326, 5514, always_xy=True).transform(lon, lat)
    k, l = gx / 1000, gy / 1000
    M = np.c_[np.ones_like(k), k, l, k * k, k * l, l * l]
    cx, cy = (np.linalg.lstsq(M, v, rcond=None)[0] for v in (X, Y))
    chyba = max(np.abs(M @ cx - X).max(), np.abs(M @ cy - Y).max())
    assert chyba < 0.5, f'tehdy: náhrada S-JTSK nesedí ({chyba:.2f} m)'
    return [[round(float(c), 6) for c in cx], [round(float(c), 6) for c in cy]]


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    out = {k: raw[k] for k in KLICE if k in raw}
    out['sjtsk'] = sjtsk_fit(geo.to_lonlat, geo.extent(1000.0))
    return out


if __name__ == '__main__':      # samokontrola: PYTHONUTF8=1 .venv/bin/python doplnky/tehdy/overlay_hook.py
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import geo
    from pyproj import Transformer
    c = sjtsk_fit(geo.to_lonlat, geo.extent(1000.0))
    t = Transformer.from_crs(4326, 5514, always_xy=True)
    for x, y in [(0, 0), (1234, -2100), (-3000, 2500)]:
        X, Y = t.transform(*geo.to_lonlat(x, y))
        k, l = x / 1000, y / 1000
        v = [1, k, l, k * k, k * l, l * l]
        dx, dy = sum(a * b for a, b in zip(c[0], v)) - X, sum(a * b for a, b in zip(c[1], v)) - Y
        assert abs(dx) < 0.5 and abs(dy) < 0.5, (x, y, dx, dy)
    print('tehdy: převod na S-JTSK OK', c)
