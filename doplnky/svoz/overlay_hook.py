"""Svoz odpadu (doplněk): okno s nejbližšími svozy podle rozpisu "svoz" v mesto.json.

Zapnutí: assets/doplnky/svoz.json ({} stačí; volitelně "zdroj": {"text", "url"}, jinak první položka dalsi_zdroje se slovem svoz).
Části obce bere z rozpisu, jejich střed (tlačítko ukázat) z adres ČÚZK (postal_city, medián). Bez rozpisu se doplněk vypne."""
from __future__ import annotations

import json
import os
import statistics
from typing import Any

ODPADY = ('smesny', 'bio', 'plast', 'papir')


def stredy(casti: list[str], adresy: list[tuple[str, float, float]]) -> list[dict[str, Any]]:
    out = []
    for c in casti:
        q = [(la, lo) for n, la, lo in adresy if n == c]
        out.append({'nazev': c, **({'lat': round(statistics.median(a for a, _ in q), 5), 'lon': round(statistics.median(o for _, o in q), 5)} if q else {})})
    return out


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    rozpis = [z for z in ctx['mesto'].get('svoz') or [] if z.get('odpad') in ODPADY and z.get('casti') and z.get('dny')]
    if raw.get('enabled', True) is False or not rozpis:
        return False
    casti = sorted({c for z in rozpis for c in z['casti']})
    adresy = []
    if os.path.exists('data_all/address.parquet'):
        import pyarrow.parquet as pq
        import shapely
        for r in pq.read_table('data_all/address.parquet', columns=['postal_city', 'geometry']).to_pylist():
            if r['postal_city'] in casti:
                lon, lat = shapely.from_wkb(r['geometry']).coords[0]
                adresy.append((r['postal_city'], lat, lon))
    zdroj = raw.get('zdroj') or next((z for z in ctx['mesto'].get('dalsi_zdroje') or [] if isinstance(z, dict) and 'svoz' in z.get('text', '').lower()), None)
    if zdroj and not str(zdroj.get('url', 'https://')).startswith('https://'):
        zdroj = {'text': zdroj.get('text', '')}
    casti.sort(key=lambda c: -sum(n == c for n, _, _ in adresy))             # největší část první (výchozí volba v okně)
    return {'rozpis': rozpis, 'casti': stredy(casti, adresy), **({'zdroj': zdroj} if zdroj else {})}


if __name__ == '__main__':
    s = stredy(['A', 'B'], [('A', 50.0, 14.0), ('A', 50.2, 14.2), ('A', 50.1, 14.4)])
    assert s == [{'nazev': 'A', 'lat': 50.1, 'lon': 14.2}, {'nazev': 'B'}], s
    print('svoz OK')
