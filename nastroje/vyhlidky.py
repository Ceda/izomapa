# vyhlídky, studánky, prameny a lavičky na vyhlídkách z OpenStreetMap (Overpass, ODbL, bez registrace)
# -> assets/doplnky/vyhlidky.json: [[lat, lon, typ, název, výška m n. m. nebo null, popis nebo null, pitná true/false/null]]
# typ: vyhlidka (tourism=viewpoint), studanka (natural=spring), voda (amenity=drinking_water), studna (man_made=water_well,
# jen veřejné), lavicka (amenity=bench do 30 m od vyhlídky); kreslí je doplněk doplnky/vyhlidky
# spouštět z kořene repa: python nastroje/vyhlidky.py   (self-check bez sítě: python nastroje/vyhlidky.py --test)
import json, math, os, re, sys; sys.path.insert(0, '.')

OBECNE = {'vyhlidka': 'Vyhlídka', 'studanka': 'Studánka', 'voda': 'Pitná voda', 'studna': 'Studna', 'lavicka': 'Lavička'}
SOUKROME = {'private', 'no', 'customers', 'permit'}


def typ_prvku(tg):
    if tg.get('tourism') == 'viewpoint': return 'vyhlidka'
    if tg.get('natural') == 'spring': return 'studanka'
    if tg.get('amenity') == 'drinking_water': return 'voda'
    if tg.get('man_made') == 'water_well': return 'studna'
    if tg.get('amenity') == 'bench': return 'lavicka'
    return None


def radek(e):
    """prvek z Overpassu -> řádek pro vyhlidky.json, nebo None (bez polohy, neveřejný, neznámý typ)"""
    lat, lon = e.get('lat', (e.get('center') or {}).get('lat')), e.get('lon', (e.get('center') or {}).get('lon'))
    tg = e.get('tags') or {}
    t = typ_prvku(tg)
    if lat is None or lon is None or t is None or tg.get('access') in SOUKROME: return None
    if t == 'studna' and not (tg.get('name') or tg.get('access') in ('yes', 'public') or tg.get('drinking_water') == 'yes'):
        return None                                       # nepojmenované studny bez přístupu jsou většinou na zahradách
    m = re.match(r'\s*(\d+(?:[.,]\d+)?)', tg.get('ele', '') or '')
    pit = {'yes': True, 'no': False}.get(tg.get('drinking_water') or tg.get('drinkable'))
    if t == 'voda' and pit is None: pit = True
    popis = (tg.get('description') or tg.get('note:cs') or '').strip()[:200] or None
    return [round(lat, 6), round(lon, 6), t, (tg.get('name') or OBECNE[t]).strip()[:80],
            round(float(m.group(1).replace(',', '.'))) if m else None, popis, pit if t != 'vyhlidka' and t != 'lavicka' else None]


def vzdal(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def vyber(elements):
    """řádky bez duplicit (stejný typ do 10 m, voda u studánky do 10 m), lavičky jen do 30 m od vyhlídky"""
    rows = [r for r in map(radek, elements) if r]
    vyh = [r for r in rows if r[2] == 'vyhlidka']
    out = []
    for r in sorted(rows, key=lambda r: (r[3] in OBECNE.values(), r[0], r[1])):   # pojmenované první, ty duplicitu vyhrají
        if r[2] == 'lavicka' and not any(vzdal(r, v) <= 30 for v in vyh): continue
        if any(vzdal(r, o) <= (1.5 if r[2] == 'lavicka' else 10) and (o[2] == r[2] or {o[2], r[2]} == {'studanka', 'voda'}) for o in out): continue
        out.append(r)
    return sorted(out)


def _test():
    n = lambda lat, lon, **tg: {'type': 'node', 'lat': lat, 'lon': lon, 'tags': tg}
    els = [n(50.5, 14.6, tourism='viewpoint', name='Hrad', ele='312,5'), n(50.5001, 14.6, amenity='bench'),
           n(50.6, 14.6, amenity='bench'), n(50.51, 14.6, natural='spring'), n(50.51003, 14.6, amenity='drinking_water', name='Pítko'),
           n(50.52, 14.6, man_made='water_well'), n(50.53, 14.6, man_made='water_well', access='private', name='X'),
           n(50.54, 14.6, man_made='water_well', name='Obecní studna', drinking_water='no'),
           {'type': 'way', 'center': {'lat': 50.55, 'lon': 14.6}, 'tags': {'tourism': 'viewpoint', 'description': 'Výhled na jezero'}}]
    r = vyber(els)
    assert [x[2] for x in r] == ['vyhlidka', 'lavicka', 'voda', 'studna', 'vyhlidka'], r
    assert r[0][3:5] == ['Hrad', 312] and r[2][3] == 'Pítko' and r[2][6] is True and r[3][6] is False
    assert r[4][3] == 'Vyhlídka' and r[4][5] == 'Výhled na jezero'
    print('self-check OK')


if __name__ == '__main__':
    if '--test' in sys.argv: _test(); sys.exit()
    import geo
    from nastroje.overpass import overpass
    x0, y0, x1, y1 = geo.extent(geo.MARGIN + 20)
    lo0, la0 = geo.to_lonlat(x0, y0); lo1, la1 = geo.to_lonlat(x1, y1); b = f'{la0},{lo0},{la1},{lo1}'
    q = (f'[out:json][timeout:90];(nwr["tourism"="viewpoint"]({b});nwr["natural"="spring"]({b});nwr["amenity"="drinking_water"]({b});'
         f'nwr["man_made"="water_well"]({b}););out center;nwr["tourism"="viewpoint"]({b})->.v;node(around.v:30)["amenity"="bench"];out;')
    out = vyber(overpass(q)['elements'])
    os.makedirs('assets/doplnky', exist_ok=True)
    json.dump(out, open('assets/doplnky/vyhlidky.json', 'w', encoding='utf-8'), ensure_ascii=False)
    for t, nazev in OBECNE.items():
        v = [r for r in out if r[2] == t]
        print(f'{nazev}: {len(v)}, s názvem {sum(1 for r in v if r[3] != nazev)}, s výškou {sum(1 for r in v if r[4])}')
