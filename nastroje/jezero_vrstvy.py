"""Stav hladiny jezera v zimním pohledu jako průhledné vrstvy nad zimními dlaždicemi (spouští ./jezero.sh).

python nastroje/jezero_vrstvy.py      -> build/<čtverec>/tiles_jezero_<stav>/ pro stavy voda, tenky, led, poprasek, snih, tani; vypíše čtverce s vrstvou

Zimní render kreslí jezero jednou barvou ledu. Vrstva vznikne přebarvením hotových zimních dlaždic: pixel uvnitř obrysu jezera
(assets/doplnky/lode.json, "voda"), který má barvu ledu na světle nebo ve stínu, dostane barvu nového povrchu se stejným osvětlením.
Mola, stromy, lodě a obrysy mají jiné barvy, takže zůstanou z podkladu a nic se u břehu neztratí. Nový 3D render není potřeba.
Vzory (krajový led, praskliny, návěje) jsou ve světových souřadnicích a v mřížce 0,2 m, takže na švu čtverců navazují.
Po novém renderu zimy je potřeba vrstvy vyrobit znovu (dělá postav.sh).
"""
import json, os, shutil, sys
import numpy as np
from PIL import Image, ImageDraw

STAVY = ('voda', 'tenky', 'led', 'poprasek', 'snih', 'tani')    # tenky = čerstvý led s vodou uprostřed, poprasek = led napůl pod sněhem, tani = mokrý led s vodou u břehů
LED = np.array([186, 210, 228.])                 # barva vody v zimní paletě prep.py (SEASON_PAL['winter']['water'])
STIN = np.array([120, 141, 172.]) / np.array([176, 199, 216.])    # led ve stínu / led na světle v renderu (změřeno na dlaždicích)
OKRAJ = 12.0                                     # m: o kolik smí hladina v renderu přesáhnout obrys z lode.json
Q = 0.2                                          # m: bod vzoru (jako kresby prohlížeče), u detailního rozlišení 2×2 pixely


def rodina(px):
    """pixely Nx3 -> (k, svetlo, stin): k = jas proti LED, svetlo/stin = pixel je led na světle / ve stínu (jinak cokoli jiného)"""
    px = px.astype(np.float32)
    def fit(b):
        k = (px / b).mean(1); return k, np.abs(px - k[:, None] * b).max(1) <= 1.5
    kl, sv = fit(LED.astype(np.float32)); ks, st = fit((LED * STIN).astype(np.float32))
    sv &= (kl > 0.3) & (kl < 1.1); st &= ~sv & (ks > 0.3) & (ks < 1.1)
    return np.where(st, ks, kl), sv, st


def _hash(a, b, s):
    h = (a.astype(np.int64) * 374761393 + b.astype(np.int64) * 668265263 + s * 2147483647) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / float(0x1000000)


def sum2(x, y, m, s):
    """plynulý šum 0–1 s oky m metrů (světové souřadnice, stejný ve všech čtvercích)"""
    fx, fy = x / m, y / m; x0, y0 = np.floor(fx), np.floor(fy); tx, ty = fx - x0, fy - y0
    tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
    return (_hash(x0, y0, s) * (1 - tx) + _hash(x0 + 1, y0, s) * tx) * (1 - ty) + (_hash(x0, y0 + 1, s) * (1 - tx) + _hash(x0 + 1, y0 + 1, s) * tx) * ty


def hrana_ker(x, y, m, s):
    """vzdálenost v metrech k nejbližší hraně ker o velikosti ~m (Voronoi z posunuté mřížky): rovné praskliny do mnohoúhelníků"""
    cx, cy = np.floor(x / m), np.floor(y / m)
    d1 = np.full(len(x), 1e9, np.float32); d2 = d1.copy()
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            ax, ay = cx + i, cy + j
            dd = np.hypot((ax + _hash(ax, ay, s)) * m - x, (ay + _hash(ax, ay, s + 100)) * m - y).astype(np.float32)
            d2 = np.where(dd < d1, d1, np.minimum(d2, dd)); d1 = np.minimum(d1, dd)
    return (d2 - d1) / 2


