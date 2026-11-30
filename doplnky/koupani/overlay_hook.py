"""Kvalita koupací vody (doplněk): z assets/doplnky/koupani.json (node nastroje/koupani_stahni.mjs) předá prohlížeči místa ve čtvercích
mapy jako {"stazeno": ISO čas stažení, "bbox": [lamin, lamax, lomin, lomax] čtverců mapy, "m": [{lat, lon, n, d, s, t, p, url}]};
n název, d datum odběru, s stupeň 1–5, t teplota vody °C, p poznámka (sinice…), url odkaz na zdroj. Prohlížeč se nejdřív ptá živě
api/koupani (functions/api/koupani.js) s tímtéž bbox, tahle data jsou záloha pro hosting bez prostředníka. Soubor {} = jen živá data."""
from __future__ import annotations

import json
import re
from typing import Any

URL = re.compile(r'^https://www\.khslbc\.cz/koupaci-sezona/[a-z0-9-]+$|^https://www\.koupaci-vody\.cz/$')
DATUM = re.compile(r'^\d{4}-\d{2}-\d{2}$')
STAZENO = re.compile(r'^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z)?$')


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
    try:
        raw = json.loads(f.read_text(encoding='utf-8'))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:   # rozbitý soubor nesmí shodit overlay.py
        print(f'koupani: {f} nejde přečíst ({e}), doplněk vypnutý')
        return False
    if not isinstance(raw, dict):
        return False
    cam = ctx['cam']
    grounds, half = cam.get('grounds') or [], cam.get('half') or 0
    if not grounds:
        return False
    out = []
    for m in filter(None, map(misto, raw.get('mista') if isinstance(raw.get('mista'), list) else [])):
        x, y = (m['lon'] - cam['lon0']) * cam['kx'], (m['lat'] - cam['lat0']) * cam['ky']
        if any(abs(x - g['cx']) <= half and abs(y - g['cy']) <= half for g in grounds):   # jen ve čtvercích mapy
            out.append(m)
    xs, ys = [g['cx'] for g in grounds], [g['cy'] for g in grounds]
    bbox = [round(cam['lat0'] + (min(ys) - half) / cam['ky'], 4), round(cam['lat0'] + (max(ys) + half) / cam['ky'], 4),
            round(cam['lon0'] + (min(xs) - half) / cam['kx'], 4), round(cam['lon0'] + (max(xs) + half) / cam['kx'], 4)]
    st = raw.get('stazeno')
    return {'stazeno': st if isinstance(st, str) and STAZENO.match(st) else None, 'bbox': bbox, 'm': out}
