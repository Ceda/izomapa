# čerstvé paseky: kde byl na archivním ortofotu ČÚZK les a na dnešním už není (těžba za poslední ~2 roky).
# Porovnává build/orto_cele.jpg (dnešní ortofoto po 2 m z nastroje/les.py) s archivním snímkem stejného rozsahu.
# -> assets/paseky.json {"rok": [archiv, dnes], "paseky": [{"q": [[lat, lon], …], "ha": …}]}
#    Doplněk tezba (ilustrační těžba dřeva) z nich bere pracoviště.
#    + build/paseky_kontrola.jpg (dnešní ortofoto, červeně paseky) na kontrolu.
# spouštět z kořene repa po nastroje/les.py: python nastroje/paseky.py [rok_archivu]   (stažení ~2 min)
import json, os, subprocess, sys
import numpy as np
from scipy import ndimage as nd

M = 2.0            # m/px, stejně jako nastroje/les.py
T = 1500
UA = 'izomapa-paseky/1.0'
MIN_M2 = 1500      # menší holina je spíš polom, stín nebo chyba barvy


def koruny(rgb):
    """hrubá maska korun (tmavá zeleň, zrnitá), vyhlazená po 10 m; stejný snímek → stejné prahy pro oba roky"""
    a = rgb.astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]; L = a.mean(2)
    k = (L < 85) & (g >= r - 4) & (g >= b - 8)
    return nd.uniform_filter(k.astype(np.float32), 5)


def zmena(stary, novy):
    """bool: tehdy les (≥ 70 % korun v okolí 10 m), dnes holina (≤ 20 % korun a o 25 jasu světlejší)"""
    js = nd.uniform_filter(stary.astype(np.float32).mean(2), 5); jn = nd.uniform_filter(novy.astype(np.float32).mean(2), 5)
    m = (koruny(stary) >= 0.7) & (koruny(novy) <= 0.2) & (jn - js > 25)
    return nd.binary_opening(m, np.ones((3, 3)))                  # pryč osamělé pixely (posun snímků, stíny)


def plochy(m, min_px):
    """souvislé plochy masky aspoň min_px: [(label, počet px)]; díry zaplní, ať obrys nemá tisíc zubů"""
    lab, n = nd.label(nd.binary_closing(m, np.ones((5, 5))))
    pocty = nd.sum(np.ones_like(lab), lab, range(1, n + 1))
    return lab, [(i + 1, int(c)) for i, c in enumerate(pocty) if c >= min_px]


def les_v_datech(geo, X0, Y1, W, H):
    """bool maska W × H: les a háj z Overture (data_all/land.parquet, OSM landuse/natural); paseka zůstává v datech lesem"""
    import pyarrow.parquet as pq, shapely
    from PIL import Image, ImageDraw
    im = Image.new('1', (W, H)); d = ImageDraw.Draw(im)
    px = lambda c: [((x - X0) / M, (Y1 - y) / M) for x, y in (geo.to_local(lo, la) for lo, la in c)]
    for r in pq.read_table('data_all/land.parquet', columns=['class', 'geometry']).to_pylist():
        if r['class'] not in ('forest', 'wood'): continue
        g = shapely.from_wkb(r['geometry'])
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type != 'Polygon': continue
            d.polygon(px(p.exterior.coords), fill=1)
            for h in p.interiors: d.polygon(px(h.coords), fill=0)
    return np.asarray(im, bool)


def _test():
    a = np.full((60, 60, 3), (40, 70, 40), np.uint8)              # samý les
    b = a.copy(); b[10:40, 10:40] = (150, 140, 110)                # dnes holina 60 × 60 m
    lab, P = plochy(zmena(a, b), MIN_M2 / M / M)
    assert len(P) == 1 and 700 < P[0][1] < 1000, P
    assert not zmena(a, a).any()


def main():
    sys.path.insert(0, '.')
    import geo, shapely
    from PIL import Image
    from nastroje.stromy_orto import WMS_ARCHIV
    Image.MAX_IMAGE_PIXELS = None
    rok = sys.argv[1] if len(sys.argv) > 1 else '2023'
    X0, Y0, X1, Y1 = geo.extent(geo.MARGIN + 20)                  # stejný rozsah jako nastroje/les.py
    if json.load(open('build/les_maska.json'))['x0y1m'] != [X0, Y1, M]:
        sys.exit('build/orto_cele.jpg má jiný rozsah, spusť nejdřív nastroje/les.py')
    novy = np.asarray(Image.open('build/orto_cele.jpg').convert('RGB')); H, W = novy.shape[:2]
    stary = np.zeros_like(novy); slozka = f'build/orto_archiv/{rok}'; os.makedirs(slozka, exist_ok=True)
    for ty in range(0, H, T):
        for tx in range(0, W, T):
            w, h = min(T, W - tx), min(T, H - ty); f = f'{slozka}/{round(X0 + tx * M)}_{round(Y1 - ty * M)}_{w}x{h}.jpg'
            if not os.path.exists(f):
                lo0, la1 = geo.to_lonlat(X0 + tx * M, Y1 - ty * M); lo1, la0 = geo.to_lonlat(X0 + (tx + w) * M, Y1 - (ty + h) * M)
                url = f'{WMS_ARCHIV}&LAYERS={rok}&BBOX={la0},{lo0},{la1},{lo1}&WIDTH={w}&HEIGHT={h}&FORMAT=image/jpeg'
                if subprocess.run(['curl', '-s', '-f', '-m', '180', '-A', UA, '-o', f + '.part', url]).returncode:
                    sys.exit(f'archivní ortofoto {rok} se nestáhlo: {f}')
                os.replace(f + '.part', f)
            with Image.open(f) as im: stary[ty:ty + h, tx:tx + w] = np.asarray(im.convert('RGB'))[:h, :w]
    m = zmena(stary, novy) & les_v_datech(geo, X0, Y1, W, H)   # jen v lese z dat: sklizené pole by vypadalo jako paseka
    lab, P = plochy(m, MIN_M2 / M / M)
    out = []
    for i, c in P:
        ys, xs = np.nonzero(lab == i)
        pts = shapely.MultiPoint(np.c_[X0 + (xs + 0.5) * M, Y1 - (ys + 0.5) * M])
        g = pts.buffer(M * 0.75, quad_segs=1).union_all() if hasattr(pts, 'union_all') else shapely.unary_union(pts.buffer(M * 0.75, quad_segs=1))
        g = (max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g).simplify(M)
        out.append({'q': [[round(la, 6), round(lo, 6)] for lo, la in (geo.to_lonlat(x, y) for x, y in g.exterior.coords)], 'ha': round(c * M * M / 1e4, 2)})
    out.sort(key=lambda p: -p['ha'])
    os.makedirs('assets', exist_ok=True)
    json.dump({'rok': [int(rok), 2025], 'paseky': out}, open('assets/paseky.json', 'w', encoding='utf-8'), ensure_ascii=False)
    kon = novy.copy(); sel = np.isin(lab, [i for i, _ in P])
    kon[sel] = (kon[sel] * 0.4 + np.array([255, 0, 0]) * 0.6).astype(np.uint8)
    Image.fromarray(kon).save('build/paseky_kontrola.jpg', quality=80)
    print(f'archiv {rok} → dnes: {len(out)} pasek, celkem {sum(p["ha"] for p in out):.1f} ha; největší {[p["ha"] for p in out[:8]]}')


if __name__ == '__main__':
    _test() if '--test' in sys.argv else main()