def povrch(stav, x, y, qx, qy, d):
    """barva povrchu před osvětlením a maska, kde vrstva kreslí (jinde zůstane led z podkladu)
    x, y světové metry, qx, qy celá čísla mřížky vzoru v rovině obrazu, d metry od břehu"""
    n = len(x); col = np.zeros((n, 3), np.float32); on = np.ones(n, bool)
    r1 = _hash(qx, qy, 1)                                    # zrno po bodech (rozklad přechodů)
    velky, stred = sum2(x, y, 90, 2), sum2(x, y, 26, 3)
    if stav == 'voda':
        kraj = 2.0 + 7.0 * sum2(x, y, 34, 4) + 2.5 * stred                # šířka krajového ledu: 2–11 m, místy skoro nic
        on = d > kraj                                                     # u břehu zůstává led z podkladu
        hl = np.where(d > 30 + 16 * velky + 6 * (r1 - 0.5), 0, 1)         # mělčina je světlejší, přechod rozložený zrnem
        col[:] = np.where(hl[:, None] == 1, (60, 100, 136), (44, 80, 116))
        tris = (d - kraj < 1.6 + 1.6 * stred) & on                        # ledová tříšť na hraně ledu
        col[tris & (r1 < 0.55)] = (150, 180, 204); col[tris & (r1 >= 0.82)] = (96, 136, 168)
        # vlnky: krátké vodorovné čárky v mřížce obrazu, víc na volné vodě
        bx = np.floor_divide(qx, 9); h = _hash(bx, qy, 5); L = 3 + np.floor(_hash(bx, qy, 6) * 5)
        vl = on & ~tris & (h < 0.05 + 0.04 * velky) & (np.mod(qx, 9) < L)
        col[vl & (h < 0.03)] = (82, 126, 160); col[vl & (h >= 0.03)] = (34, 66, 100)
    elif stav == 'led':
        # holý led: tmavší sklovitý, světlejší ojíněné plochy (průhledné = led z podkladu), bílé praskliny, u břehu bílý lem
        ojin = velky + 0.35 * (stred - 0.5) + 0.10 * (r1 - 0.5)
        on = ojin < 0.68
        col[:] = np.where((ojin < 0.30)[:, None], (126, 162, 192), (138, 172, 200))
        # praskliny = hrany ker (Voronoi): velké kry silnou čarou, uvnitř místy vlasové trhliny
        prask = (hrana_ker(x, y, 150, 7) < 0.45) | ((hrana_ker(x, y, 48, 8) < 0.2) & (sum2(x, y, 120, 13) > 0.55))
        col[prask] = (226, 238, 246); on |= prask
        bub = _hash(np.floor_divide(qx, 2), np.floor_divide(qy, 2), 9) < 0.004      # bublinky a jinovatka
        col[bub] = (206, 224, 238)
        lem = d < 1.5 + 3.0 * stred
        col[lem] = (222, 232, 242); on |= lem
    elif stav == 'tenky':
        # čerstvý tenký led: tmavý a sklovitý (prosvítá voda), uprostřed jezera ještě volná voda, u břehu první bílý lem
        col[:] = np.where((sum2(x, y, 140, 25) + 0.5 * (sum2(x, y, 45, 26) - 0.5) + 0.25 * (stred - 0.5) < 0.5)[:, None], (90, 126, 156), (97, 133, 161))
        volna = d - (165 + 80 * sum2(x, y, 300, 20) + 30 * (sum2(x, y, 70, 27) - 0.5) + 10 * (stred - 0.5))             # > 0: volná voda (daleko od břehu, nepravidelně)
        col[volna > 0] = (44, 80, 116)
        hr = (volna > -5) & (volna <= 0)                                              # roztřepená hrana ledu u volné vody
        col[hr & (r1 < 0.5)] = (150, 180, 204); col[hr & (r1 >= 0.8)] = (60, 100, 136)
        bx = np.floor_divide(qx, 9); h = _hash(bx, qy, 5)
        col[(volna > 0) & (h < 0.05) & (np.mod(qx, 9) < 3 + np.floor(_hash(bx, qy, 6) * 5))] = (72, 114, 148)   # vlnky
        col[(hrana_ker(x, y, 110, 21) < 0.14) & (volna < -8)] = (176, 200, 220)       # první vlasové praskliny
        lem = d < 1.0 + 2.0 * stred
        col[lem] = (214, 226, 238)
    elif stav == 'tani':
        # tání: šedý mokrý led s loužemi, tmavé rozmoklé praskliny, podél břehů už voda (břeh taje první), bez bílého lemu
        col[:] = np.where((velky < 0.5)[:, None], (140, 160, 178), (152, 170, 186))
        louze = sum2(x, y, 38, 22) + 0.5 * (sum2(x, y, 11, 23) - 0.5) + 0.12 * (r1 - 0.5)
        col[louze > 0.62] = (112, 138, 160); col[louze > 0.74] = (78, 110, 138)
        col[hrana_ker(x, y, 150, 7) < 0.7] = (84, 114, 142)
        kraj = 3.0 + 13.0 * sum2(x, y, 40, 24) + 3.0 * stred
        col[d < kraj] = (60, 100, 136)
        hr = (d >= kraj) & (d - kraj < 2.0)
        col[hr & (r1 < 0.5)] = (176, 194, 208)
    else:
        # sníh na ledu (poprasek: jen pruhy sněhu po větru, mezi nimi holý led jako ve stavu led): bílá plocha s návějemi po větru (protáhlé od SZ), vyfoukaná místa s holým ledem (průhledná)
        u, v = (x - y) * 0.7071, (x + y) * 0.7071                         # u podél větru, v napříč
        nav = sum2(u / 5.0, v, 9, 10) + 0.3 * (sum2(u / 3.0, v, 3.5, 11) - 0.5)
        vyf = sum2(u / 2.2, v, 60, 12) + 0.25 * (stred - 0.5) + 0.08 * (r1 - 0.5)
        if stav == 'poprasek':
            pruh = 0.45 * sum2(u / 4.0, v, 26, 14) + 0.40 * sum2(u / 2.0, v, 75, 15) + 0.15 * sum2(u / 3.0, v, 9, 16) + 0.06 * (r1 - 0.5)
            sn = (pruh > 0.50) | (d < 4)
            col, on = povrch('led', x, y, qx, qy, d)
            col[sn] = (228, 235, 245); col[sn & (nav > 0.62)] = (242, 246, 251); col[sn & (pruh < 0.52) & (d >= 4)] = (204, 218, 234)
            return col, on | sn
        on = (vyf < 0.75) | (d < 14)
        col[:] = (228, 235, 245)
        col[nav > 0.60] = (242, 246, 251); col[nav < 0.34] = (208, 220, 236)
        hrana = on & (vyf > 0.71) & (d >= 14) & (r1 < 0.5)                 # roztřepená hrana sněhu kolem holého ledu
        on &= ~hrana
        col[(d < 2.5) & (r1 < 0.6)] = (242, 246, 251)
    return col, on


