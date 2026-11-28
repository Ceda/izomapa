"""Doplněk priroda: data AOPK (priklady/priroda.sample.json) -> území a památné stromy v pixelech mapy (overlay_hook.postav)."""
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('priroda_hook', ROOT / 'doplnky/priroda/overlay_hook.py')
H = importlib.util.module_from_spec(spec)
spec.loader.exec_module(H)
K = 70000.0                                              # ~ metry na stupeň, stačí na test
to_local = lambda lon, lat: ((lon - 14.65) * K, (lat - 50.58) * K)
to_lonlat = lambda x, y: (x / K + 14.65, y / K + 50.58)
project_xy = lambda lat, lon: [v * 5 for v in to_local(lon, lat)]


class TestPriroda(unittest.TestCase):
    def test_ukazka(self):
        from shapely.geometry import box
        raw = json.loads((ROOT / 'priklady/priroda.sample.json').read_text(encoding='utf-8'))
        out = H.postav(raw, project_xy, to_local, to_lonlat, box(-5000, -5000, 5000, 5000))
        u, s = out['uzemi'][0], out['stromy'][0]
        self.assertEqual(u['katn'], 'Evropsky významná lokalita (Natura 2000)')
        self.assertTrue(u['url'].startswith('https://'))
        # popisek malého území leží uvnitř jeho plochy
        from shapely.geometry import Point, Polygon
        self.assertTrue(Polygon(u['q'][0][0]).contains(Point(u['lbl'])))
        self.assertEqual(s['xy'], [round(v, 1) for v in project_xy(*raw['stromy'][0]['q'])])

    def test_spatna_data(self):
        raw = {'uzemi': [{'nazev': 'X', 'q': [[[[50, 14], [50, 14.1]]]], 'url': 'javascript:alert(1)'}, {'nazev': 'Y', 'kat': 'PP', 'url': 'http://x',
               'q': [[[[50.58, 14.65], [50.58, 14.66], [50.59, 14.66]]]]}], 'stromy': [{'nazev': 'S', 'q': [50.58]}]}
        out = H.postav(raw, project_xy, to_local, to_lonlat)
        self.assertEqual([u['n'] for u in out['uzemi']], ['Y'])     # polygon ze dvou bodů vypadne
        self.assertIsNone(out['uzemi'][0]['url'])                   # jen https odkazy
        self.assertEqual(out['stromy'], [])


if __name__ == '__main__':
    unittest.main()
