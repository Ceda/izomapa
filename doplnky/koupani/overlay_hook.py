"""Kvalita koupací vody (doplněk): z assets/doplnky/koupani.json (nastroje/koupani.py) předá prohlížeči místa ve čtvercích mapy
jako {"stazeno": "YYYY-MM-DD", "m": [{ix, iy, lat, lon, n, d, s, t, p, url}]}; ix, iy = poloha v obrázku na terénu,
n název, d datum odběru, s stupeň 1–5, t teplota vody °C, p poznámka (sinice…), url odkaz na zdroj."""
from __future__ import annotations

import json
import re
from typing import Any

URL = re.compile(r'^https://www\.khslbc\.cz/koupaci-sezona/[a-z0-9-]+$|^https://www\.koupaci-vody\.cz/$')
DATUM = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def misto(r: Any) -> dict[str, Any] | None:
    """jeden záznam z koupani.json, nebo None, když je poškozený (ručně upravený soubor nesmí shodit sdílený overlay.py)"""
    try:
        lat, lon = float(r['lat']), float(r['lon'])
        d, s, t = r.get('datum'), r.get('stupen'), r.get('teplota')
        return {'lat': lat, 'lon': lon, 'n': str(r['nazev'])[:80], 'd': d if isinstance(d, str) and DATUM.match(d) else None,
                's': s if s in (1, 2, 3, 4, 5) else None, 't': float(t) if isinstance(t, (int, float)) else None,
                'p': str(r['pozn'])[:120] if r.get('pozn') else None,
                'url': r['url'] if isinstance(r.get('url'), str) and URL.match(r['url']) else 'https://www.koupaci-vody.cz/'}
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if not isinstance(raw, dict) or not isinstance(raw.get('mista'), list):
        return False
    cam = ctx['cam']
    grounds, half = cam.get('grounds') or [], cam.get('half') or 0
    out = []
    for m in filter(None, map(misto, raw['mista'])):
        x, y = (m['lon'] - cam['lon0']) * cam['kx'], (m['lat'] - cam['lat0']) * cam['ky']
        if not any(abs(x - g['cx']) <= half and abs(y - g['cy']) <= half for g in grounds):
            continue                                     # mimo čtverce mapy
        ix, iy = ctx['project_xy'](m['lat'], m['lon'])
        out.append({'ix': round(ix, 1), 'iy': round(iy, 1), **m})
    st = raw.get('stazeno')
    return {'stazeno': st if isinstance(st, str) and DATUM.match(st) else None, 'm': out} if out else False
