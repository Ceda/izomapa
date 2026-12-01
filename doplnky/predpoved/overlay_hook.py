"""Předpověď (doplněk): předá prohlížeči místo předpovědi. assets/doplnky/predpoved.json {"nazev": "v Doksech",
"lat", "lon"}; bez lat/lon střed mapy, bez nazev „u <název mapy>“."""
from __future__ import annotations

import json
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    try:
        d = json.loads(f.read_text(encoding='utf-8') or '{}')
        lat, lon = float(d.get('lat', ctx['cam']['lat0'])), float(d.get('lon', ctx['cam']['lon0']))
    except (TypeError, ValueError):
        return False
    return {'nazev': str(d.get('nazev') or '')[:60], 'lat': round(lat, 4), 'lon': round(lon, 4)}
