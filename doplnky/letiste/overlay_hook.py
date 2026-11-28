"""Letiště (doplněk): z assets/doplnky/letiste.json předá prohlížeči dráhy, stání, místo seskoků a flotilu (lat/lon)
a přelety sportovních letadel ("prelety", jdou i bez letiště)."""
from __future__ import annotations

import json
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    out = {}
    if raw.get('drahy') and raw.get('stani'):
        out.update({k: raw[k] for k in ('drahy', 'aktivni', 'stani', 'dz', 'letadla', 'vyska_okruhu') if k in raw})
    pre = raw.get('prelety')
    if isinstance(pre, dict):
        cile = [c for c in pre.get('cile') or [] if len(c.get('q') or []) == 2]
        if cile:                                       # bez cíle nemají přelety co oblétat
            out['prelety'] = {**pre, 'cile': cile}
    return out or False
