"""Externí hry (doplněk): odkazy na hry na jiných webech do nabídky 🎮 Minihry.

assets/doplnky/externi_hry.json: {"hry": [{"id", "ikona", "nazev", "popis", "url": "https://…"}]}. Jen https odkazy."""
from __future__ import annotations

import json
import re
from typing import Any


def hry(raw: dict[str, Any]) -> list[dict[str, str]]:
    out = []
    for i, h in enumerate(raw.get('hry', [])):
        if not (isinstance(h, dict) and h.get('nazev') and re.match(r'https://[^\s"<>]+$', str(h.get('url', '')))):
            continue
        out.append({'id': re.sub(r'[^a-z0-9_]', '', str(h.get('id', ''))) or f'externi_{i}', 'ikona': str(h.get('ikona', '🔗')),
                    'nazev': str(h['nazev']), 'popis': str(h.get('popis', '')), 'url': str(h['url'])})
    return out


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    h = hry(raw) if raw.get('enabled', True) is not False else []
    return {'hry': h} if h else False


if __name__ == '__main__':
    t = hry({'hry': [{'nazev': 'A', 'url': 'https://a.cz/#x'}, {'nazev': 'B', 'url': 'javascript:alert(1)'}, {'url': 'https://c.cz'}]})
    assert [x['nazev'] for x in t] == ['A'] and t[0]['id'] == 'externi_0', t
    print('externi_hry OK')
