"""Ověření, jestli se pro stav hladiny jezera vyplatí družicová klasifikace Copernicus Water and Ice Cover (Sentinel-2, 20 m).

python nastroje/jezero_druzice.py [od] [do]      výchozí 2025-12-01 2026-02-28
  -> build/jezero_druzice/pozorovani.csv (snímek po snímku) a report.md (pokrytí po týdnech, nejdelší výpadek, citlivost hranic)

Je to jen ověřovací nástroj, mapa ho při běhu nepoužívá. Potřebuje bezplatný účet Copernicus Data Space a OAuth klienta
(Dashboard, User settings, OAuth clients) v proměnných prostředí CDSE_CLIENT_ID a CDSE_CLIENT_SECRET; účet si zakládá uživatel sám.
Dotazy na Sentinel Hub (katalog a Process API) jsem bez přístupu nemohl vyzkoušet naživo, vyhodnocení snímku (vyhodnot) má testy.

Vrstva WIC: 1 voda, 100 led (holý i zasněžený, nerozliší je), 205 mrak nebo stín, 254 ostatní, 255 bez dat.
WIC_QA: 0 vysoká až 3 minimální kvalita. Mrak ani chybějící pixel není voda.
"""
import csv, datetime, io, json, os, sys, urllib.parse, urllib.request
import numpy as np

KOLEKCE = 'byoc-4c770f75-303d-4b8e-bf6d-9ca148b34cfb'
TOKEN = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token'
KATALOG = 'https://sh.dataspace.copernicus.eu/catalog/v1/search'
PROCESS = 'https://sh.dataspace.copernicus.eu/process/v1'
VODA, LED = 1, 100
# pracovní hranice (zadání): rozhodnutí až od 70 % použitelných pixelů a 80% převahy jedné třídy; report vyhodnocuje jejich citlivost
MIN_POUZITELNYCH, PREVAHA, MAX_QA = 0.7, 0.8, 1
EVALSCRIPT = '''//VERSION=3
function setup(){return{input:["WIC","WIC_QA","dataMask"],output:{bands:3,sampleType:"UINT8"}}}
function evaluatePixel(s){return [s.WIC,s.WIC_QA,s.dataMask*255]}'''


def rozhodni(valid, ice, min_pouzitelnych=MIN_POUZITELNYCH, prevaha=PREVAHA):
    """podíl použitelných pixelů a podíl ledu mezi nimi -> voda | led | nezname (smíšený nebo málo pokrytý snímek je neurčitý)"""
    if valid is None or ice is None or valid < min_pouzitelnych: return 'nezname'
    return 'led' if ice >= prevaha else 'voda' if 1 - ice >= prevaha else 'nezname'


def vyhodnot(wic, qa, maska, max_qa=MAX_QA, **hranice):
    """rastr WIC, WIC_QA (None = chybí) a maska vnitřku jezera (bez pixelů u břehu) -> validFraction, iceFraction, stav
    Použitelný pixel = voda nebo led s kvalitou nejvýš max_qa. Bez vrstvy kvality se nerozhoduje (stav nezname)."""
    wic = np.asarray(wic); n = int(maska.sum())
    if not n: return {'validFraction': None, 'iceFraction': None, 'stav': 'nezname', 'qa': qa is not None}
    trida = (wic == VODA) | (wic == LED)
    ok = maska & trida & (np.asarray(qa) <= max_qa if qa is not None else True)
    valid = float(ok.sum()) / n
    ice = float((ok & (wic == LED)).sum()) / int(ok.sum()) if ok.any() else None
    return {'validFraction': round(valid, 4), 'iceFraction': None if ice is None else round(ice, 4),
            'stav': rozhodni(valid, ice, **hranice) if qa is not None else 'nezname', 'qa': qa is not None}


def maska_jezera(prstence, bbox, w, h):
    """obrys jezera ([lat, lon], první prstenec břeh, další ostrovy) do mřížky dotazu; okrajový pixel pryč (smíšený s břehem)"""
    from PIL import Image, ImageDraw
    from scipy.ndimage import binary_erosion
    lon0, lat0, lon1, lat1 = bbox
    px = lambda r: [((q[1] - lon0) / (lon1 - lon0) * w, (lat1 - q[0]) / (lat1 - lat0) * h) for q in r]
    m = Image.new('1', (w, h)); d = ImageDraw.Draw(m)
    d.polygon(px(prstence[0]), fill=1)
    for r in prstence[1:]: d.polygon(px(r), fill=0)
    return binary_erosion(np.asarray(m), iterations=1)


def _post(url, data, headers):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': 'izomapa-jezero/1.0', **headers})
    with urllib.request.urlopen(req, timeout=60) as r: return r.read()


