"""Kvalita koupací vody: parser KHS na uloženém výřezu stránky (tests/vzorky/khs_koupani.html) a hook doplňku koupani."""
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('koupani_hook', ROOT / 'doplnky/koupani/overlay_hook.py')
H = importlib.util.module_from_spec(spec)
spec.loader.exec_module(H)


class TestKoupani(unittest.TestCase):
    def test_parser_khs(self):
        r = subprocess.run([sys.executable, 'nastroje/koupani.py', '--test'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('self-check OK', r.stdout)

    def test_hook(self):
        raw = json.loads((ROOT / 'priklady/koupani.sample.json').read_text(encoding='utf-8'))
        raw['mista'] += [{'nazev': 'Mimo mapu', 'lat': 49.0, 'lon': 16.0},
                         {'nazev': 'Zlý odkaz', 'lat': 50.58, 'lon': 14.65, 'url': 'javascript:alert(1)', 'stupen': 9, 'datum': 'včera'},
                         {'lat': 'x'}]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'koupani.json'
            f.write_text(json.dumps(raw), encoding='utf-8')
            cam = {'lon0': 14.65, 'lat0': 50.58, 'kx': 70000.0, 'ky': 111000.0, 'half': 5000, 'grounds': [{'cx': 0, 'cy': 0}]}
            out = H.build_overlay({'data_file': f, 'cam': cam, 'project_xy': lambda lat, lon: (lon * 10, lat * 10)})
        self.assertEqual(out['stazeno'], raw['stazeno'])
        n = {m['n']: m for m in out['m']}
        self.assertNotIn('Mimo mapu', n)
        self.assertEqual(len(n), len(raw['mista']) - 2)
        z = n['Zlý odkaz']
        self.assertEqual((z['url'], z['s'], z['d']), ('https://www.koupaci-vody.cz/', None, None))
        self.assertTrue(all(m['url'].startswith('https://www.khslbc.cz/koupaci-sezona/') for k, m in n.items() if k != 'Zlý odkaz'))


if __name__ == '__main__':
    unittest.main()
