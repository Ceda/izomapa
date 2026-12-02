"""Doplněk zver: stanoviště zvěře na kraji lesa u louky nebo pole (ilustrační srnčí, divočáci, lišky).

Les z masky korun podle ortofota (build/les_maska.png, jako prep.py), bez ní stromy scén v lesním polygonu (prostředí 0).
Volno = louky a pastviny (ZABAGED ttp) a pole (orna_dil, jinak orna); bez ZABAGED kde není les ani strom.
Na čtverec soubor site/doplnky/zver/<i>_<j>.json {s: [[x, y, ux, uy]], t: [stromy kolem]}, v overlay.json jen otisky."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np

BUNKA = 10.0         # m, mřížka okraje
ODSTUP = 40.0        # m od budov a silnic
OD_STAD = 150.0      # m od stád z upresneni.json (krávy, koně, srnky v oboře)


def okraj(les: np.ndarray, volno: np.ndarray) -> np.ndarray:
    """Buňky lesa, které mají 4-souseda ve volnu."""
    v = np.zeros_like(volno)
    v[1:, :] |= volno[:-1, :]; v[:-1, :] |= volno[1:, :]; v[:, 1:] |= volno[:, :-1]; v[:, :-1] |= volno[:, 1:]
    return les & v


def stanoviste(les, volno, x0: float, y0: float, bunka: float = BUNKA, rozestup: float = 120.0) -> list[list[float]]:
    """[x, y, ux, uy]: střed okrajové buňky (řádek r = y0 + (r + 0,5) * bunka, sloupec s = x) a jednotkový směr ven do volna.
    Hladově v pevném pořadí (řádky odspodu, sloupce zleva), žádná dvě blíž než rozestup."""
    out: list[list[float]] = []
    vol = volno.astype(float)
    for r, s in zip(*np.nonzero(okraj(les, volno))):
        x, y = x0 + (s + 0.5) * bunka, y0 + (r + 0.5) * bunka
        if any((x - q[0]) ** 2 + (y - q[1]) ** 2 < rozestup ** 2 for q in out):
            continue
        # směr ven = rozdíl volna na protějších stranách v okolí ±2 buněk (u okraje mřížky souměrně oříznuté)
        ky, kx = min(2, r, volno.shape[0] - 1 - r), min(2, s, volno.shape[1] - 1 - s)
        ux = float(vol[r, s + 1:s + kx + 1].sum() - vol[r, s - kx:s].sum()) if kx else 0.0
        uy = float(vol[r + 1:r + ky + 1, s].sum() - vol[r - ky:r, s].sum()) if ky else 0.0
        n = (ux * ux + uy * uy) ** 0.5
        if n < 1e-6:
            continue
        out.append([round(float(x), 1), round(float(y), 1), round(ux / n, 3), round(uy / n, 3)])
    return out


def bez_bodu(volno, X, Y, body, r: float = OD_STAD):
    """Volno bez buněk do r m od bodů (stáda, skryt)."""
    for zx, zy in body:
        volno = volno & (np.hypot(X - zx, Y - zy) > r)
    return volno


def stromy_zakryti(S, T, ox: float = 0.0, oy: float = 0.0) -> list[list[float]]:
    """[x, y, výška, jehličnan] stromů, které můžou zakrýt zvíře stanoviště: dráha zvířete (±45 m podél okraje, −15 až 45 m
    ven) protažená 50 m ke kameře (jihozápad; vyšší koruna než ~30 m paprsek nepřekryje). T = stromy scény (místní m čtverce)."""
    import shapely
    if not S or not T:
        return []
    zony = []
    for x, y, ux, uy in S:
        vx, vy = -uy, ux                                         # podél okraje
        roh = [(x + a * vx + b * ux, y + a * vy + b * uy) for a, b in ((-45, -15), (45, -15), (45, 45), (-45, 45))]
        zony.append(shapely.MultiPoint(roh + [(px - 35.4, py - 35.4) for px, py in roh]).convex_hull)
    g = shapely.union_all(zony)
    A = np.array([[t[0] + ox, t[1] + oy] for t in T])
    m = shapely.contains_xy(g, A[:, 0], A[:, 1])
    return [[round(float(t[0] + ox), 1), round(float(t[1] + oy), 1), round(float(t[3]), 1), 1 if t[4] else 0]
            for t, ok in zip(T, m) if ok]


def _rastr(polys, x0, y0, n, bunka, to_xy):
    """Středy buněk n×n uvnitř polygonů ZABAGED ([[lat, lon]…] prstence, první vnější)."""
    import shapely
    xs = x0 + (np.arange(n) + 0.5) * bunka
    X, Y = np.meshgrid(xs, y0 + (np.arange(n) + 0.5) * bunka)
    m = np.zeros((n, n), bool)
    box = shapely.box(x0, y0, x0 + n * bunka, y0 + n * bunka)
    for p in polys:
        rings = [[to_xy(la, lo) for la, lo in r] for r in p if len(r) >= 3]
        if not rings: continue
        g = shapely.Polygon(rings[0], rings[1:]).buffer(0)
        if not g.intersects(box): continue
        m |= shapely.contains_xy(g, X, Y)
    return m


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    import geo
    import shapely
    root = Path(ctx['assets_dir']).resolve().parent
    to_xy = lambda la, lo: geo.to_local(lo, la)   # noqa: E731
    rozestup = float(raw.get('rozestup', 120.0))
    zab = root / 'assets/zabaged.json'
    Z = json.loads(zab.read_text(encoding='utf-8')) if zab.is_file() else {}
    otevrene = Z.get('ttp', []) + (Z.get('orna_dil') or Z.get('orna') or [])
    up = root / 'assets/upresneni.json'
    UP = json.loads(up.read_text(encoding='utf-8')) if up.is_file() else {}
    zakaz = [to_xy(float(h['lat']), float(h['lon'])) for h in UP.get('stada', UP.get('herds', []))]
    zakaz += [to_xy(float(q[0]), float(q[1])) for q in raw.get('skryt', [])]
    mask = None
    if (root / 'build/les_maska.png').is_file() and (root / 'build/les_maska.json').is_file():
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        MX0, MY1, MM = json.loads((root / 'build/les_maska.json').read_text(encoding='utf-8'))['x0y1m']
        mask = (np.asarray(Image.open(root / 'build/les_maska.png')) > 0, MX0, MY1, MM)
    prekazky = []                                   # silnice a voda z Overture (chybí = filtr se přeskočí)
    for nm, typy in (('segment', None), ('water', None)):
        p = next((q for q in (root / f'data_all/{nm}.parquet', root / f'data/{nm}.parquet') if q.is_file()), None)
        if p is None: continue
        import pyarrow.parquet as pq
        cols = ['geometry'] + (['subtype'] if nm == 'segment' else [])
        t = pq.read_table(p, columns=cols).to_pydict()
        for i, w in enumerate(t['geometry']):
            if nm == 'segment' and t['subtype'][i] != 'road': continue
            g = shapely.from_wkb(w)
            g = shapely.transform(g, lambda c: np.column_stack(geo.to_local(c[:, 0], c[:, 1])))
            prekazky.append(g.buffer(ODSTUP) if nm == 'segment' else g.buffer(BUNKA))   # vodu maska korun bere za les (tmavá)
    pstrom = shapely.STRtree(prekazky) if prekazky else None

    cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
    otisky, celkem = {}, 0
    for c in sorted(geo.CHUNKS):
        fs = Path(geo.chunk_dir(c), 'scene.json')
        if not fs.is_file(): continue
        sc, (ox, oy) = json.loads(fs.read_text(encoding='utf-8')), geo.chunk_center(c)
        H = geo.HALF; n = int(round(2 * H / BUNKA)); x0, y0 = ox - H, oy - H
        T = [t for t in sc['trees'] if abs(t[0]) <= H and abs(t[1]) <= H]
        TZ = [t for t in sc['trees'] if abs(t[0]) <= H + geo.MARGIN and abs(t[1]) <= H + geo.MARGIN]   # zakrytí i přes šev
        cnt = np.zeros((n, n), int); lesb = np.zeros((n, n), int)
        for t in T:
            s, r = int((t[0] + H) // BUNKA), int((t[1] + H) // BUNKA)
            if 0 <= s < n and 0 <= r < n:
                cnt[r, s] += 1
                if len(t) > 6 and t[6] == 0: lesb[r, s] += 1
        if mask is not None:
            M, MX0, MY1, MM = mask
            k = int(round(BUNKA / MM))
            c0, r0 = int(round((x0 - MX0) / MM)), int(round((MY1 - (y0 + n * BUNKA)) / MM))
            sub = np.zeros((n * k, n * k), bool)
            a = M[max(r0, 0):r0 + n * k, max(c0, 0):c0 + n * k]
            sub[max(-r0, 0):max(-r0, 0) + a.shape[0], max(-c0, 0):max(-c0, 0) + a.shape[1]] = a
            les = sub.reshape(n, k, n, k).mean(axis=(1, 3))[::-1] > 0.5     # maska má sever nahoře, mřížka řádek 0 = jih
        else:
            les = lesb >= 2
        volno = _rastr(otevrene, x0, y0, n, BUNKA, to_xy) & ~les if otevrene else (~les & (cnt == 0))
        X, Y = np.meshgrid(x0 + (np.arange(n) + 0.5) * BUNKA, y0 + (np.arange(n) + 0.5) * BUNKA)
        bud = [shapely.Polygon(np.asarray(b['p']) + (ox, oy)).buffer(ODSTUP) for b in sc['buildings'] if len(b.get('p', [])) >= 3]
        box = shapely.box(x0 - ODSTUP, y0 - ODSTUP, x0 + n * BUNKA + ODSTUP, y0 + n * BUNKA + ODSTUP)
        zle = bud + ([prekazky[i] for i in pstrom.query(box)] if pstrom else [])
        if zle:
            g = shapely.union_all(zle)
            zly = shapely.contains_xy(g, X, Y)
            volno &= ~zly
            les &= ~zly                                 # okraj ne u domu, silnice a vody
        volno = bez_bodu(volno, X, Y, zakaz)
        S = stanoviste(les, volno, x0, y0, BUNKA, rozestup)
        if not S: continue
        tr = stromy_zakryti(S, [t for t in TZ if len(t) < 6 or t[5] != 2], ox, oy)
        txt = json.dumps({'s': S, 't': tr}, separators=(',', ':'))
        cil.mkdir(parents=True, exist_ok=True)
        (cil / f'{c[0]}_{c[1]}.json').write_text(txt, encoding='utf-8')
        otisky[f'{c[0]}_{c[1]}'] = hashlib.md5(txt.encode()).hexdigest()[:8]
        celkem += len(S)
    print(f'zver: {celkem} stanovišť v {len(otisky)} čtvercích')
    if not otisky:
        return False
    return {'ctverce': otisky, 'hustota': float(raw.get('hustota', 1)),
            'druhy': [d for d in raw.get('druhy', ['srnci', 'divocaci', 'lisky']) if d in ('srnci', 'divocaci', 'lisky')]}


if __name__ == '__main__':                     # samokontrola: okraj a výběr stanovišť na umělé mřížce
    les = np.zeros((40, 40), bool); les[:, :20] = True
    volno = ~les
    o = okraj(les, volno)
    assert o.sum() == 40 and o[:, 19].all(), 'okraj má být sloupec 19'
    S = stanoviste(les, volno, 0.0, 0.0, 10.0, 120.0)
    assert len(S) == 4, S
    assert all(s[2] == 1 and s[3] == 0 for s in S), S
    assert all(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5 >= 120 for i, a in enumerate(S) for b in S[i + 1:])
    v2 = volno.copy(); v2[:16, :] = False             # budova u spodních řádků: volno vyříznuté
    assert all(s[1] >= 160 for s in stanoviste(les, v2, 0.0, 0.0, 10.0, 120.0))
    assert stanoviste(np.zeros((40, 40), bool), volno, 0, 0) == []
    assert len(stanoviste(les, volno, 0.0, 0.0, 10.0, 200.0)) == 2, 'rozestup 200 m'
    X, Y = np.meshgrid(np.arange(40) * 10 + 5.0, np.arange(40) * 10 + 5.0)
    assert all(s[1] > 300 for s in stanoviste(les, bez_bodu(volno, X, Y, [(200.0, 150.0)]), 0.0, 0.0, 10.0, 120.0)), 'skryt 150 m'
    S1 = [[100.0, 100.0, 1.0, 0.0]]                       # louka na východ: strom jihozápadně od dráhy ano, severovýchodně ne
    Z = stromy_zakryti(S1, [[120.0, 40.0, 0, 15, 0], [150.0, 160.0, 0, 15, 0], [400.0, 400.0, 0, 15, 0]])
    assert [z[:2] for z in Z] == [[120.0, 40.0]], Z
    print('zver ok')
