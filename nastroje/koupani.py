# kvalita koupací vody u pláží v mapě -> assets/doplnky/koupani.json (kreslí doplněk doplnky/koupani)
# zdroje: 1) celostátní přehled MZd koupaci-vody.cz: jeho ArcGIS (geoportal.mzcr.cz, KoupaciVody_View) dává polohu,
#            datum a stupeň (1–5) posledního odběru pro celé Česko; není to publikované API, jen backend té aplikace
#         2) KHS Libereckého kraje (khslbc.cz, HTML stránka): k místům v Libereckém kraji navíc teplotu vody a poznámku
#            (sinice, vodní květ, snížená průhlednost, zákaz koupání); jiné KHS zatím parser nemá
# Jsou to periodické odběry (zhruba po týdnu až dvou v sezóně), ne živé měření. Spouštět ručně v sezóně z kořene repa:
#   python nastroje/koupani.py        (self-check bez sítě: python nastroje/koupani.py --test)
# Když se nic nenajde nebo se stránka změní, skončí chybou a starý soubor nepřepíše.
import datetime, html, json, os, re, subprocess, sys, unicodedata; sys.path.insert(0, '.')

MZD = 'https://geoportal.mzcr.cz/server/rest/services/VerejneAplikace/KoupaciVody_View/MapServer/0/query'
KHS = 'https://www.khslbc.cz'
KHS_SEZNAM = KHS + '/hygiena-obecna-a-komunalni/koupaci-sezona-seznam'
UA = 'izomapa-koupani/1.0'


def stahni(url, *args):
    return subprocess.run(['curl', '-s', '-f', '-m', '60', '-A', UA, *args, url], check=True, capture_output=True, text=True).stdout


def datum(s):
    """'24. 8. 2026' i '24.08.2026' -> '2026-08-24', jinak None"""
    m = re.fullmatch(r'\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*', s or '')
    if not m: return None
    try: return datetime.date(int(m[3]), int(m[2]), int(m[1])).isoformat()
    except ValueError: return None


def mzd_mista(features):
    """prvky z ArcGIS (f=json, outSR=4326) -> [{nazev, lat, lon, datum, stupen, kraj}]"""
    out = []
    for f in features:
        a, g = f.get('attributes') or {}, f.get('geometry') or {}
        try: lat, lon = float(g['y']), float(g['x'])
        except (KeyError, TypeError, ValueError): continue
        st = str(a.get('lastEvaluationResult') or '')
        out.append({'nazev': str(a.get('title') or '').strip()[:80], 'lat': round(lat, 6), 'lon': round(lon, 6),
                    'datum': datum(a.get('lastEvaluationDate')), 'stupen': int(st) if st in ('1', '2', '3', '4', '5') else None,
                    'kraj': a.get('province') or ''})
    return [m for m in out if m['nazev']]


def khs_parse(t):
    """HTML seznamu KHS Liberec -> {slug: {nazev, odber}}; odber = nejnovější {datum, stupen, teplota, pozn} nebo None"""
    out = {}
    for blok in re.split(r'(?=<li><a href="/koupaci-sezona/)', t)[1:]:          # po <li>: místo bez odběru (Harcov) nesmí vzít cizí
        m = re.match(r'<li><a href="/koupaci-sezona/([a-z0-9-]+)">([^<]+)</a>', blok)
        if not m: continue
        blok = blok.split('</li>')[0]
        odbery = []
        for ico, dat, txt in re.findall(r'water-(\d)\.webp"[^>]*>.*?<div class="dat">([^<]*)</div><div class="txt">([^<]*)</div>', blok, re.S):
            d, txt = datum(dat), html.unescape(txt).strip()
            if not d: continue
            tm = re.search(r'teplota vody\s*(\d+(?:,\d+)?)\s*°C', txt)
            pozn = re.sub(r'^\s*teplota vody\s*\d+(?:,\d+)?\s*°C\s*,?\s*', '', txt).strip()
            odbery.append({'datum': d, 'stupen': int(ico) if ico in ('1', '2', '3', '4', '5') else None,
                           'teplota': float(tm[1].replace(',', '.')) if tm else None, 'pozn': pozn[:120] or None})
        out[m[1]] = {'nazev': html.unescape(m[2]).strip(), 'odber': max(odbery, key=lambda o: o['datum']) if odbery else None}
    return out


def slova(s):
    s = unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()
    return {w for w in re.findall(r'[a-z0-9]+', s) if len(w) > 1}


def sparuj(nazev, khs):
    """slug KHS s nejpodobnějším názvem (Jaccard slov bez diakritiky, aspoň 0,6), jinak None;
    „Kluček“ x „Klůček“, „pláž hotelu Port“ x „pláž u hotelu Port“ se spárují, „Borný“ x „Doksy“ ne"""
    a, best, bs = slova(nazev), None, 0.6
    for slug, k in khs.items():
        b = slova(k['nazev'])
        s = len(a & b) / len(a | b) if a | b else 0
        if s >= bs: best, bs = slug, s
    return best


