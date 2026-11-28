# podíl jehličnanů v lese z archivního ortofota ČÚZK snímaného bez listí (duben): jehličnan je tmavě zelený,
# holý listnáč šedohnědý. -> build/jehlicnany.png (0–255 = podíl jehličnanů mezi korunami lesa, po 10 m) + .json
# prep.py podle něj volí druh stromů v lese místo pevných 55 %. Bez snímku bez listí nic nevyrobí.
# spouštět z kořene repa po nastroje/les.py: python nastroje/les_druhy.py   (stažení ~2 min)
import json, os, subprocess, sys
import numpy as np
from scipy import ndimage as nd

M = 1.0          # m/px snímku: na podíl v porostu stačí, jednotlivé koruny nehledáme
B = 10.0         # m/px výstupu
T = 1500         # px dlaždice WMS
UA = 'izomapa-les/1.0'


def jehlicnan_px(rgb):
    """pixely snímku bez listí -> bool jehličnan (tmavá zelená). Stejné prahy jako stromy_orto.jehlicnan pro celou korunu"""
    a = np.asarray(rgb, np.float32); L = a.mean(-1)
    return (L < 85) & ((a[..., 1] - a[..., 0]) / (L + 10) > 0.07)


def podil(jehl, les, k):
    """podíl jehličnanů mezi lesními pixely v okně k × k (hladký, ať porosty nejsou pepř a sůl); bez lesa 0"""
    s_l = nd.uniform_filter(les.astype(np.float32), k)
    s_j = nd.uniform_filter((jehl & les).astype(np.float32), k)
    return np.where(s_l > 0.05, s_j / np.maximum(s_l, 1e-6), 0.0)


def main():
    sys.path.insert(0, '.')
    import geo
    from PIL import Image
    from nastroje.stromy_orto import WMS_ARCHIV, rok_bez_listi
    X0, Y0, X1, Y1 = geo.extent(geo.MARGIN + 20)                  # stejný rozsah jako nastroje/les.py
    rok = rok_bez_listi(*geo.to_lonlat((X0 + X1) / 2, (Y0 + Y1) / 2))
    if not rok: return print('ortofoto bez listí pro toto místo není, les zůstane s pevným podílem jehličnanů')
    W, H = int((X1 - X0) / M), int((Y1 - Y0) / M)
    img = np.zeros((H, W, 3), np.uint8); slozka = f'build/orto_bezlisti_les/{rok}'; os.makedirs(slozka, exist_ok=True)
    for ty in range(0, H, T):
        for tx in range(0, W, T):
            w, h = min(T, W - tx), min(T, H - ty); f = f'{slozka}/{tx}_{ty}_{w}x{h}.jpg'
            if not os.path.exists(f):
                lo0, la1 = geo.to_lonlat(X0 + tx * M, Y1 - ty * M); lo1, la0 = geo.to_lonlat(X0 + (tx + w) * M, Y1 - (ty + h) * M)
                url = f'{WMS_ARCHIV}&LAYERS={rok}&BBOX={la0},{lo0},{la1},{lo1}&WIDTH={w}&HEIGHT={h}&FORMAT=image/jpeg'
                if subprocess.run(['curl', '-s', '-f', '-m', '180', '-A', UA, '-o', f + '.part', url]).returncode:
                    print('CHYBA: snímek se nestáhl', f, file=sys.stderr); continue
                os.replace(f + '.part', f)
            with Image.open(f) as im: img[ty:ty + h, tx:tx + w] = np.asarray(im.convert('RGB'))[:h, :w]
    mx0, my1, mm = json.load(open('build/les_maska.json', encoding='utf-8'))['x0y1m']   # koruny z nastroje/les.py
    les = np.asarray(Image.open('build/les_maska.png').resize((W, H), Image.NEAREST)) > 0 \
        if (mx0, my1) == (X0, Y1) else None
    if les is None: return print('CHYBA: build/les_maska.png má jiný rozsah, spusť nejdřív nastroje/les.py', file=sys.stderr)
    p = podil(jehlicnan_px(img), les, int(40 / M))[::int(B / M), ::int(B / M)]
    Image.fromarray((p * 255).round().astype(np.uint8)).save('build/jehlicnany.png')
    json.dump({'x0y1m': [X0, Y1, B], 'rok': rok}, open('build/jehlicnany.json', 'w'))
    print(f'snímek bez listí {rok}, podíl jehličnanů v lese {float((jehlicnan_px(img) & les).sum() / max(les.sum(), 1)):.0%}')


if __name__ == '__main__':
    main()
