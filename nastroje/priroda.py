# chráněná území (MZCHÚ, CHKO/NP, Natura 2000 PO a EVL) a památné stromy z otevřených dat AOPK ČR -> assets/doplnky/priroda.json
# zdroj: ArcGIS REST gis.nature.cz (UzemniOchrana/ChranUzemi, UzemniOchrana/Natura2000, PamatneStromy/PamatneStromy), bez registrace,
# licence CC BY 4.0, uvést „© AOPK ČR“ (metadata v Národním geoportálu INSPIRE); doplněk doplnky/priroda je kreslí v prohlížeči
# spouštět z kořene repa: python nastroje/priroda.py
import json, subprocess, sys; sys.path.insert(0, '.')
import numpy as np
import shapely
from shapely.geometry import box, shape
import geo

B = 'https://gis.nature.cz/arcgis/rest/services'
UZEMI = ('UzemniOchrana/ChranUzemi/MapServer/0', 'UzemniOchrana/ChranUzemi/MapServer/3',   # MZCHÚ (NPR, NPP, PR, PP), VZCHÚ (NP, CHKO)
         'UzemniOchrana/Natura2000/MapServer/0', 'UzemniOchrana/Natura2000/MapServer/1')  # ptačí oblasti, evropsky významné lokality
STROMY_BODY = 'PamatneStromy/PamatneStromy/MapServer/1'                                   # stromy s polohou jedinců (MultiPoint)
STROMY_BEZ = ('PamatneStromy/PamatneStromy/MapServer/2', 'PamatneStromy/PamatneStromy/MapServer/3')   # bez polohy jedinců: linie, plochy


def dotaz(vrstva, env):
    t = subprocess.run(['curl', '-s', '-f', '-m', '180', '-A', 'izomapa-priroda/1.0', '-G', f'{B}/{vrstva}/query',
                        '--data-urlencode', f'geometry={env}', '--data-urlencode', 'geometryType=esriGeometryEnvelope',
                        '--data-urlencode', 'inSR=4326', '--data-urlencode', 'outSR=4326', '--data-urlencode', 'spatialRel=esriSpatialRelIntersects',
                        '--data-urlencode', 'outFields=*', '--data-urlencode', 'maxAllowableOffset=0.00001', '--data-urlencode', 'f=geojson'],
                       check=True, capture_output=True, text=True).stdout
    d = json.loads(t)
    if 'error' in d: sys.exit(f'{vrstva}: {d["error"]}')
    if d.get('exceededTransferLimit') or d.get('properties', {}).get('exceededTransferLimit'): sys.exit(f'{vrstva}: moc prvků, dotaz by vrátil jen část')
    return d['features']


def ll(g):                                         # geometrie v metrech mapy -> [lat, lon] po 6 desetinných místech
    return [[round(float(la), 6), round(float(lo), 6)] for lo, la in zip(*geo.to_lonlat(*map(list, zip(*g.coords))))]


if __name__ == '__main__':
    x0, y0, x1, y1 = geo.extent(geo.MARGIN + 20)
    lo0, la0 = geo.to_lonlat(x0, y0); lo1, la1 = geo.to_lonlat(x1, y1); env = f'{lo0},{la0},{lo1},{la1}'
    mapa = box(x0, y0, x1, y1)
    loc = lambda g: shapely.transform(g, lambda a: np.column_stack(geo.to_local(a[:, 0], a[:, 1])))
    uzemi = []
    for v in UZEMI:
        for f in dotaz(v, env):
            p, g = f['properties'], loc(shape(f['geometry']))
            g = shapely.make_valid(g)
            plocha = g.intersection(mapa).simplify(2.0)
            # hranice jen tam, kde je skutečná: okraj ořezu mapou se nekreslí
            hr = g.boundary.intersection(mapa).simplify(2.0)
            polys = [q for q in getattr(plocha, 'geoms', [plocha]) if q.geom_type == 'Polygon' and q.area > 1]
            if not polys: continue
            url = p.get('URL_USOP') or ''
            uzemi.append({'nazev': p['NAZEV'], 'kat': p['KAT'], 'ha': p.get('ROZL'), 'kod': p.get('SITECODE') or p.get('KOD'),
                          'url': url if url.startswith('https://') else None,
                          'q': [[ll(r) for r in (q.exterior, *q.interiors)] for q in polys],
                          'hranice': [ll(l) for l in getattr(hr, 'geoms', [hr]) if l.geom_type == 'LineString' and l.length > 2]})
    stromy = {}
    for f in dotaz(STROMY_BODY, env):
        p = f['properties']; g = loc(shape(f['geometry']))
        pts = [q for q in getattr(g, 'geoms', [g]) if mapa.contains(q)]
        if not pts or (p['KOD'] in stromy and stromy[p['KOD']]['poradi'] <= (p.get('PORADI') or 1)): continue
        # alej nebo skupina: jeden štítek u prvního stromu (PORADI), počet v kartě
        stromy[p['KOD']] = {'nazev': p['NAZEV'], 'druh': p.get('DRUH'), 'obvod': p.get('OBVOD_V'), 'pocet': p.get('POCET'),
                            'poradi': p.get('PORADI') or 1, 'q': ll(pts[0])[0]}
    for v in STROMY_BEZ:                           # bez polohy jedinců: štítek uprostřed linie nebo plochy
        for f in dotaz(v, env):
            p = f['properties']; g = loc(shape(f['geometry'])).intersection(mapa)
            if g.is_empty or p['KOD'] in stromy: continue
            stromy[p['KOD']] = {'nazev': p['NAZEV'], 'druh': None, 'obvod': None, 'pocet': p.get('POCET'), 'poradi': 1,
                                'q': ll(g.representative_point())[0], 'url': p['URL_USOP'] if (p.get('URL_USOP') or '').startswith('https://') else None}
    out = {'zdroj': '© AOPK ČR (CC BY 4.0)', 'uzemi': sorted(uzemi, key=lambda u: (u['kat'], u['nazev'])),
           'stromy': [{k: v for k, v in s.items() if k != 'poradi' and v is not None} for _, s in sorted(stromy.items())]}
    json.dump(out, open('assets/doplnky/priroda.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print('území', len(uzemi), ', '.join(f"{u['kat']} {u['nazev']}" for u in out['uzemi']), '| památných stromů', len(stromy))
