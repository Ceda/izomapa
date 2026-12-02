"""Doplněk jezisek: Ježíšek na Štědrý den a minihra Ježíškova nadílka (adresy ČÚZK: street, postal_city).

Výstup site/doplnky/jezisek/domy.json {u: [{n ulice, c část, a [[x, y]] adresy}], g: [{n část, d [[x, y]] domy okruhu}]}
ve světových metrech (0,1 m); hra ho stáhne až při hraní, večer jen 24. 12. Do overlay.json jen otisk, okno a názvy částí.
Okruh = domy části vybrané jako u Mikuláše (zkopírováno, doplňky nesdílí moduly), jiskra mezi nimi letí rovně.
Samokontrola: python doplnky/jezisek/overlay_hook.py"""
from __future__ import annotations

import hashlib
import json
import shutil
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

MIN_ADRES = 15
SKRIPTY = ('jezisek_hra.js', 'jezisek_vecer.js')
R = lambda v: round(float(v), 1)                             # noqa: E731


def zastavky(P: np.ndarray, k: int = 14, r: float = 300.0, jadro_r: float = 150.0, min_d: float = 20.0) -> np.ndarray:
    """Domy okruhu v pořadí podle úhlu (stejně jako doplněk mikulas); méně než 3 = prázdné pole."""
    P = np.asarray(P, float)
    if len(P) < 3:
        return np.zeros((0, 2))
    D = np.hypot(P[:, None, 0] - P[None, :, 0], P[:, None, 1] - P[None, :, 1])
    Q = P[D[int((D < jadro_r).sum(1).argmax())] <= r]
    sel = [int(np.hypot(*(Q - Q.mean(0)).T).argmin())]
    dmin = np.hypot(*(Q - Q[sel[0]]).T)
    while len(sel) < k:
        i = int(dmin.argmax())
        if dmin[i] < min_d:
            break
        sel.append(i); dmin = np.minimum(dmin, np.hypot(*(Q - Q[i]).T))
    if len(sel) < 3:
        return np.zeros((0, 2))
    S = Q[sel]
    return S[np.argsort(np.arctan2(S[:, 1] - S[:, 1].mean(), S[:, 0] - S[:, 0].mean()))]


def ulice(rows: list[tuple[str, str, float, float]]) -> list[dict[str, Any]]:
    """(ulice, část, x, y) adres v mapě → ulice s aspoň 2 adresami, seřazené podle části a názvu."""
    u = defaultdict(set)
    for n, c, x, y in rows:
        if n and c:
            u[(n, c)].add((R(x), R(y)))
    return [{'n': n, 'c': c, 'a': sorted(map(list, a))} for (n, c), a in sorted(u.items(), key=lambda kv: (kv[0][1], kv[0][0])) if len(a) >= 2]


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    root = Path(ctx['assets_dir']).resolve().parent
    adr = root / 'data_all/address.parquet'
    import pyarrow.parquet as pq
    if not adr.is_file() or not {'street', 'postal_city'} <= set(pq.read_schema(adr).names):
        print('jezisek: chybí adresy s ulicemi (data_all/address.parquet), doplněk vypnutý')
        return False
    import geo
    import shapely
    H = geo.HALF
    stredy = [geo.chunk_center(c) for c in geo.CHUNKS]
    rows = []
    for q in pq.read_table(adr, columns=['street', 'postal_city', 'geometry']).to_pylist():
        if not q['postal_city']: continue
        x, y = (float(v) for v in geo.to_local(*shapely.from_wkb(q['geometry']).coords[0]))
        if any(abs(x - cx) <= H and abs(y - cy) <= H for cx, cy in stredy):
            rows.append((q['street'], q['postal_city'], x, y))
    casti = defaultdict(list)
    for _, c, x, y in rows:
        casti[c].append((x, y))
    skupin, g = min(8, int(raw.get('casti', 8))), []
    for nazev, P in sorted(casti.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        if len(g) >= skupin or len(P) < MIN_ADRES: break
        Z = zastavky(np.array(P))
        if len(Z):
            g.append({'n': nazev, 'd': [[R(x), R(y)] for x, y in Z]})
    u = ulice(rows) if raw.get('hra', True) is not False else []
    if not g and not u:
        return False
    print(f'jezisek: {len(u)} ulic, {len(g)} okruhů')
    txt = json.dumps({'u': u, 'g': g}, ensure_ascii=False, separators=(',', ':'))
    cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
    cil.mkdir(parents=True, exist_ok=True)
    (cil / 'domy.json').write_text(txt, encoding='utf-8')
    for s in SKRIPTY:                                         # líné skripty: hra po Hrát, večer jen 24. 12. (manifest je nenačítá)
        shutil.copyfile(Path(__file__).with_name(s), cil / s)
        txt += hashlib.md5(Path(__file__).with_name(s).read_bytes()).hexdigest()
    return {'otisk': hashlib.md5(txt.encode()).hexdigest()[:8], 'casti': [x['n'] for x in g], 'hra': bool(u),
            'od': str(raw.get('od', '16:00')), 'do': str(raw.get('do', '20:00'))}


if __name__ == '__main__':
    U = ulice([('Jarní', 'Staré Splavy', 1.04, 2.0), ('Jarní', 'Staré Splavy', 5.0, 6.0), ('Jarní', 'Staré Splavy', 9.0, 9.0),
               ('Lesní', 'Doksy', 0.0, 0.0), (None, 'Doksy', 1.0, 1.0), ('', 'Doksy', 2.0, 2.0)])
    assert U == [{'n': 'Jarní', 'c': 'Staré Splavy', 'a': [[1.0, 2.0], [5.0, 6.0], [9.0, 9.0]]}], U
    assert len(zastavky(np.array([[0.0, 0.0], [10.0, 0.0]]))) == 0, 'méně než 3 domy = žádný okruh'
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    assert 3 <= len(zastavky(np.column_stack([100 * np.cos(a), 100 * np.sin(a)]))) <= 14
    print('jezisek ok')
