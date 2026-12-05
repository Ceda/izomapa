"""Rallye (doplněk, minihra): rychlostní zkouška po skutečných silnicích mapy.

Trať (assets/doplnky/rallye.json, `{}` stačí) = zadané body po silnicích (road_route.Graph, jen sjízdné třídy) nebo jedna
automatická smyčka přes místa z mista.json. Hook každou trať ověří (bez zpětných otoček, bez rovných úseků mimo silnici,
bez průjezdu domem), převzorkuje po 5 m, k bodům doplní povrch (asfalt / šotolina podle nejbližšího zdrojového segmentu),
zvolí kontroly po ~250 m a budovy do 25 m od trati. Vše jde do site/doplnky/rallye/trate.json (hra ho stáhne až po Hrát),
do overlay.json jen otisk a názvy. Výška terénu se bere v prohlížeči (api.gz).
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import math
import re
import shutil
import unicodedata
from pathlib import Path
from typing import Any

KROK = 5.0                       # m mezi vzorky trati
KONTROLA = 250.0                 # m mezi kontrolami
DELKA_AUTO = (1500.0, 3000.0)    # m, automatická trať
ROZESTUP = 300.0                 # m, nejmenší vzdálenost bodů automatické smyčky (když je smyčka krátká, zkusí se víc)
DELKA_MIN = 300.0                # m, kratší trať dává nulové časy v žebříčku
OKOLI_BUDOV = 25.0               # m od trati, odtud se budovy posílají hře
ID_RE = re.compile(r'^[a-z0-9_-]{1,32}$')   # tabulka žebříčku rallye-<id> musí projít ^[a-z0-9_-]{1,40}$
NESPEVNENE = {'unpaved', 'dirt', 'gravel', 'fine_gravel', 'compacted', 'ground', 'grass', 'sand', 'mud', 'earth', 'pebblestone'}

DLAZBA = {'paving_stones', 'cobblestone', 'sett', 'unhewn_cobblestone', 'cobblestone:flattened', 'concrete:plates'}   # dlažba: horší přilnavost než asfalt


def slug(txt: str) -> str:
    s = unicodedata.normalize('NFKD', str(txt)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:32]


def vzorkuj(line: list, krok: float = KROK):
    """lomená čára -> body po `krok` m (poslední bod je konec čáry) a vzdálenost každého po čáře"""
    import numpy as np
    P = np.asarray(line, float)
    cum = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    L = float(cum[-1])
    s = np.linspace(0.0, L, max(2, int(round(L / krok)) + 1))
    return np.column_stack([np.interp(s, cum, P[:, 0]), np.interp(s, cum, P[:, 1])]), s


def kontroly(L: float, krok: float = KONTROLA) -> list[float]:
    """vzdálenosti kontrol po trati: po ~krok m rovnoměrně, poslední (cíl) = L"""
    n = max(1, round(L / krok))
    return [round(L * i / n, 1) for i in range(1, n + 1)]


def bez_otocek(line: list) -> list:
    """vypustí zpáteční úseky (zastávka ve slepé odbočce: trať by se na místě otočila); bod trati tím zůstane na hlavní silnici"""
    out: list = []
    for p in line:
        if len(out) >= 2 and out[-2] == p:
            out.pop()
        else:
            out.append(p)
    return out


def povrch_bodu(body, zdroj: list) -> str:
    """znak na bod: 'a' asfalt, 's' šotolina, 'k' dlažba; zdroj = [(lomená čára m, povrch nebo None)] všech silničních segmentů mapy"""
    if not zdroj:
        return 'a' * len(body)
    import shapely
    strom = shapely.STRtree([shapely.LineString(c) for c, _ in zdroj])
    idx = strom.query_nearest([shapely.Point(*p) for p in body], all_matches=False)[1]
    return ''.join('s' if zdroj[i][1] in NESPEVNENE else 'k' if zdroj[i][1] in DLAZBA else 'a' for i in idx)


def zdroj_povrchu(seg: Path, to_xy) -> list:
    """segmenty Overture jako (čára v m, povrch); povrch = první hodnota bez omezení úseku"""
    import pyarrow.parquet as pq
    import shapely
    out = []
    sloupce = ['subtype', 'geometry'] + (['road_surface'] if 'road_surface' in pq.read_schema(seg).names else [])   # starší data ho nemají: vše asfalt
    for r in pq.read_table(seg, columns=sloupce).to_pylist():
        if r['subtype'] != 'road':
            continue
        g = shapely.from_wkb(r['geometry'])
        pov = next((q['value'] for q in r.get('road_surface') or [] if not q.get('between')), None)
        for ls in getattr(g, 'geoms', [g]):
            out.append(([tuple(map(float, to_xy(la, lo))) for lo, la in ls.coords], pov))
    return out


def budovy_u_trate(body, budovy: list, okoli: float = OKOLI_BUDOV) -> list[list[float]]:
    """půdorysy budov do `okoli` m od trati, zjednodušené na 0,3 m a zaokrouhlené na 0,1 m: [[x, y, x, y, …]]"""
    import shapely
    if not budovy:
        return []
    zona = shapely.LineString(body).buffer(okoli)
    out = []
    for b in budovy:
        if not zona.intersects(b):
            continue
        b = b.simplify(0.3)
        for pg in getattr(b, 'geoms', [b]):
            if pg.geom_type == 'Polygon' and not pg.is_empty:
                out.append([round(float(v), 1) for p in pg.exterior.coords[:-1] for v in p])
    return out


def zmensene(budovy: list, tol: float = 1.0):
    """budovy zmenšené o tol (silnice těsně u zdi nevadí) a jejich index; dělá se jednou, ne pro každou trať"""
    import shapely
    if not budovy:
        return None
    P = shapely.buffer(shapely.make_valid(budovy), -tol)
    return P, shapely.STRtree(P)


def pres_budovy(trasa_xy: list, zm) -> list[tuple[int, float]]:
    """úseky trati přes půdorysy budov z `zmensene`: [(index budovy, délka m)]"""
    import shapely
    if zm is None:
        return []
    P, strom = zm
    line = shapely.LineString(trasa_xy)
    out = [(int(i), round(float(shapely.length(shapely.intersection(line, P[i]))), 1))
           for i in strom.query(line, predicate='intersects')]
    return [q for q in out if q[1] > 0]


def auto_body(graf: Any, mista: list, max_n: int = 6, rozestup: float = ROZESTUP, poradi: int = 0) -> list:
    """body automatické smyčky: místa na silnici (graf.snap), kotva = místo s nejvíc sousedy do 500 m (`poradi` = další nejhustší), nejbližších max_n
    do 1 km od kotvy aspoň `rozestup` m od sebe, seřazených podle úhlu kolem těžiště (smyčka bez křížení)"""
    kand = [p for p in mista if graf.snap(p) is not None]
    if len(kand) < 3:
        return []
    kotva = sorted(kand, key=lambda p: -sum(math.dist(p, q) < 500 for q in kand))[min(poradi, len(kand) - 1)]
    bl: list = []
    for q in sorted((q for q in kand if math.dist(q, kotva) < 1000), key=lambda q: math.dist(q, kotva)):
        if len(bl) < max_n and all(math.dist(q, r) >= rozestup for r in bl):   # místa v hloučku by dala smyčku o délce nula
            bl.append(q)
    cx, cy = sum(p[0] for p in bl) / len(bl), sum(p[1] for p in bl) / len(bl)
    return sorted(bl, key=lambda p: math.atan2(p[1] - cy, p[0] - cx))


def trasa(graf: Any, body: list, uzavrit: bool = True) -> tuple[list | None, str]:
    """(čára po silnicích přes body, důvod zamítnutí); body se přichytí na uzly silnic, čára tak začíná na silnici"""
    uzly = [graf.snap(p) for p in body]
    if len(uzly) < 2 or any(u is None for u in uzly):
        return None, 'bod dál než 80 m od sjízdné silnice'
    stops = [graf.xy[u] for u in uzly]
    if uzavrit and stops[0] != stops[-1]:
        stops.append(stops[0])
    pred = graf.fails
    line, _ = graf.path(stops)
    if graf.fails > pred:
        return None, 'úsek bez cesty po silnici'
    if max(math.dist(a, b) for a, b in zip(line, line[1:])) > 30:
        return None, 'rovný úsek přes 30 m (mimo silnici)'
    line = bez_otocek(line)
    if len(line) < 2 or max(math.dist(a, b) for a, b in zip(line, line[1:])) > 30:
        return None, 'trať po odstranění slepých odboček nedává smysl'
    return line, ''


def postav_trat(graf: Any, popis: dict, budovy: list, zdroj: list, mista: list, zm=None) -> tuple[dict | None, str]:
    """jedna trať z `popis` {id, nazev, body: [[x, y]] (metry), uzavrit?}; bez bodů automatická z `mista`"""
    ruc = bool(popis.get('body'))
    zm = zm or zmensene(budovy)
    uzavrit = popis.get('uzavrit', True)
    kandidati = [popis['body']] if ruc else [auto_body(graf, mista, n, r, k) for k in range(8) for r in (ROZESTUP, 500.0, 700.0) for n in range(6, 2, -1)]
    duvod = 'málo míst na silnici pro automatickou trať'
    for body in kandidati:
        if len(body) < 3 and not ruc:
            continue
        line, duvod = trasa(graf, body, uzavrit)
        if line is None:
            continue
        xy, s = vzorkuj(line)
        L = float(s[-1])
        if not ruc and not DELKA_AUTO[0] <= L <= DELKA_AUTO[1]:
            duvod = f'automatická trať má {L:.0f} m'
            continue
        if L < DELKA_MIN:
            duvod = f'trať má jen {L:.0f} m (nejméně {DELKA_MIN:.0f} m)'
            continue
        if pres_budovy(line, zm):
            duvod = 'trať vede přes budovu'
            continue
        pov = povrch_bodu(xy, zdroj)
        return {'id': popis['id'], 'nazev': popis['nazev'], 'L': round(L, 1), 'kola': kola(popis, uzavrit),
                'xy': [[round(float(x), 1), round(float(y), 1)] for x, y in xy], 'pov': pov, 'cp': kontroly(L),
                'budovy': budovy_u_trate(line, budovy)}, ''
    return None, duvod


def kola(popis: dict, uzavrit: bool) -> int:
    """počet kol 1-10; otevřená trať (A -> B) se jede jednou, po prvním kole by se auto vracelo na start"""
    try:
        k = int(popis.get('kola', 1))
    except (TypeError, ValueError):
        return 1
    return max(1, min(10, k)) if uzavrit else 1


def _budovy_xy(root: Path, to_xy) -> list:
    """půdorysy budov (z doplňku vlacek, který je čte z data_all/building.parquet)"""
    spec = importlib.util.spec_from_file_location('_rallye_budovy', Path(__file__).parent.parent / 'vlacek' / 'overlay_hook.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.budovy_xy(root, to_xy)


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8'))
    if raw.get('enabled', True) is False:
        return False
    root = Path(ctx['assets_dir']).absolute().parent
    seg = next((p for p in (root / 'data_all/segment.parquet', root / 'data/segment.parquet') if p.is_file()), None)
    if seg is None:
        print('rallye: chybí data_all/segment.parquet (silnice), doplněk se vypíná')
        return False
    import geo
    import road_route
    to_xy = lambda la, lo: tuple(float(q) for q in geo.to_local(lo, la))
    graf = road_route.Graph(str(seg))
    mf = root / 'mista.json'
    mista = [to_xy(m['lat'], m['lon']) for m in json.loads(mf.read_text(encoding='utf-8'))] if mf.is_file() else []
    budovy, zdroj = _budovy_xy(root, lambda la, lo: geo.to_local(lo, la)), zdroj_povrchu(seg, to_xy)
    zm = zmensene(budovy)
    popisy = raw.get('trate') or [{'id': 'smycka', 'nazev': 'Smyčka městem'}]
    hotove = []
    for p in popisy:
        p = {**p, 'id': p.get('id') or slug(p.get('nazev', 'trat'))}
        if not ID_RE.match(p['id']):
            print(f'rallye: id trati {p["id"]!r} musí být a-z, 0-9, _ nebo -, nejvýš 32 znaků; trať se vynechá')
            continue
        p['nazev'] = p.get('nazev') or p['id']
        p['body'] = [to_xy(la, lo) for la, lo in p.get('body') or []]
        t, duvod = postav_trat(graf, p, budovy, zdroj, mista, zm)
        if t is None:
            print(f'rallye: trať {p["id"]} se vynechává: {duvod}')
            continue
        pocet = {c: t['pov'].count(c) for c in 'ask'}
        print(f'rallye: trať {t["id"]}: {t["L"] / 1000:.2f} km, asfalt {pocet["a"]} / šotolina {pocet["s"]} / dlažba {pocet["k"]} vzorků, {len(t["cp"])} kontrol, {len(t["budovy"])} budov u trati')
        hotove.append(t)
    if not hotove:
        return False
    txt = json.dumps({'trate': hotove}, ensure_ascii=False, separators=(',', ':'))
    cil = Path(ctx['site_dir'], 'doplnky', ctx['plugin_id'])
    cil.mkdir(parents=True, exist_ok=True)
    (cil / 'trate.json').write_text(txt, encoding='utf-8')
    for s in ('rallye_hra.js',):                  # hra se stahuje až po Hrát, v manifestu je jen spouštěč
        shutil.copyfile(Path(__file__).with_name(s), cil / s)
    return {'otisk': hashlib.md5(txt.encode()).hexdigest()[:8], 'trate': [{'id': t['id'], 'nazev': t['nazev'], 'L': t['L'], 'kola': t['kola']} for t in hotove]}


class _Mrizka:
    """falešný graf: uzly na mřížce po 10 m, path() jede po ní nejdřív ve směru x, pak y (jako road_route.Graph.path)"""
    fails = 0

    def __init__(self, n=40):
        self.xy = [(10.0 * i, 10.0 * j) for i in range(n) for j in range(n)]
        self.n = n

    def snap(self, p, far=False):
        i, j = round(p[0] / 10), round(p[1] / 10)
        return i * self.n + j if 0 <= i < self.n and 0 <= j < self.n else None

    def path(self, stops):
        line = [tuple(stops[0])]
        for a, b in zip(stops, stops[1:]):
            x, y = a
            while x != b[0]:
                x += 10.0 if b[0] > x else -10.0
                line.append((x, y))
            while y != b[1]:
                y += 10.0 if b[1] > y else -10.0
                line.append((x, y))
        return line, [0.0] * len(stops)


def samotest() -> None:
    import numpy as np
    assert slug('Smyčka městem č. 1') == 'smycka-mestem-c-1' and ID_RE.match(slug('Smyčka městem'))
    xy, s = vzorkuj([(0, 0), (100, 0), (100, 50)])
    assert abs(s[-1] - 150) < 1e-9 and np.allclose(np.diff(s), 5.0) and tuple(xy[-1]) == (100.0, 50.0)
    cp = kontroly(2400)
    assert cp[-1] == 2400 and len(cp) == 10 and max(np.diff([0] + cp)) <= 260
    assert kola({'kola': 'x'}, True) == 1 and kola({'kola': 99}, True) == 10 and kola({'kola': 3}, False) == 1 and kola({'kola': 3}, True) == 3
    # povrch: šotolinový segment u x = 100, asfalt u x = 0
    zdroj = [([(0, 0), (0, 100)], 'paved'), ([(100, 0), (100, 100)], 'gravel'), ([(0, 200), (100, 200)], None), ([(200, 0), (200, 100)], 'sett')]
    assert povrch_bodu([(1, 10), (99, 10), (50, 190), (199, 10)], zdroj) == 'asak' and povrch_bodu([(1, 10)], []) == 'a'
    import shapely
    dum = shapely.box(40, 40, 60, 60)
    zm = zmensene([dum])
    assert pres_budovy([(0, 50), (100, 50)], zm) and not pres_budovy([(0, 0), (100, 0)], zm)
    assert len(budovy_u_trate([(0, 30), (100, 30)], [dum, shapely.box(40, 500, 60, 520)])) == 1
    g = _Mrizka()
    line, d = trasa(g, [(50, 50), (250, 50), (250, 250), (50, 250)])
    assert line and not d and line[0] == line[-1] and all(a != c for a, c in zip(line, line[2:])), d
    assert trasa(g, [(50, 50), (9999, 50)])[0] is None
    assert bez_otocek([(0, 0), (1, 0), (2, 0), (1, 0), (1, 1)]) == [(0, 0), (1, 0), (1, 1)]
    assert trasa(g, [(50, 50), (150, 50), (250, 50), (150, 50), (150, 150)], uzavrit=False)[0][-1] == (150.0, 150.0)
    # automatická smyčka z míst: dvě vzdálená místa mimo kotvu se vynechají, délka musí vyjít 1,5-3 km
    mista = [(100, 100), (300, 100), (300, 300), (100, 300), (200, 200), (5000, 5000)]
    ab = auto_body(g, mista, 6, 100.0)
    assert (5000, 5000) not in ab and len(ab) == 5, ab
    t, d = postav_trat(g, {'id': 'a', 'nazev': 'A', 'body': [(50, 50), (250, 50), (250, 250), (50, 250)]}, [], [], [])
    assert t and t['L'] == 800 and t['cp'][-1] == 800 and len(t['xy']) == len(t['pov']) == 161, d
    assert postav_trat(g, {'id': 'b', 'nazev': 'B', 'body': [(50, 50), (250, 50), (250, 250), (50, 250)]}, [shapely.box(100, 40, 120, 60)], [], [])[0] is None
    g = _Mrizka(100)
    t, d = postav_trat(g, {'id': 'c', 'nazev': 'C'}, [], [], [(200, 200), (700, 200), (700, 700), (200, 700), (9e5, 9e5)])
    assert t and t['L'] == 2000 and t['kola'] == 1, d
    t, d = postav_trat(g, {'id': 'd', 'nazev': 'D'}, [], [], [(200, 200), (300, 200), (300, 300), (200, 300)])
    assert t is None, d     # smyčka 400 m je kratší než 1,5 km
    g = _Mrizka()
    assert postav_trat(g, {'id': 'k', 'nazev': 'K', 'body': [(50, 50), (100, 50), (100, 100)], 'uzavrit': False}, [], [], [])[0] is None   # 100 m
    t, d = postav_trat(g, {'id': 'o', 'nazev': 'O', 'body': [(50, 50), (350, 50), (350, 150)], 'uzavrit': False, 'kola': 3}, [], [], [])
    assert t and t['kola'] == 1, d
    print('rallye hook OK')


if __name__ == '__main__':
    samotest()