def report(radky, od, do):
    """radky = [{datum, id, validFraction, iceFraction, stav}] -> text reportu (počty po týdnech, nejdelší výpadek, citlivost hranic)"""
    D = lambda s: datetime.date.fromisoformat(s[:10])
    urc = [r for r in radky if r['stav'] != 'nezname']
    out = [f'# Copernicus WIC nad jezerem, {od} až {do}', '', f'Snímků v katalogu: {len(radky)}, s rozhodnutím (voda nebo led): {len(urc)}.', '',
           '## Použitelná pozorování po týdnech', '', '| týden (ISO) | snímků | rozhodnutí | led | voda |', '|---|---|---|---|---|']
    tydny = {}
    for r in radky: tydny.setdefault('{}-W{:02d}'.format(*D(r['datum']).isocalendar()[:2]), []).append(r)
    for t in sorted(tydny):
        v = tydny[t]; out.append(f"| {t} | {len(v)} | {sum(r['stav'] != 'nezname' for r in v)} | {sum(r['stav'] == 'led' for r in v)} | {sum(r['stav'] == 'voda' for r in v)} |")
    dny = sorted({D(r['datum']) for r in urc}); body = [D(od)] + dny + [D(do)]
    mez = max(((b - a).days, a, b) for a, b in zip(body, body[1:]))
    out += ['', f'Nejdelší výpadek bez rozhodnutí: {mez[0]} dní ({mez[1]} až {mez[2]}).', '', '## Citlivost pracovních hranic', '',
            '| min. použitelných | převaha | rozhodnutí | led | voda |', '|---|---|---|---|---|']
    for mp in (0.5, 0.6, 0.7, 0.8, 0.9):
        for pv in (0.7, 0.8, 0.9):
            s = [rozhodni(r['validFraction'], r['iceFraction'], mp, pv) for r in radky]
            out.append(f"| {mp:.0%} | {pv:.0%} | {sum(x != 'nezname' for x in s)} | {s.count('led')} | {s.count('voda')} |")
    out += ['', 'Hranice jsou pracovní. Led ve WIC zahrnuje holý i zasněžený led. Stejnodenní shodu s pozemní fotkou tento report nedokládá.', '']
    return '\n'.join(out)


def main():
    a = sys.argv[1:]; od = a[0] if a else '2025-12-01'; do = a[1] if len(a) > 1 else '2026-02-28'
    cid, sec = os.environ.get('CDSE_CLIENT_ID'), os.environ.get('CDSE_CLIENT_SECRET')
    if not cid or not sec:
        sys.exit('Chybí CDSE_CLIENT_ID a CDSE_CLIENT_SECRET. Klasifikace WIC jde číst jen přes Sentinel Hub na Copernicus Data Space:\n'
                 'bezplatný účet na https://dataspace.copernicus.eu a OAuth klient v Dashboardu (User settings, OAuth clients).\n'
                 'Bez nich nástroj nic nestahuje; mapa ani její stavba ho nepotřebují.')
    from PIL import Image
    voda = json.load(open('assets/doplnky/lode.json', encoding='utf-8'))['voda']
    lat = [q[0] for q in voda[0]]; lon = [q[1] for q in voda[0]]
    bbox = [min(lon) - 0.002, min(lat) - 0.002, max(lon) + 0.002, max(lat) + 0.002]
    # mřížka ~20 m (rozlišení produktu), převzorkování nejbližším sousedem
    w = round((bbox[2] - bbox[0]) * 111320 * np.cos(np.radians(lat[0])) / 20); h = round((bbox[3] - bbox[1]) * 110574 / 20)
    m = maska_jezera(voda, bbox, w, h)
    tok = json.loads(_post(TOKEN, urllib.parse.urlencode({'grant_type': 'client_credentials', 'client_id': cid, 'client_secret': sec}).encode(),
                           {'Content-Type': 'application/x-www-form-urlencoded'}))['access_token']
    H = {'Authorization': f'Bearer {tok}', 'Content-Type': 'application/json'}
    feat, nxt = [], None
    while True:
        q = {'bbox': bbox, 'datetime': f'{od}T00:00:00Z/{do}T23:59:59Z', 'collections': [KOLEKCE], 'limit': 100, **({'next': nxt} if nxt else {})}
        r = json.loads(_post(KATALOG, json.dumps(q).encode(), H)); feat += r.get('features', []); nxt = (r.get('context') or {}).get('next')
        if not nxt: break
    radky = []
    for f in sorted(feat, key=lambda f: f['properties']['datetime']):
        t = f['properties']['datetime']; den = t[:10]
        body = {'input': {'bounds': {'bbox': bbox, 'properties': {'crs': 'http://www.opengis.net/def/crs/EPSG/0/4326'}},
                          'data': [{'type': KOLEKCE, 'dataFilter': {'timeRange': {'from': f'{den}T00:00:00Z', 'to': f'{den}T23:59:59Z'}},
                                    'processing': {'upsampling': 'NEAREST', 'downsampling': 'NEAREST'}}]},
                'output': {'width': w, 'height': h, 'responses': [{'identifier': 'default', 'format': {'type': 'image/png'}}]}, 'evalscript': EVALSCRIPT}
        a = np.asarray(Image.open(io.BytesIO(_post(PROCESS, json.dumps(body).encode(), H))).convert('RGB'))
        wic = np.where(a[..., 2] > 0, a[..., 0], 255)                    # mimo data = bez dat
        radky.append({'datum': t, 'id': f.get('id'), **vyhodnot(wic, a[..., 1], m)})
    os.makedirs('build/jezero_druzice', exist_ok=True)
    with open('build/jezero_druzice/pozorovani.csv', 'w', newline='', encoding='utf-8') as fo:
        wr = csv.DictWriter(fo, ['datum', 'id', 'validFraction', 'iceFraction', 'stav', 'qa']); wr.writeheader(); wr.writerows(radky)
    open('build/jezero_druzice/report.md', 'w', encoding='utf-8').write(report(radky, od, do))
    print(f'{len(radky)} snímků -> build/jezero_druzice/report.md')


if __name__ == '__main__':
    main()
