# pojmenované vrcholy z Overture (data_all/land.parquet, třídy peak/hill/volcano; zdroj OpenStreetMap, ODbL), nic nestahuje
# -> assets/doplnky/kopce.json: [{"nazev", "lat", "lon", "vyska": m n. m. nebo null, "wikidata": "Q…" nebo null, "text": volitelně}]
# ruční "text" (krátký popis do karty) a ručně přidané vrcholy zůstanou, "skryt": true vrchol schová; kreslí je doplněk doplnky/kopce
# spouštět z kořene repa: python nastroje/kopce.py   (self-check: python nastroje/kopce.py --test)
import json, os, re, sys; sys.path.insert(0, '.')

TRIDY = {'peak', 'hill', 'volcano'}
SOUBOR = 'assets/doplnky/kopce.json'


def z_overture(rows):
    """řádky land.parquet (dict s names, class, elevation, wikidata, x, y) -> vrcholy s názvem"""
    out = []
    for r in rows:
        n = ((r.get('names') or {}).get('primary') or '').strip()
        if r.get('class') not in TRIDY or not n:
            continue
        e = r.get('elevation')
        w = r.get('wikidata')
        out.append({'nazev': n[:80], 'lat': round(r['y'], 6), 'lon': round(r['x'], 6), 'vyska': round(e) if e else None,
                    'wikidata': w if isinstance(w, str) and re.fullmatch(r'Q\d+', w) else None})
    return out


def sluc(nove, stare):
    """ruční úpravy ze starého souboru: text a skryt podle názvu (do 100 m), ruční vrcholy (bez shody) zůstanou"""
    blizko = lambda a, b: abs(a['lat'] - b['lat']) < 0.001 and abs(a['lon'] - b['lon']) < 0.0015
    for k in nove:
        s = next((s for s in stare if s.get('nazev') == k['nazev'] and blizko(s, k)), None)
        if s:
            k.update({c: s[c] for c in ('text', 'skryt', 'vyska') if s.get(c) is not None})
    return nove + [s for s in stare if not any(s.get('nazev') == k['nazev'] and blizko(s, k) for k in nove)]


def _test():
    r = z_overture([{'names': {'primary': 'Dub'}, 'class': 'peak', 'elevation': 458.4, 'wikidata': None, 'x': 14.64, 'y': 50.61},
                    {'names': None, 'class': 'peak', 'x': 0, 'y': 0}, {'names': {'primary': 'Louka'}, 'class': 'meadow', 'x': 0, 'y': 0},
                    {'names': {'primary': 'Borný'}, 'class': 'hill', 'elevation': None, 'wikidata': 'Q1', 'x': 14.66, 'y': 50.59}])
    assert [k['nazev'] for k in r] == ['Dub', 'Borný'] and r[0]['vyska'] == 458 and r[1]['wikidata'] == 'Q1', r
    s = sluc(r, [{'nazev': 'Dub', 'lat': 50.6101, 'lon': 14.6401, 'text': 'Popis', 'vyska': 460}, {'nazev': 'Ruční', 'lat': 1, 'lon': 1}])
    assert s[0]['text'] == 'Popis' and s[0]['vyska'] == 460 and s[-1]['nazev'] == 'Ruční' and len(s) == 3, s
    print('self-check OK')


if __name__ == '__main__':
    if '--test' in sys.argv: _test(); sys.exit()
    import pyarrow.parquet as pq, shapely
    t = pq.read_table('data_all/land.parquet', columns=['names', 'class', 'elevation', 'wikidata', 'geometry']).to_pylist()
    rows = []
    for r in t:
        if r['class'] in TRIDY:
            g = shapely.from_wkb(r['geometry']).representative_point()
            rows.append({**r, 'x': g.x, 'y': g.y})
    stare = json.load(open(SOUBOR, encoding='utf-8')) if os.path.isfile(SOUBOR) else []
    out = sluc(z_overture(rows), stare)
    os.makedirs('assets/doplnky', exist_ok=True)
    json.dump(out, open(SOUBOR, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'vrcholů s názvem: {len(out)}, s výškou {sum(1 for k in out if k.get("vyska"))}, s Wikidaty {sum(1 for k in out if k.get("wikidata"))}')
