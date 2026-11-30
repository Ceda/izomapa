# odhad plotů u domů z katastru: parcely RÚIAN (ČÚZK, CC BY 4.0, druh pozemku a způsob využití), bez registrace, jen pro Česko
# -> assets/ploty_odhad.json: [{"k": "fence" | "hedge", "q": [[lat, lon], ...]}]; prep.py je přidá ke skutečným plotům z Overture
# spouštět z kořene repa: python nastroje/ploty.py [výstup.json]   (parcely se stahují po čtvercích do build/ploty/, po přerušení pokračuje)
import glob, json, os, subprocess, sys, urllib.parse, zlib; sys.path.insert(0, '.')
import geo, numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.ops import substring, unary_union

URL = 'https://ags.cuzk.gov.cz/arcgis/rest/services/RUIAN/Prohlizeci_sluzba_nad_daty_RUIAN/MapServer/5/query?'
D = 'build/ploty/'
KROK = 1000
POZEMEK = (5, 13)          # druh pozemku: zahrada, zastavěná plocha a nádvoří
# zahrada u domu bývá v katastru i jako orná půda (2), sad (6), travní porost (7) nebo ostatní plocha zeleň / jiná (14 + 19, 26)
ZAHRADA = {5, 2, 6, 7}; ZAHRADA_14 = (19, 26); MAX_ZAHRADA = 2500
ULICE = (16, 17)           # způsob využití: silnice, ostatní komunikace
DUM = (30, 400)            # plocha budovy, která se počítá jako dům (m²); kůlna ani hala ne
MAX_POZEMEK = 5000         # větší areály (hotely, firmy) se neoplocují
DOVNITR = 0.3              # plot do ulice o kus dovnitř parcely
BRANA = 3.0
ODSTUP = 3.0               # skutečný plot, živý plot nebo zeď z dat má přednost
MIN_KUS = 1.5
PAS = 8.0
RW = {'motorway': 18, 'trunk': 12, 'primary': 10, 'secondary': 9, 'tertiary': 8, 'residential': 6, 'unclassified': 6,
      'living_street': 5, 'service': 3.6, 'unknown': 3}   # jako RW v prep.py, jen pojízdné
SIDEWALK = {'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified'}   # jako v prep.py: chodník do w/2 + 1,9 m
CHODNIK = 2.1
SKRYT = ('fence', 'hedge', 'wall', 'retaining_wall')


def h(*k):
    """deterministický hash (hash() řetězců se mezi běhy mění)"""
    return zlib.crc32(':'.join(map(str, k)).encode())


def kusy(g):
    """LineString kusy libovolné geometrie, spojené na společných koncích"""
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    ls = [q for q in getattr(g, 'geoms', []) if q.geom_type in ('LineString', 'MultiLineString')]
    m = shapely.line_merge(unary_union(ls)) if ls else g
    return [m] if m.geom_type == 'LineString' else [q for q in getattr(m, 'geoms', []) if q.geom_type == 'LineString']


def pozemky(parcely, budovy):
    """parcely: [(id, druh, využití, polygon)], budovy: [polygon] -> {id: polygon pozemku domu}.
    Jádro je zahrada nebo zastavěná plocha s domem; zahrada bez domu (do MAX_ZAHRADA) se přidá k jádru, se kterým sdílí
    nejdelší hranici (zastavěná parcela bývá jen půdorys domu nebo díra v zahradě, mezi nimi plot nepatří)."""
    sb = STRtree(budovy)

    def dum(p):
        return any(DUM[0] <= budovy[j].area <= DUM[1] and p.intersection(budovy[j]).area > 0.5 * budovy[j].area for j in sb.query(p))
    jadra = {pid: g for pid, druh, _, g in parcely if druh in POZEMEK and dum(g)}
    ids = list(jadra); sj = STRtree([jadra[i] for i in ids]); cleni = {i: [jadra[i]] for i in ids}
    for pid, druh, zv, g in parcely:
        if pid in jadra or g.area > MAX_ZAHRADA or not (druh in ZAHRADA or druh == 14 and zv in ZAHRADA_14): continue
        best, delka = None, 2.0
        for j in sj.query(g.buffer(0.3)):
            d = g.boundary.intersection(jadra[ids[j]].buffer(0.3)).length
            if d > delka: best, delka = ids[j], d
        if best is not None: cleni[best].append(g)
    out = {}
    for i, gs in cleni.items():
        p = unary_union([q.buffer(0.1) for q in gs]).buffer(-0.1)      # sliti parcel, které nesdílejí přesně body
        if p.geom_type == 'MultiPolygon': p = max(p.geoms, key=lambda q: q.area)
        if p.area <= MAX_POZEMEK: out[i] = shapely.Polygon(p.exterior)
    return out


