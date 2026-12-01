"""Novinky (doplněk): předá prohlížeči seznam novinek z assets/doplnky/novinky.json, nejnovější první.

Položka: {"datum": "2026-12-01", "ikona": "🎣", "nazev": "…", "text": "…", "odkaz": "?hra=rybareni" | "#@lat,lon,km" | "https://…"}.
Odkaz je volitelný; relativní vede na tutéž mapu (hra se spustí sama, pohled se přesune)."""
from __future__ import annotations

import json
import re
from typing import Any


def polozky(raw: dict[str, Any]) -> list[dict[str, str]]:
    out = []
    for p in raw.get('polozky', []):
        if not (isinstance(p, dict) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(p.get('datum', ''))) and p.get('nazev')):
            continue
        odkaz = str(p.get('odkaz') or '')
        if odkaz and not re.match(r'(\?|#@|https://)', odkaz):   # jen tatáž mapa nebo https, žádné javascript:
            odkaz = ''
        out.append({k: str(v) for k, v in {'datum': p['datum'], 'ikona': p.get('ikona', '✨'), 'nazev': p['nazev'],
                                           'text': p.get('text', ''), 'odkaz': odkaz}.items() if v})
    return sorted(out, key=lambda p: p['datum'], reverse=True)   # stabilní: ve dni zůstane pořadí ze souboru


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    if raw.get('enabled', True) is False:
        return False
    p = polozky(raw)
    return {'polozky': p} if p else False


if __name__ == '__main__':
    t = polozky({'polozky': [{'datum': '2026-11-27', 'nazev': 'A'}, {'datum': '2026-12-01', 'nazev': 'B', 'odkaz': 'javascript:x'},
                             {'datum': 'včera', 'nazev': 'C'}, {'datum': '2026-12-01', 'nazev': 'D', 'odkaz': '?hra=penalty'}]})
    assert [p['nazev'] for p in t] == ['B', 'D', 'A'] and 'odkaz' not in t[0] and t[1]['odkaz'] == '?hra=penalty', t
    print('novinky OK')
