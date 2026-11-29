"""Doplněk tezba: build hook (doplnky/tezba/overlay_hook.py)."""
import importlib.util
import unittest
from pathlib import Path

from shapely.geometry import LineString, box

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('tezba_hook', ROOT / 'doplnky/tezba/overlay_hook.py')
hook = importlib.util.module_from_spec(spec); spec.loader.exec_module(hook)
ID = lambda a, b: (float(b), float(a))                 # [lat, lon] = [y, x]: souřadnice v m rovnou


def paseka(x0, y0, x1, y1):
    return {'q': [[y0, x0], [y0, x1], [y1, x1], [y1, x0]]}


class PostavTest(unittest.TestCase):
    def test_skladka_u_cesty_a_orez(self):
        cesta = LineString([(-50, -30), (300, -30)])     # cesta 30 m pod pasekou
        out = hook.postav({'min_ha': 0.3}, [paseka(0, 0, 100, 100), paseka(200, 0, 210, 10)], [cesta], ID, lambda x, y: (y, x),
                          mapa=box(-500, -500, 50, 500))
        self.assertEqual(len(out['paseky']), 1)          # druhá je mimo mapu, první oříznutá na 50 × 100 m = 0,5 ha
        P = out['paseky'][0]
        self.assertEqual(P['ha'], 0.5)
        self.assertEqual(P['s'][0], 0.0)                 # skládka na jižním kraji, nejblíž cestě
        self.assertEqual((out['pracoviste'], out['harvestor_ha']), (3, 1.0))

    def test_mala_paseka_a_bez_cesty(self):
        out = hook.postav({'min_ha': 0.3}, [paseka(0, 0, 40, 40), paseka(0, 100, 60, 160)], [], ID, lambda x, y: (y, x))
        self.assertEqual([P['ha'] for P in out['paseky']], [0.36])   # 0,16 ha vypadne
        self.assertEqual(out['paseky'][0]['s'][0], 100.0)            # bez cesty nejjižnější bod obrysu

    def test_bez_souboru_se_vypne(self):
        self.assertFalse(hook.build_overlay({'data_file': Path('/neexistuje.json'), 'assets_dir': Path('/neexistuje')}))


if __name__ == '__main__':
    unittest.main()