def spoj(mista, khs):
    """místa MZd doplněná o teplotu a poznámku z KHS, když je odběr KHS aspoň tak čerstvý jako ten v MZd"""
    out, pouzite = [], set()
    for m in mista:
        r = {'nazev': m['nazev'], 'lat': m['lat'], 'lon': m['lon'], 'datum': m['datum'], 'stupen': m['stupen'],
             'teplota': None, 'pozn': None, 'zdroj': 'mzd', 'url': 'https://www.koupaci-vody.cz/'}
        slug = sparuj(m['nazev'], khs) if khs else None
        if slug in pouzite: slug = None                # dvě místa MZd na jedno místo KHS: druhé bez cizí teploty
        pouzite.add(slug)
        o = slug and khs[slug]['odber']
        if slug: r.update(url=f'{KHS}/koupaci-sezona/{slug}', zdroj='khs', nazev=khs[slug]['nazev'])
        if o and (not m['datum'] or o['datum'] >= m['datum']):
            r.update(datum=o['datum'], stupen=o['stupen'], teplota=o['teplota'], pozn=o['pozn'])
        out.append(r)
    return sorted(out, key=lambda r: r['nazev'])


def _test():
    t = open('tests/vzorky/khs_koupani.html', encoding='utf-8').read()
    k = khs_parse(t)
    assert k['vodni-nadrz-harcov']['odber'] is None, k['vodni-nadrz-harcov']
    assert k['machovo-jezero-doksy'] == {'nazev': 'Máchovo jezero – Doksy', 'odber': {'datum': '2026-08-24', 'stupen': 3, 'teplota': 21.3, 'pozn': 'výskyt sinic'}}
    assert k['hamr-na-jezere']['odber'] == {'datum': '2026-08-24', 'stupen': 5, 'teplota': None, 'pozn': 'zákaz koupání'}, k['hamr-na-jezere']
    assert k['vodni-nadrz-mseno-jablonec-nad-nisou']['odber']['teplota'] == 19.7
    assert sparuj('Máchovo jezero - pláž hotelu Port', k) == 'machovo-jezero-plaz-u-hotelu-port'
    assert sparuj('Máchovo jezero - Borný', k) is None and sparuj('Máchovo jezero - Doksy', k) == 'machovo-jezero-doksy'
    assert sparuj('Máchovo jezero - Kluček', {'machovo-jezero-klucek': {'nazev': 'Máchovo jezero – Klůček'}}) == 'machovo-jezero-klucek'
    m = mzd_mista([{'attributes': {'title': 'Máchovo jezero - Doksy', 'lastEvaluationDate': '17.08.2026', 'lastEvaluationResult': '2'},
                    'geometry': {'x': 14.6467, 'y': 50.5753}}, {'attributes': {'title': 'Bez polohy'}, 'geometry': None}])
    assert len(m) == 1 and m[0]['datum'] == '2026-08-17' and m[0]['stupen'] == 2
    r = spoj(m, k)[0]
    assert sorted(x['zdroj'] for x in spoj(m + m, k)) == ['khs', 'mzd']
    assert (r['datum'], r['stupen'], r['teplota'], r['zdroj']) == ('2026-08-24', 3, 21.3, 'khs') and r['url'].endswith('/machovo-jezero-doksy')
    print('self-check OK')


if __name__ == '__main__':
    if '--test' in sys.argv: _test(); sys.exit()
    import geo
    x0, y0, x1, y1 = geo.extent(geo.MARGIN + 20)
    lo0, la0 = geo.to_lonlat(x0, y0); lo1, la1 = geo.to_lonlat(x1, y1)
    d = json.loads(stahni(MZD, '-G', '--data-urlencode', f'geometry={lo0},{la0},{lo1},{la1}', '--data-urlencode', 'geometryType=esriGeometryEnvelope',
                          '--data-urlencode', 'inSR=4326', '--data-urlencode', 'outSR=4326', '--data-urlencode', 'spatialRel=esriSpatialRelIntersects',
                          '--data-urlencode', 'outFields=title,lastEvaluationDate,lastEvaluationResult,province', '--data-urlencode', 'f=json'))
    if 'error' in d: sys.exit(f'MZd: {d["error"]}')
    mista = mzd_mista(d.get('features') or [])
    if not mista: sys.exit('MZd: v mapě není žádné sledované koupací místo, soubor nepřepisuji')
    khs = {}
    if any('Libereck' in m['kraj'] for m in mista):
        khs = khs_parse(stahni(KHS_SEZNAM))
        if not khs: sys.exit('KHS: stránka se změnila (žádné místo), soubor nepřepisuji')
    out = {'stazeno': datetime.date.today().isoformat(), 'mista': spoj(mista, khs)}
    os.makedirs('assets/doplnky', exist_ok=True)
    tmp = 'assets/doplnky/koupani.json.tmp'
    json.dump(out, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    os.replace(tmp, 'assets/doplnky/koupani.json')
    for r in out['mista']:
        print(f"{r['nazev']}: {r['datum']} stupeň {r['stupen']}, {r['teplota']} °C, {r['pozn'] or '-'} ({r['zdroj']})")
