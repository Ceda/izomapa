"""Penalty (minihra): velká fotbalová hřiště ze scén čtverců (klíč sport, druh fotbal; prep.py k nim dává brány 7,32 m)
ve světových metrech [cx, cy, natočení, délka, šířka] a volitelně 6. pole = dresy klubu (`kluby` jako u doplňku sport).
Střed, natočení a délku zpřesní podle bran ve scéně (props.goal), aby brána v prohlížeči seděla na tu v dlaždicích.
Stromy u hřišť (zakrytí) spočítá funkce doplňku sport."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import math
from pathlib import Path
from typing import Any


def zpresni(h: list, brany: list) -> list:
    """Hřiště [cx, cy, th, L, W] (prep.py, zaokrouhlené) podle bran [x, y, z, a, šířka] ve stejných souřadnicích: konce hřiště
    jsou brány, takže střed = jejich střed a natočení i délka z jejich spojnice. Bez obou bran do 2 m hřiště beze změny."""
    cx, cy, th, L, W = h[:5]
    u = (math.cos(th), math.sin(th))
    konce = []
    for sg in (-1, 1):
        ex, ey = cx + sg * L / 2 * u[0], cy + sg * L / 2 * u[1]
        g = min((b for b in brany if b[4] > 5), key=lambda b: math.hypot(b[0] - ex, b[1] - ey), default=None)
        if g is None or math.hypot(g[0] - ex, g[1] - ey) > 2:
            return list(h[:5])
        konce.append(g)
    (x0, y0), (x1, y1) = konce[0][:2], konce[1][:2]
    return [round((x0 + x1) / 2, 2), round((y0 + y1) / 2, 2), round(math.atan2(y1 - y0, x1 - x0), 4), round(math.hypot(x1 - x0, y1 - y0), 2), W]


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    hriste, sceny = [], {}
    for c in geo.CHUNKS:
        sf = Path(geo.chunk_dir(c), 'scene.json')
        if not sf.is_file():
            continue
        sc = json.loads(sf.read_text(encoding='utf-8'))
        fotbal = [q for q in sc.get('sport') or [] if q[5] == 'fotbal']
        if not fotbal:
            continue
        sceny[c] = sc
        ox, oy = geo.chunk_center(c)
        for q in fotbal:
            x, y, a, L, W = zpresni(q, (sc.get('props') or {}).get('goal') or [])
            hriste.append([round(x + ox, 2), round(y + oy, 2), a, L, W])
    if not hriste:
        return False
    for k in raw.get('kluby') or []:                     # dresy klubu: hřiště se středem do r m od bodu q [lat, lon]
        kx, ky = (float(v) for v in geo.to_local(k['q'][1], k['q'][0]))
        for h in hriste:
            if len(h) == 5 and math.hypot(h[0] - kx, h[1] - ky) < k.get('r', 100):
                h.append(k['dresy'][0])
    spec = importlib.util.spec_from_file_location('_izomapa_sport_hook', Path(__file__).parents[1] / 'sport' / 'overlay_hook.py')
    sport = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sport)
    # stromy u hřišť do site/doplnky/penalty/stromy.json: prohlížeč je stáhne až při spuštění hry, v datech jen otisk souboru
    txt = json.dumps(sport.stromy_u_hrist(hriste, sceny, geo.chunk_center, geo.HALF), separators=(',', ':'))
    cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
    cil.mkdir(parents=True, exist_ok=True)
    (cil / 'stromy.json').write_text(txt, encoding='utf-8')
    return {'hriste': hriste, 'stromy': hashlib.md5(txt.encode()).hexdigest()[:8]}

