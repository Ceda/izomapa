"""Kulturní akce (doplněk): akce z assets/doplnky/akce.json (zapéká nastroje/akce_stahni.mjs) jako záloha a tabulka poloh míst.

Živě je stahuje prostředník functions/api/akce.js z kalendáře "ics", jehož adresu mu hook zapíše do site/doplnky/akce/zdroj.json.

Místo akce je v kalendáři jen text („Zámek Doksy, Valdštejnská 183, Doksy“). Poloha v tomto pořadí:
  1. ruční "mista": {"kus textu místa": [lat, lon]} v akce.json (bez ohledu na velikost písmen),
  2. adresa „Ulice číslo“ z adres ČÚZK (data_all/address.parquet),
  3. název z mista.json nebo assets/dominanty.json obsažený v textu místa,
  4. první kus textu místa je název části obce (adresy ČÚZK postal_city) -> střed jejích adres.
Prohlížeč dostane tabulku poloh podle prvního kusu textu místa (klic), takže ji použije i u živých akcí z prostředníka;
nové místo, které build ještě neznal, je bez „Na mapě“. Akce, které skončily před buildem, se vynechají.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import shutil
from pathlib import Path
from statistics import median
from typing import Any

MAX_DNU = 120
SCENY = {'krampus'}   # akce_scena.js; "sceny": [{vzor (regex názvu akce), typ, q?: [lat, lon] volné místo, r?, krampusu?, divaku?, pas? (hloubka davu m), zakryti?: false (nádvoří)}]   # dál dopředu se akce do mapy nedávají (prohlížeč je nepotřebuje a overlay.json neroste)


def _norm(s: str) -> str:
    return re.sub(r'\s+', ' ', s).strip().lower()


def _adresy() -> list[dict]:
    if not Path('data_all/address.parquet').is_file():
        return []
    import pyarrow.parquet as pq
    import shapely
    out = []
    for r in pq.read_table('data_all/address.parquet', columns=['street', 'number', 'postal_city', 'geometry']).to_pylist():
        lon, lat = shapely.from_wkb(r['geometry']).coords[0]
        out.append({'ulice': r['street'], 'cislo': r['number'], 'cast': r['postal_city'], 'q': (lat, lon)})
    return out


def lokator(rucni: dict, adresy: list[dict], nazvy: list[tuple[str, float, float]]):
    rucni = [(_norm(k), v) for k, v in (rucni or {}).items() if isinstance(v, list) and len(v) == 2]
    podle_adresy = {(_norm(a['ulice']), str(a['cislo'])): a['q'] for a in adresy if a['ulice'] and a['cislo']}
    casti: dict[str, list] = {}
    for a in adresy:
        if a['cast']:
            casti.setdefault(_norm(a['cast']), []).append(a['q'])
    nazvy = sorted(((_norm(n), la, lo) for n, la, lo in nazvy if len(n) >= 6), key=lambda t: -len(t[0]))   # delší název má přednost

    def najdi(misto: str) -> list[float] | None:
        m = _norm(misto)
        for k, q in rucni:
            if k in m:
                return q
        for kus in misto.split(','):
            u = re.fullmatch(r'\s*(.+?)\s+(\d+[a-z]?)\s*', kus)
            if u and (_norm(u[1]), u[2]) in podle_adresy:
                return list(podle_adresy[(_norm(u[1]), u[2])])
        for n, la, lo in nazvy:
            if n in m:
                return [la, lo]
        qs = casti.get(_norm(misto.split(',')[0]))   # „Zbyny, Zbyny“ ano, „Divadlo ZUŠ Doksy, Doksy“ ne
        return [median(q[0] for q in qs), median(q[1] for q in qs)] if qs else None
    return najdi


def klic(misto: str) -> str:
    """Klíč místa pro tabulku poloh: první kus textu („Zámek Doksy, Rytířský sál, …“ -> „zámek doksy“), stejně v akce.js."""
    return _norm(misto.split(',')[0])


def _orez(s: Any, n: int) -> str:
    s = str(s or '').strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    raw = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {}
    if raw.get('enabled', True) is False or not (raw.get('akce') or raw.get('ics')):
        return False
    nazvy = []
    for p in ('mista.json', 'assets/dominanty.json'):
        if Path(p).is_file():
            nazvy += [(m.get('nazev') or m.get('name') or '', m['lat'], m['lon']) for m in json.loads(Path(p).read_text(encoding='utf-8')) if 'lat' in m]
    najdi = lokator(raw.get('mista'), _adresy(), nazvy)
    dnes = dt.date.today()
    od_ok, do_ok = dnes.isoformat(), (dnes + dt.timedelta(days=MAX_DNU)).isoformat()
    out, mista, bez = [], {}, set()
    for a in raw.get('akce') or []:
        if not (isinstance(a, dict) and a.get('nazev') and re.match(r'\d{4}-\d{2}-\d{2}', str(a.get('od', '')))):
            continue
        if a.get('misto') and klic(a['misto']) not in mista:   # polohy i pro akce mimo výřez: živý kalendář je použije
            q = najdi(a['misto'])
            if q:
                mista[klic(a['misto'])] = [round(q[0], 6), round(q[1], 6)]
            else:
                bez.add(a['misto'])
        if str(a.get('do') or a['od'])[:10] < od_ok or a['od'][:10] > do_ok:
            continue
        b = {'nazev': _orez(a['nazev'], 90), 'od': str(a['od'])[:16]}
        if a.get('do'):
            b['do'] = str(a['do'])[:16]
        if a.get('cely_den'):
            b['cely_den'] = True
        if a.get('misto'):
            b['misto'] = _orez(a['misto'], 90)
        if a.get('popis'):
            b['popis'] = _orez(a['popis'], 220)
        if str(a.get('url', '')).startswith('https://'):   # cizí data: jen https, žádné javascript:
            b['url'] = a['url']
        out.append(b)
    for m in sorted(bez):
        print(f'  akce: místo bez polohy (doplň "mista" v akce.json): {m}')
    ics = raw.get('ics') if str(raw.get('ics', '')).startswith('https://') else None
    d = Path(ctx['site_dir']) / 'doplnky' / 'akce'
    d.mkdir(parents=True, exist_ok=True)
    if ics:   # pro živého prostředníka functions/api/akce.js: adresa kalendáře z mapy, ne z dotazu
        (d / 'zdroj.json').write_text(json.dumps({'ics': ics}), encoding='utf-8')
    sc = Path(__file__).with_name('akce_scena.js')   # scény (čertovská show) stáhne akce.js jen v době akce
    shutil.copyfile(sc, d / sc.name)
    sceny = []
    for x in raw.get('sceny') or [{'vzor': 'čert|krampus', 'typ': 'krampus'}]:
        if not (isinstance(x, dict) and x.get('typ') in SCENY and x.get('vzor')):
            continue
        y = {'vzor': _orez(x['vzor'], 80), 'typ': x['typ']}
        if isinstance(x.get('q'), list) and len(x['q']) == 2:
            y['q'] = [float(x['q'][0]), float(x['q'][1])]
        if x.get('zakryti') is False:
            y['zakryti'] = False
        for k in ('r', 'krampusu', 'divaku', 'pas'):
            if isinstance(x.get(k), (int, float)):
                y[k] = max(1, min(int(x[k]), 200))
        sceny.append(y)
    if not out and not ics:
        return False
    zdroj = raw.get('zdroj') if isinstance(raw.get('zdroj'), dict) else {}
    zdroj = {k: v for k, v in {'text': _orez(zdroj.get('text'), 80), 'url': zdroj.get('url')}.items() if v}
    if not str(zdroj.get('url', 'https://')).startswith('https://'):
        zdroj.pop('url')
    return {'akce': out, 'mista': mista, 'zivy': bool(ics), 'sceny': sceny, 'otisk': hashlib.md5(sc.read_bytes()).hexdigest()[:8], **({'zdroj': zdroj} if zdroj else {})}

if __name__ == '__main__':
    adr = [{'ulice': 'Valdštejnská', 'cislo': '183', 'cast': 'Doksy', 'q': (50.565, 14.6527)},
           {'ulice': None, 'cislo': '35', 'cast': 'Zbyny', 'q': (50.55, 14.61)},
           {'ulice': None, 'cislo': '36', 'cast': 'Zbyny', 'q': (50.56, 14.62)}]
    n = lokator({'zvonička obora': [50.6, 14.7]}, adr, [('Kostel sv. Bartoloměje', 50.5638, 14.657), ('Doksy', 1, 1)])
    assert n('Zámek Doksy, Valdštejnská 183, Doksy') == [50.565, 14.6527]
    assert n('Kostel sv. Bartoloměje a Panny Marie, Doksy') == [50.5638, 14.657]
    assert n('Zvonička Obora, Doksy') == [50.6, 14.7]
    assert [round(v, 4) for v in n('Zbyny, Zbyny')] == [50.555, 14.615]
    assert n('Divadlo ZUŠ Doksy, Doksy') is None   # samotné město ani krátký název nestačí
    assert klic('Zámek Doksy,  Rytířský sál, Valdštejnská 183') == 'zámek doksy'
    print('akce hook OK')
