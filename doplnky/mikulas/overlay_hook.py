"""Doplněk mikulas: okruhy Mikuláše, anděla a čertů po ulicích, jeden na obec nebo místní část (adresy ČÚZK postal_city).

Domy = adresní body části do 300 m od jejího jádra (adresa s nejvíc sousedy do 150 m), zastávky vybrané nejvzdálenějším
výběrem a seřazené podle úhlu kolem těžiště, trasa mezi nimi po silnicích (road_route.Graph, jako vláček).
Výstup site/doplnky/mikulas/trasy.json {g: [{n název, l čára [[x, y]], s vzdálenost zastávek po čáře, L délka okruhu,
d dveře [[x, y]]}]} ve světových metrech; prohlížeč ho stáhne jen 5. 12. večer. Do overlay.json jen otisk a okno.
Samokontrola: python doplnky/mikulas/overlay_hook.py"""
from __future__ import annotations

import hashlib
import shutil
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

MIN_ADRES = 15


def zastavky(P: np.ndarray, k: int = 14, r: float = 300.0, jadro_r: float = 150.0, min_d: float = 20.0) -> np.ndarray:
    """Body okruhu (domy) v pořadí podle úhlu; méně než 3 = prázdné pole."""
    P = np.asarray(P, float)
    if len(P) < 3:
        return np.zeros((0, 2))
    D = np.hypot(P[:, None, 0] - P[None, :, 0], P[:, None, 1] - P[None, :, 1])
    Q = P[D[int((D < jadro_r).sum(1).argmax())] <= r]
    sel = [int(np.hypot(*(Q - Q.mean(0)).T).argmin())]
    dmin = np.hypot(*(Q - Q[sel[0]]).T)
    while len(sel) < k:
        i = int(dmin.argmax())
        if dmin[i] < min_d:                                   # zbylé domy jsou u vybraných
            break
        sel.append(i); dmin = np.minimum(dmin, np.hypot(*(Q - Q[i]).T))
    if len(sel) < 3:
        return np.zeros((0, 2))
    S = Q[sel]
    return S[np.argsort(np.arctan2(S[:, 1] - S[:, 1].mean(), S[:, 0] - S[:, 0].mean()))]


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    root = Path(ctx['assets_dir']).resolve().parent
    adr, seg = root / 'data_all/address.parquet', root / 'data_all/segment.parquet'
    if not adr.is_file() or not seg.is_file():
        print('mikulas: chybí data_all/address.parquet nebo segment.parquet, doplněk vypnutý')
        return False
    import geo
    import pyarrow.parquet as pq
    import road_route
    import shapely
    H = geo.HALF
    stredy = [geo.chunk_center(c) for c in geo.CHUNKS]
    casti = defaultdict(list)
    for q in pq.read_table(adr, columns=['postal_city', 'geometry']).to_pylist():
        if not q['postal_city']: continue
        x, y = (float(v) for v in geo.to_local(*shapely.from_wkb(q['geometry']).coords[0]))
        if any(abs(x - cx) <= H and abs(y - cy) <= H for cx, cy in stredy):
            casti[q['postal_city']].append((x, y))
    G, skupin, out = road_route.Graph(str(seg)), min(8, int(raw.get('skupin', 8))), []
    for nazev, P in sorted(casti.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        if len(out) >= skupin or len(P) < MIN_ADRES: break
        Z = [tuple(p) for p in zastavky(np.array(P)) if G.snap(p) is not None]
        if len(Z) < 3: continue
        f0 = G.fails
        line, ds = G.path(Z + [Z[0]])
        if G.fails > f0:                                      # zastávku graf nenapojil: trasa by vedla přes domy
            print('mikulas: vynechávám', nazev, '(nenapojená zastávka)'); continue
        d0 = float(np.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]))   # čára začíná u dveří první zastávky, ne na silnici
        R = lambda v: round(float(v), 1)                     # noqa: E731
        out.append({'n': nazev, 'l': [[R(x), R(y)] for x, y in line[1:]], 's': [R(max(0.0, d - d0)) for d in ds[:-1]],
                    'L': R(ds[-1] - d0), 'd': [[R(x), R(y)] for x, y in Z]})
        print(f'mikulas: {nazev} {len(Z)} zastávek, okruh {ds[-1] - d0:.0f} m')
    if not out:
        return False
    txt = json.dumps({'g': out}, ensure_ascii=False, separators=(',', ':'))
    cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
    cil.mkdir(parents=True, exist_ok=True)
    (cil / 'trasy.json').write_text(txt, encoding='utf-8')
    kr = Path(__file__).with_name('mikulas_kresleni.js')     # kreslení stáhne spouštěč mikulas.js jen v den obchůzky
    shutil.copyfile(kr, cil / kr.name)
    txt += hashlib.md5(kr.read_bytes()).hexdigest()
    return {'otisk': hashlib.md5(txt.encode()).hexdigest()[:8], 'casti': [g['n'] for g in out], 'od': str(raw.get('od', '16:30')), 'do': str(raw.get('do', '20:30'))}


if __name__ == '__main__':
    import numpy as np
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    P = np.vstack([np.column_stack([100 * np.cos(a), 100 * np.sin(a)]), [[1000.0 + i, 1000.0] for i in range(5)]])
    Z = zastavky(P)
    assert 3 <= len(Z) <= 14 and (np.hypot(*Z.T) <= 300).all(), Z
    u = np.unwrap(np.arctan2(Z[:, 1] - Z[:, 1].mean(), Z[:, 0] - Z[:, 0].mean()))
    assert (np.diff(u) > 0).all() or (np.diff(u) < 0).all(), 'okruh podle úhlu'
    assert len(zastavky(np.array([[0.0, 0.0], [10.0, 0.0]]))) == 0, 'méně než 3 domy = žádný okruh'
    print('mikulas ok')