def do_ulice(poz, ulice, pas=None):
    """hranice pozemku posunutá o DOVNITR dovnitř, kde sousedí s parcelou komunikace (ulice: polygon);
    pas = silnice s chodníkem, jak ji kreslí prep.py: katastr bývá užší, plot pak vede podél okraje chodníku"""
    v = poz.buffer(-DOVNITR, join_style='mitre')
    if pas is not None: v = v.difference(pas.buffer(DOVNITR)); ulice = unary_union([ulice, pas])
    if v.is_empty: return []
    return kusy(v.boundary.intersection(ulice.buffer(DOVNITR + 0.8)))


def odecti(ls, maska):
    return [q for l in ls for q in kusy(l.difference(maska)) if q.length >= MIN_KUS] if maska is not None else ls


def brana(ls, bod):
    """mezera BRANA na nejdelším kusu, co nejblíž k bodu (domu); kratší kus zůstane celý"""
    if not ls: return ls
    i = max(range(len(ls)), key=lambda k: ls[k].length); l = ls[i]
    if l.length < BRANA + 2 * MIN_KUS: return ls
    d = min(max(l.project(bod), BRANA / 2 + MIN_KUS), l.length - BRANA / 2 - MIN_KUS)
    return ls[:i] + [substring(l, 0, d - BRANA / 2), substring(l, d + BRANA / 2, l.length)] + ls[i + 1:]


def odhad(parcely, budovy, silnice, voda, ploty, stat=None):
    """vše v metrech; silnice: [(čára, šířka i s chodníky, má chodník)], voda: [geometrie], ploty: [čára] z dat -> [(druh, čára)]"""
    stat = stat if stat is not None else {}
    poz = pozemky(parcely, budovy)
    ul = [g for _, _, zv, g in parcely if zv in ULICE]
    if silnice:                     # mezi pozemkem a silnicí bývá pás zeleně nebo jiné plochy: i ten do PAS m od okraje silnice
        okraj = [l.buffer(w / 2 + PAS) for l, w, _ in silnice]; so = STRtree(okraj)
        vp = list(poz.values()); sv = STRtree(vp)
        for _, druh, zv, g in parcely:
            bod = g.representative_point()
            if druh == 14 and zv not in ULICE and not any(vp[j].contains(bod) for j in sv.query(bod)):   # ne zahrada pozemku
                m = [okraj[j] for j in so.query(g)]
                if m: ul.append(g.intersection(unary_union(m)))
    su = STRtree(ul)
    masky = {'budova': [b.buffer(0.5) for b in budovy], 'silnice': [l.buffer(w / 2) for l, w, _ in silnice],
             'voda': [g.buffer(0.5) for g in voda], 'plot z dat': [l.buffer(ODSTUP) for l in ploty]}
    stromy = {k: (STRtree(v), v) for k, v in masky.items() if v}
    sr = STRtree([l for l, _, _ in silnice]) if silnice else None

    def cisti(ls):
        for k, (t, gs) in stromy.items():
            if not ls: break
            m = [gs[j] for j in t.query(unary_union(ls))]
            pred = sum(q.length for q in ls); ls = odecti(ls, unary_union(m) if m else None)
            stat[k] = stat.get(k, 0) + pred - sum(q.length for q in ls)
        return ls
    out = []; ids = sorted(poz); s_ulici = 0
    for i in ids:
        p = poz[i]; blizko = [ul[j] for j in su.query(p.buffer(1.5))]
        pas = [masky['silnice'][j] for j in stromy['silnice'][0].query(p) if silnice[j][2]] if silnice else []
        ls = do_ulice(p, unary_union(blizko), unary_union(pas) if pas else None) if blizko or pas else []
        ls = cisti(ls)
        if ls: s_ulici += 1
        vjezd = sr is not None and any(p.intersects(silnice[j][0]) for j in sr.query(p))   # cesta vjíždí na pozemek = mezera už je
        if not vjezd: ls = brana(ls, p.centroid)
        k = 'hedge' if h(i) % 5 == 0 else 'fence'
        out += [(k, q) for q in ls if q.length >= MIN_KUS]   # jen do ulice: ploty mezi sousedy z izometrie rozkouskují obraz
    stat['pozemků'] = len(poz); stat['s plotem do ulice'] = s_ulici
    return out


