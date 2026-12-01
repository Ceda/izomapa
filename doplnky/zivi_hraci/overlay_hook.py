"""Živí hráči (doplněk): zapne knihovnu knihovny/zivi_hraci a předá prohlížeči adresu serveru ze zavody/ (výchozí api/hraci).

Volitelně `agenti` = adresa her pro AI agenty (https://<worker>/agent/<host mapy>, zavody/agent.js): hook pak zapíše
site/llms.txt, ať agent, který mapu najde, ví, že si může zahrát."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def llms(nazev: str, agenti: str) -> str:
    return (f'# {nazev}\n\n> Izometrická pixel-art mapa. Minihry na mapě můžou hrát i AI agenti přes obyčejné odkazy; '
            'lidé, kteří mapu právě prohlížejí, je vidí jako živé hráče 🤖.\n\n'
            f'## Hry pro agenty\n\n- [Seznam her a jak hrát]({agenti.rstrip("/")}/): otevři odkaz, přečti text a pokračuj '
            'odkazem ze seznamu CO DÁL.\n')


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    if raw.get('enabled', True) is False:
        return False
    out: dict[str, Any] = {}
    agenti = raw.get('agenti')
    if isinstance(agenti, str) and agenti.startswith('https://'):
        nazev = (ctx.get('mesto') or {}).get('titulek') or 'Izomapa'
        Path(ctx['site_dir'], 'llms.txt').write_text(llms(nazev, agenti), encoding='utf-8')
        out['agenti'] = agenti.rstrip('/') + '/'   # tlačítko 🤖 Pro agenty v prohlížeči
    url = raw.get('url')
    if isinstance(url, str) and url.strip():
        out['url'] = url
    return out


if __name__ == '__main__':
    t = llms('Izometrické Máchovo jezero', 'https://hry.example/agent/mapa.cz/')
    assert 'https://hry.example/agent/mapa.cz/)' in t and t.startswith('# Izometrické'), t
    print(t)
