"""Živí hráči (doplněk): zapne knihovnu knihovny/zivi_hraci a předá prohlížeči adresu serveru ze zavody/ (výchozí api/hraci)."""
from __future__ import annotations

import json
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    if raw.get('enabled', True) is False:
        return False
    url = raw.get('url')
    return {'url': url} if isinstance(url, str) and url.strip() else {}