def stahni(x0, y0, x1, y1):
    f = f'{D}{round(x0)}_{round(y0)}.json'
    if not os.path.exists(f):
        lo0, la0 = geo.to_lonlat(x0, y0); lo1, la1 = geo.to_lonlat(x1, y1)
        q = urllib.parse.urlencode({'geometry': f'{lo0},{la0},{lo1},{la1}', 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326, 'outSR': 4326,
                                    'spatialRel': 'esriSpatialRelIntersects', 'outFields': 'id,druhpozemkukod,zpusobyvyuzitipozemku', 'f': 'json'})
        subprocess.run(['curl', '-s', '-f', '-m', '180', '-A', 'izomapa-ploty/1.0', '-o', f + '.tmp', URL + q], check=True)
        d = json.load(open(f + '.tmp'))
        if 'features' not in d or d.get('exceededTransferLimit'): raise SystemExit(f'RÚIAN nevrátil všechna data pro {f}')
        os.replace(f + '.tmp', f)
    return json.load(open(f))['features']


def nacti(vrstva, sloupce):
    """řádky ze všech data_c*/ (bez data_all), každé id jednou, geometrie v lokálních metrech"""
    seen = {}
    for f in sorted(glob.glob(f'data*/{vrstva}.parquet')):
        if 'data_all' in f: continue
        for r in pq.read_table(f, columns=['id', 'geometry', *sloupce]).to_pylist():
            if r['id'] not in seen:
                r['geometry'] = shapely.transform(shapely.from_wkb(r['geometry']), lambda c: np.column_stack(geo.to_local(c[:, 0], c[:, 1])))
                seen[r['id']] = r
    return list(seen.values())


if __name__ == '__main__':
    os.makedirs(D, exist_ok=True)
    X0, Y0, X1, Y1 = geo.extent(geo.MARGIN + 20)
    par = {}; x = X0
    while x < X1:
        y = Y0
        while y < Y1:
            for o in stahni(x, y, min(x + KROK, X1), min(y + KROK, Y1)):
                a = o['attributes']; g = o.get('geometry')
                if g and g.get('rings') and a['id'] not in par:
                    r = [np.column_stack(geo.to_local(*np.array(q).T)) for q in g['rings']]
                    p = shapely.make_valid(shapely.Polygon(r[0], r[1:]))
                    if p.geom_type == 'MultiPolygon': p = max(p.geoms, key=lambda q: q.area)
                    if p.geom_type == 'Polygon': par[a['id']] = (int(a['id']), a['druhpozemkukod'], a['zpusobyvyuzitipozemku'], p)
            y += KROK
        x += KROK
    budovy = []
    for r in nacti('building', []):
        g = r['geometry']; budovy.append(g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda q: q.area))
    silnice = [(r['geometry'], RW.get(r['class'], 3) + 2 * CHODNIK * (r['class'] in SIDEWALK), r['class'] in SIDEWALK)
               for r in nacti('segment', ['subtype', 'class']) if r['subtype'] == 'rail' or r['class'] in RW]
    voda = [r['geometry'] for r in nacti('water', [])]
    ploty = [r['geometry'] for r in nacti('infrastructure', ['class']) if r['class'] in SKRYT]
    stat = {}
    out = odhad(list(par.values()), budovy, silnice, voda, ploty, stat)
    js = [{'k': k, 'q': [[round(float(la), 7), round(float(lo), 7)] for lo, la in zip(*geo.to_lonlat(*np.array(l.coords).T))]} for k, l in out]
    json.dump(js, open(sys.argv[1] if len(sys.argv) > 1 else 'assets/ploty_odhad.json', 'w'))
    print('parcel', len(par), 'budov', len(budovy), 'plotů', len(js), {k: sum(q['k'] == k for q in js) for k in ('fence', 'hedge')},
          'délka m', round(sum(l.length for _, l in out)), {k: round(v) for k, v in stat.items()})
