"""Kulturní akce z veřejného kalendáře iCal (doplněk akce) -> assets/doplnky/akce.json, klíč "akce".

Adresa kalendáře je v témže souboru ("ics"), ostatní klíče (ruční "mista", "zdroj"…) zůstanou. Časy převede na pražské,
celodenní akce (výstavy) mají "cely_den" a "do" včetně posledního dne. Spouštět z kořene repa:
    .venv/bin/python nastroje/akce.py            (pak overlay.py)
    .venv/bin/python nastroje/akce.py --test     (jen kontrola parseru)
Když kalendář neodpoví nebo je prázdný, skončí chybou a starý soubor nepřepíše.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

PRAHA = ZoneInfo('Europe/Prague')
SOUBOR = Path('assets/doplnky/akce.json')


def _cas(hodnota: str, params: str) -> tuple[str, bool]:
    """'20261206T150000Z' -> ('2026-12-06T16:00', False); '20261212' -> ('2026-12-12', True)."""
    if 'VALUE=DATE' in params.upper() and 'DATE-TIME' not in params.upper() or re.fullmatch(r'\d{8}', hodnota):
        return dt.datetime.strptime(hodnota[:8], '%Y%m%d').date().isoformat(), True
    t = dt.datetime.strptime(hodnota[:15], '%Y%m%dT%H%M%S')
    if hodnota.endswith('Z'):
        t = t.replace(tzinfo=dt.timezone.utc).astimezone(PRAHA)
    # bez Z: místní čas (TZID kalendáře bereme jako pražský, kalendáře měst v Česku jiný nemají)
    return t.strftime('%Y-%m-%dT%H:%M'), False


def _text(s: str) -> str:
    return re.sub(r'\\([,;\\])', r'\1', s.replace('\\n', '\n').replace('\\N', '\n')).strip()


def parse_ics(ics: str) -> list[dict]:
    ics = re.sub(r'\r?\n[ \t]', '', ics)                       # rozbalit zalomené řádky (RFC 5545)
    out = []
    for blok in re.findall(r'BEGIN:VEVENT\r?\n(.*?)END:VEVENT', ics, re.S):
        p: dict[str, tuple[str, str]] = {}
        for radek in blok.splitlines():
            m = re.match(r'([A-Z-]+)((?:;[^:]*)?):(.*)', radek)
            if m and m[1] not in p:
                p[m[1]] = (m[2], m[3])
        if 'SUMMARY' not in p or 'DTSTART' not in p or p.get('STATUS', ('', ''))[1].upper() == 'CANCELLED':
            continue
        od, cely = _cas(p['DTSTART'][1], p['DTSTART'][0])
        a = {'nazev': _text(p['SUMMARY'][1]), 'od': od}
        if 'DTEND' in p:
            do, _ = _cas(p['DTEND'][1], p['DTEND'][0])
            if cely:   # DTEND celodenní akce je den po konci
                do = (dt.date.fromisoformat(do) - dt.timedelta(days=1)).isoformat()
            if do > od:
                a['do'] = do
        if cely:
            a['cely_den'] = True
        if 'LOCATION' in p:
            a['misto'] = _text(p['LOCATION'][1])
        if 'URL' in p:
            a['url'] = p['URL'][1].strip()
        if 'DESCRIPTION' in p:   # první odstavec popisu, bez řádků „Pořádá“ a holé adresy
            radky = [r for r in _text(p['DESCRIPTION'][1]).split('\n') if r.strip() and not r.startswith(('http', 'Pořádá:'))]
            if radky:
                a['popis'] = radky[0]
        out.append(a)
    return sorted(out, key=lambda a: a['od'])


def _test() -> None:
    ics = ('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261206T150000Z\r\nDTEND:20261206T170000Z\r\nSUMMARY:Já\\, Rocky\r\n'
           'DESCRIPTION:Varhany a zpěv\\, sk\r\n ladby.\\nPořádá: X\\nhttps://a.cz\r\nLOCATION:Zámek\\, Valdštejnská 183\r\n'
           'URL:https://a.cz/x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261101\r\nDTEND;VALUE=DATE:20261220\r\n'
           'SUMMARY:Výstava\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20260701T100000Z\r\nSUMMARY:Léto\r\nEND:VEVENT\r\n'
           'BEGIN:VEVENT\r\nDTSTART:20260702T100000Z\r\nSUMMARY:Zrušeno\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')
    a = parse_ics(ics)
    assert [x['nazev'] for x in a] == ['Léto', 'Výstava', 'Já, Rocky'], a
    assert a[0]['od'] == '2026-07-01T12:00', a[0]                        # letní čas UTC+2
    assert a[1] == {'nazev': 'Výstava', 'od': '2026-11-01', 'do': '2026-12-19', 'cely_den': True}, a[1]
    assert a[2]['od'] == '2026-12-06T16:00' and a[2]['do'] == '2026-12-06T18:00', a[2]
    assert a[2]['misto'] == 'Zámek, Valdštejnská 183' and a[2]['popis'] == 'Varhany a zpěv, skladby.', a[2]
    print('akce OK')


def main() -> None:
    if '--test' in sys.argv:
        return _test()
    raw = json.loads(SOUBOR.read_text(encoding='utf-8')) if SOUBOR.is_file() else {}
    url = raw.get('ics')
    if not (isinstance(url, str) and url.startswith('https://')):
        sys.exit(f'V {SOUBOR} chybí "ics": "https://…/kalendar.ics"')
    req = urllib.request.Request(url, headers={'User-Agent': 'izomapa-akce/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        akce = parse_ics(r.read().decode('utf-8', 'replace'))
    if not akce:
        sys.exit('Kalendář je prázdný nebo se změnil jeho formát, soubor nepřepisuji')
    raw['akce'], raw['stazeno'] = akce, dt.datetime.now(PRAHA).strftime('%Y-%m-%dT%H:%M')
    tmp = SOUBOR.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(raw, ensure_ascii=False, indent=1), encoding='utf-8')
    tmp.replace(SOUBOR)
    for a in akce:
        print(a['od'], a['nazev'], '|', a.get('misto', '-'))
    print(f'{len(akce)} akcí -> {SOUBOR}')


if __name__ == '__main__':
    main()
