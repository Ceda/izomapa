"""Průvodce mapou (doplněk): zastávky prohlídky z assets/doplnky/pruvodce.json předá prohlížeči. Bez souboru nebo bez
zastávek se doplněk vypne. Zastávka: {nazev, text, lat, lon, km (šířka výřezu), volitelně obdobi spring|summer|autumn|winter
a doba den|soumrak|noc}."""
from __future__ import annotations

import json
from typing import Any

OBDOBI = {'spring', 'summer', 'autumn', 'winter'}
DOBA = {'den': 0, 'soumrak': 0.42, 'noc': 1}


def zastavky(raw: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for i, z in enumerate(raw.get('zastavky') or []):
        assert z.get('nazev') and z.get('text'), f'pruvodce: zastávka {i} nemá název nebo text'
        lat, lon = float(z['lat']), float(z['lon'])
        km = min(10.0, max(0.1, float(z.get('km', 1.2))))
        assert z.get('obdobi') in OBDOBI | {None}, f'pruvodce: zastávka {i}: neznámé obdobi {z.get("obdobi")!r}'
        assert z.get('doba') in DOBA.keys() | {None}, f'pruvodce: zastávka {i}: neznámá doba {z.get("doba")!r}'
        o = {'nazev': str(z['nazev']), 'text': str(z['text']), 'lat': lat, 'lon': lon, 'km': km}
        if z.get('obdobi'):
            o['obdobi'] = z['obdobi']
        if z.get('doba'):
            o['noc'] = DOBA[z['doba']]
        out.append(o)
    return out


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    z = zastavky(raw)
    if not z:
        return False
    return {'nazev': str(raw.get('nazev') or 'Prohlídka mapy'), 'nabidka': str(raw.get('nabidka') or ''), 'zastavky': z}


if __name__ == '__main__':      # samokontrola: python doplnky/pruvodce/overlay_hook.py
    z = zastavky({'zastavky': [{'nazev': 'A', 'text': 't', 'lat': 50, 'lon': 14, 'km': 99, 'obdobi': 'winter', 'doba': 'noc'}]})
    assert z == [{'nazev': 'A', 'text': 't', 'lat': 50.0, 'lon': 14.0, 'km': 10.0, 'obdobi': 'winter', 'noc': 1}], z
    for bad in [{'nazev': 'A', 'lat': 1, 'lon': 1}, {'nazev': 'A', 'text': 't', 'lat': 1, 'lon': 1, 'obdobi': 'leto'}]:
        try:
            zastavky({'zastavky': [bad]})
        except AssertionError:
            continue
        raise SystemExit(f'pruvodce: prošla špatná zastávka {bad}')
    print('pruvodce OK')
