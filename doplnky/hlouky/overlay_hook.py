"""Hloučky lidí (doplněk): místa z assets/doplnky/hlouky.json převede do světových metrů mapy (x na východ, y na sever)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import geo


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    w = lambda ll: [round(float(v), 2) for v in geo.to_local(ll[1], ll[0])]   # noqa: E731
    mista = []
    for m in raw.get('mista', []):
        if 'q' not in m:
            continue
        mista.append({'nazev': m.get('nazev', ''), 'q': w(m['q']), 'r': float(m.get('r', 10)), 'lidi': int(m.get('lidi', 12)),
                      'okno': w(m['okno']) if m.get('okno') else None, 'kola': w(m['kola']) if m.get('kola') else None,
                      'kola_smer': float(m.get('kola_smer', 0)), 'pocet_kol': int(m.get('pocet_kol', 6)),
                      'zmrzlina': bool(m.get('zmrzlina', False)), 'text': m.get('text', '')})
    return {'mista': mista} if mista else False