def prebarvi(rgb, uvnitr, stav, x, y, qx, qy, d):
    """dlaždice RGB (HxWx3), maska obrysu jezera a souřadnice pixelů -> RGBA vrstva (průhledná mimo přebarvené pixely)"""
    out = np.zeros(rgb.shape[:2] + (4,), np.uint8)
    idx = np.nonzero(uvnitr.ravel())[0]
    if not len(idx): return out
    px = rgb.reshape(-1, 3)[idx]
    k, sv, st = rodina(px)
    led = sv | st
    if not led.any(): return out
    idx, k, st = idx[led], k[led], st[led]
    f = lambda a: a.ravel()[idx]
    col, on = povrch(stav, f(x), f(y), f(qx), f(qy), f(d))
    col = col * k[:, None] * np.where(st[:, None], STIN.astype(np.float32), 1)
    o = out.reshape(-1, 4)
    o[idx[on], :3] = np.clip(np.rint(col[on]), 0, 255); o[idx[on], 3] = 255
    return out


def main():
    sys.path.insert(0, '.')
    import geo, shapely
    from shapely.geometry import Polygon, box
    from scipy.ndimage import distance_transform_edt, map_coordinates
    zdroj = 'assets/doplnky/lode.json'
    if not geo.MESTO.get('jezero_vrstvy') or not os.path.exists(zdroj): return print('', end='')
    voda = json.load(open(zdroj, encoding='utf-8')).get('voda') or []
    if not voda: return
    P = Polygon([tuple(map(float, geo.to_local(q[1], q[0]))) for q in voda[0]]).buffer(0)
    PB = P.buffer(OKRAJ)
    H = geo.HALF
    ctverce = [c for c in sorted(geo.CHUNKS) if os.path.exists(f'{geo.chunk_dir(c)}/tiles_winter/info.json')
               and PB.intersects(box(geo.chunk_center(c)[0] - H, geo.chunk_center(c)[1] - H, geo.chunk_center(c)[0] + H, geo.chunk_center(c)[1] + H))]
    if not ctverce: return
    # vzdálenost od břehu: skutečná voda z textur terénu všech jezerních čtverců, po 1 m, jedna mapa pro celé jezero (šev navazuje)
    x0, y0, x1, y1 = [float(v) for v in PB.buffer(20).bounds]; x0, y0 = np.floor(x0), np.floor(y0)
    W_, H_ = int(np.ceil(x1 - x0)), int(np.ceil(y1 - y0))
    maska = np.zeros((H_, W_), bool); hladiny = []
    for c in ctverce:
        D = geo.chunk_dir(c); cx, cy = geo.chunk_center(c)
        t = np.asarray(Image.open(f'{D}/ground_winter.png').convert('RGB'))
        w = Image.fromarray(((t == LED.astype(np.uint8)).all(2) * 255).astype(np.uint8)).resize((int(2 * H), int(2 * H)), Image.Resampling.BOX)
        w = np.asarray(w) > 127                                          # řádek 0 = sever
        ox, oy = int(round(cx - H - x0)), int(round(y1 - (cy + H)))      # do mapy s řádkem 0 na severu (y1)
        a0, a1, b0, b1 = max(0, ox), min(W_, ox + w.shape[1]), max(0, oy), min(H_, oy + w.shape[0])
        if a1 > a0 and b1 > b0: maska[b0:b1, a0:a1] |= w[b0 - oy:b1 - oy, a0 - ox:a1 - ox]
        sc = json.load(open(f'{D}/scene.json')); n, st = sc['n'], sc['step']
        gx, gy = np.meshgrid(cx - H + np.arange(n) * st, cy + H - np.arange(n) * st)
        ins = shapely.contains_xy(P.buffer(-10), gx, gy)
        if ins.any(): hladiny.append(np.asarray(sc['heights'], float).reshape(n, n)[ins])
    obr = Image.new('1', (W_, H_)); kr = ImageDraw.Draw(obr)
    for g in (PB.geoms if PB.geom_type != 'Polygon' else [PB]): kr.polygon([(px - x0, y1 - py) for px, py in g.exterior.coords], fill=1)
    maska &= np.asarray(obr)
    podil = maska.sum() / max(1.0, P.area)
    if podil < 0.7: sys.exit(f'jezero_vrstvy: voda v texturách terénu pokrývá jen {podil:.0%} obrysu z {zdroj}; nesedí obrys, nebo barva vody v zimní paletě (LED)')
    dist = distance_transform_edt(maska).astype(np.float32)
    z = float(np.median(np.concatenate(hladiny)))                        # výška hladiny (jezero je v terénu rovné)
    # pixel obrazu -> svět při výšce z: vx = x·A[0,0] + y·A[0,1] + z·b[0] (geo.view: bod [x, h, -y])
    CX, CY = geo.CAM_X, geo.CAM_Y
    A = np.array([[CX[0], -CX[2]], [CY[0], -CY[2]]]); Ai = np.linalg.inv(A); bz = np.array([CX[1], CY[1]]) * z
    hotove = []
    for c in ctverce:
        D = geo.chunk_dir(c); info = json.load(open(f'{D}/tiles_winter/info.json'))
        if os.path.exists(f'{D}/tiles_winter/rozpracovano'): sys.exit(f'{D}/tiles_winter: render neskončil')
        I = geo.Image2D(info); T, mpp = info['tile'], info['mpp']
        ring = []
        for g in (PB.geoms if PB.geom_type != 'Polygon' else [PB]):
            ex, ey = np.array(g.exterior.coords).T; px, py, _ = I.px(ex, ey, np.full(len(ex), z)); ring.append(np.stack([px, py], 1))
        vse = np.concatenate(ring); i0, j0 = np.floor(vse.min(0) / T).astype(int); i1, j1 = np.floor(vse.max(0) / T).astype(int)
        for s in STAVY: shutil.rmtree(f'{D}/tiles_jezero_{s}', ignore_errors=True)
        need = {s: [] for s in STAVY}
        for i in range(max(0, i0), min(info['cols'] - 1, i1) + 1):
            for j in range(max(0, j0), min(info['rows'] - 1, j1) + 1):
                f = f'{D}/tiles_winter/{i}_{j}.png'
                if not os.path.exists(f): continue
                m = Image.new('1', (T, T)); kr = ImageDraw.Draw(m)
                for r in ring: kr.polygon([(float(a - i * T), float(b - j * T)) for a, b in r], fill=1)
                m = np.asarray(m)
                if not m.any(): continue
                im = Image.open(f); rgb = np.asarray(im.convert('RGB'))
                m = m[:rgb.shape[0], :rgb.shape[1]] & (np.asarray(im.convert('RGBA'))[..., 3] > 0)
                py_, px_ = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
                vx, vy = info['x0'] + (px_ + i * T + 0.5) * mpp, info['y1'] - (py_ + j * T + 0.5) * mpp
                x = Ai[0, 0] * (vx - bz[0]) + Ai[0, 1] * (vy - bz[1]); y = Ai[1, 0] * (vx - bz[0]) + Ai[1, 1] * (vy - bz[1])
                d = map_coordinates(dist, [(y1 - y).ravel() - 0.5, (x - x0).ravel() - 0.5], order=1, mode='nearest').reshape(x.shape)
                qx, qy = np.floor(vx / Q).astype(np.int64), np.floor(vy / Q).astype(np.int64)
                for s in STAVY:
                    o = prebarvi(rgb, m, s, x, y, qx, qy, d)
                    if not o[..., 3].any(): continue
                    os.makedirs(f'{D}/tiles_jezero_{s}', exist_ok=True)
                    Image.fromarray(o, 'RGBA').save(f'{D}/tiles_jezero_{s}/{i}_{j}.png'); need[s].append(f'{i}_{j}')
        for s in STAVY:
            if need[s]: json.dump({**info, 'mode': f'jezero_{s}', 'need': need[s]}, open(f'{D}/tiles_jezero_{s}/info.json', 'w'))
        if any(need.values()):
            hotove.append(f'{c[0]},{c[1]}'); print(f'jezero {c}: dlaždic ' + ', '.join(f'{s} {len(need[s])}' for s in STAVY), file=sys.stderr)
    print(' '.join(hotove))


if __name__ == '__main__':
    main()
