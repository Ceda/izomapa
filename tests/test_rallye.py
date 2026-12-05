"""Doplněk rallye: trať po silnicích, povrch, kontroly (overlay_hook.samotest s falešným grafem silnic)."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('rallye_hook', ROOT / 'doplnky/rallye/overlay_hook.py')
H = importlib.util.module_from_spec(spec)
spec.loader.exec_module(H)


class TestRallye(unittest.TestCase):
    def test_samotest(self):
        H.samotest()

    def test_id_trati_pasuje_do_zebricku(self):
        import re
        self.assertTrue(re.match(r'^[a-z0-9_-]{1,40}$', 'rallye-' + H.slug('Doksy: kolem náměstí Republiky')))

    def test_sotolina(self):
        self.assertEqual(H.povrch_bodu([(1, 1), (51, 1)], [([(0, 0), (10, 0)], 'paved'), ([(50, 0), (60, 0)], 'dirt')]), 'as')


if __name__ == '__main__':
    unittest.main()
