# pouliční lampy z OpenStreetMap (Overpass, ODbL, bez registrace) -> assets/doplnky/lampy.json: {"lampy": [[lat, lon], ...]}
# OSM highway=street_lamp; vypíše pokrytí po čtvercích a podíl ulic, u kterých lampa je (podklad pro rozhodnutí, jestli
# odhad lamp v prep.py nahradit daty). Spouštět z kořene repa: python nastroje/lampy.py
import collections, json, sys; sys.path.insert(0, '.')
import geo
from nastroje.overpass import overpass

ULICE = ('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian')
DOSAH = 30   # m: ulice "má lampu", když je nějaká lampa do 30 m od ní

if __name__ == '__main__':
    import shapely
    from shapely.geometry import LineString, Point
    x0, y0, x1, y1 = geo.extent(geo.MARGIN + 20)
    lo0, la0 = geo.to_lonlat(x0, y0); lo1, la1 = geo.to_lonlat(x1, y1); b = f'{la0},{lo0},{la1},{lo1}'
    d = overpass(f'[out:json][timeout:120];(node["highway"="street_lamp"]({b});way["highway"~"^({"|".join(ULICE)})$"]({b}););out geom;')
    lampy = sorted([round(e['lat'], 6), round(e['lon'], 6)] for e in d['elements'] if e['type'] == 'node')
    json.dump({'lampy': lampy}, open('assets/doplnky/lampy.json', 'w', encoding='utf-8'), ensure_ascii=False)
    pts = [Point(*geo.to_local(lon, lat)) for lat, lon in lampy]
    print('lamp v OSM', len(lampy))
    po_ctv = collections.Counter(geo.chunk_of(p.x, p.y) for p in pts)
    for c in sorted(geo.CHUNKS): print('  čtverec', c, po_ctv.get(c, 0))
    strom = shapely.STRtree(pts) if pts else None
    delka = collections.Counter(); s_lampou = collections.Counter(); ulice = {}
    for e in d['elements']:
        if e['type'] != 'way' or len(e.get('geometry', [])) < 2: continue
        l = LineString([geo.to_local(g['lon'], g['lat']) for g in e['geometry']])
        k = e['tags']['highway']; delka[k] += l.length
        ma = strom is not None and len(strom.query(l, predicate='dwithin', distance=DOSAH)) > 0
        if ma: s_lampou[k] += l.length
        n = e['tags'].get('name')
        if n: ulice[n] = ulice.get(n, False) or ma
    print(f'délka ulic s lampou do {DOSAH} m:')
    for k in ULICE:
        if delka[k]: print(f'  {k:14s} {delka[k] / 1000:6.1f} km, s lampou {100 * s_lampou[k] / delka[k]:3.0f} %')
    print('pojmenovaných ulic', len(ulice), 's aspoň jednou lampou', sum(ulice.values()))
