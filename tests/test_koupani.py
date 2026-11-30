"""Kvalita koupací vody: hook doplňku koupani (parser a prostředník testuje tests/test-koupani.mjs)."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('koupani_hook', ROOT / 'doplnky/koupani/overlay_hook.py')
H = importlib.util.module_from_spec(spec)
spec.loader.exec_module(H)


class TestKoupani(unittest.TestCase):
    def test_hook(self):
        raw = json.loads((ROOT / 'priklady/koupani.sample.json').read_text(encoding='utf-8'))
        raw['mista'] += [{'nazev': 'Mimo mapu', 'lat': 49.0, 'lon': 16.0},
                         {'nazev': 'Zlý odkaz', 'lat': 50.58, 'lon': 14.65, 'url': 'javascript:alert(1)', 'stupen': 9, 'datum': 'včera'},
                         {'lat': 'x'}]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'koupani.json'
            f.write_text(json.dumps(raw), encoding='utf-8')
            cam = {'lon0': 14.65, 'lat0': 50.58, 'kx': 70000.0, 'ky': 111000.0, 'half': 5000, 'grounds': [{'cx': 0, 'cy': 0}]}
            ctx = {'data_file': f, 'cam': cam}
            out = H.build_overlay(ctx)
            f.write_text('{}', encoding='utf-8')
            prazdne = H.build_overlay(ctx)
            f.write_text('{"mista": [', encoding='utf-8')
            self.assertFalse(H.build_overlay(ctx), 'rozbitý soubor vypne doplněk, nespadne')
        self.assertEqual(out['stazeno'], raw['stazeno'])
        self.assertEqual(out['bbox'], [round(50.58 - 5000 / 111000, 4), round(50.58 + 5000 / 111000, 4), round(14.65 - 5000 / 70000, 4), round(14.65 + 5000 / 70000, 4)])
        self.assertEqual((prazdne['m'], prazdne['bbox']), ([], out['bbox']), 'soubor {} = jen živá data')
        n = {m['n']: m for m in out['m']}
        self.assertNotIn('Mimo mapu', n)
        self.assertEqual(len(n), len(raw['mista']) - 2)
        z = n['Zlý odkaz']
        self.assertEqual((z['url'], z['s'], z['d']), ('https://www.koupaci-vody.cz/', None, None))
        self.assertTrue(all(m['url'].startswith('https://www.khslbc.cz/koupaci-sezona/') for k, m in n.items() if k != 'Zlý odkaz'))


if __name__ == '__main__':
    unittest.main()
