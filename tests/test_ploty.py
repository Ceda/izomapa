"""Odhad plotů z katastru (nastroje/ploty.py): plot do ulice, mezera vrat, přednost plotu z dat."""
import importlib.util
from pathlib import Path
import sys
import types
import unittest

from shapely.geometry import LineString, box

sys.modules.setdefault('geo', types.ModuleType('geo'))
spec = importlib.util.spec_from_file_location('ploty', Path(__file__).resolve().parents[1] / 'nastroje/ploty.py')
ploty = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ploty)

# pozemek 20 × 20 m: zastavěná parcela s domem uprostřed, zahrada kolem; pod ním ulice (ostatní komunikace)
PARCELY = [(1, 13, None, box(5, 5, 15, 15)), (2, 5, None, box(0, 0, 20, 20).difference(box(5, 5, 15, 15))),
           (3, 14, 17, box(-10, -6, 30, 0))]
DUM = [box(5, 5, 15, 15)]


def u_ulice(out):
    return [l for _, l in out if l.bounds[3] < 1.5]


class PlotyTest(unittest.TestCase):
    def test_plot_do_ulice_s_branou(self):
        ls = u_ulice(ploty.odhad(PARCELY, DUM, [], [], []))
        self.assertEqual(len(ls), 2)                                        # jedna mezera vrat
        for l in ls: self.assertTrue(all(abs(y - ploty.DOVNITR) < 1e-6 for _, y in l.coords if y < 0.5))   # 0,3 m dovnitř
        delka = 19.4 + 2 * (ploty.DOVNITR + 0.8 - ploty.DOVNITR)            # čelo + kousky boků u ulice
        self.assertAlmostEqual(sum(l.length for l in ls), delka - ploty.BRANA, delta=0.1)

    def test_vjezd_nahradi_branu(self):
        vjezd = [(LineString([(10, -3), (10, 4)]), 3.6, False)]                   # cesta z ulice na pozemek
        ls = u_ulice(ploty.odhad(PARCELY, DUM, vjezd, [], []))
        self.assertEqual(len(ls), 2)
        self.assertAlmostEqual(sum(l.length for l in ls), 19.4 + 1.6 - 3.6, delta=0.1)   # jen mezera po cestě, žádná další

    def test_plot_podel_chodniku(self):
        ulice = [(LineString([(-10, -3), (30, -3)]), 10.0, True)]        # silnice s chodníky zasahuje 2 m do pozemku
        ls = [l for _, l in ploty.odhad(PARCELY, DUM, ulice, [], []) if l.bounds[3] < 3.5]
        self.assertTrue(ls)
        for l in ls: self.assertTrue(all(abs(y - (2 + ploty.DOVNITR)) < 1e-6 for _, y in l.coords if y < 2.5))

    def test_zahrada_jako_jina_plocha_neni_ulice(self):
        par = [(1, 13, None, box(5, 5, 15, 15)), (2, 14, 26, box(0, 0, 20, 20).difference(box(5, 5, 15, 15))),
               (3, 14, 17, box(-10, -6, 30, 0))]
        out = ploty.odhad(par, DUM, [(LineString([(-5, -50), (-5, 50)]), 3.6, False)], [], [])   # silnice 5 m od pozemku
        self.assertEqual(len(out), 2)                                       # jen čelo do ulice (s branou), žádné boky
        self.assertTrue(all(l.bounds[3] < 1.5 for _, l in out))

    def test_plot_z_dat_ma_prednost(self):
        out = ploty.odhad(PARCELY, DUM, [], [], [LineString([(-5, 0), (25, 0)])])
        self.assertEqual(u_ulice(out), [])

    def test_bez_domu_bez_plotu(self):
        self.assertEqual(ploty.odhad(PARCELY, [], [], [], []), [])

    def test_hash_je_stabilni(self):
        self.assertEqual(ploty.h('a'), 3904355907)                           # zlib.crc32, ne náhodný hash()


if __name__ == '__main__':
    unittest.main()
