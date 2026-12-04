"""Vyhodnocení družicového snímku Copernicus WIC nad jezerem (nastroje/jezero_druzice.py), bez sítě."""
import os, sys, unittest
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'nastroje'))
import jezero_druzice as S


class Druzice(unittest.TestCase):
    M = np.ones((10, 10), bool)

    def w(self, **podily):                                          # rastr 10×10 s danými počty pixelů tříd
        a = np.full(100, S.VODA, np.uint8); i = 0
        for trida, n in podily.items(): a[i:i + n] = {'led': S.LED, 'mrak': 205, 'ostatni': 254, 'nic': 255}[trida]; i += n
        return a.reshape(10, 10)

    def test_voda_led(self):
        q = np.zeros((10, 10), np.uint8)
        self.assertEqual(S.vyhodnot(self.w(), q, self.M)['stav'], 'voda')
        r = S.vyhodnot(self.w(led=95), q, self.M); self.assertEqual((r['stav'], r['iceFraction'], r['validFraction']), ('led', 0.95, 1.0))

    def test_mrak_neni_voda(self):
        q = np.zeros((10, 10), np.uint8)
        r = S.vyhodnot(self.w(mrak=60), q, self.M); self.assertEqual((r['stav'], r['validFraction']), ('nezname', 0.4))
        self.assertEqual(S.vyhodnot(self.w(nic=100), q, self.M)['stav'], 'nezname')
        self.assertIsNone(S.vyhodnot(self.w(nic=100), q, self.M)['iceFraction'])

    def test_smiseny_snimek(self):
        self.assertEqual(S.vyhodnot(self.w(led=50), np.zeros((10, 10), np.uint8), self.M)['stav'], 'nezname')

    def test_kvalita(self):
        q = np.zeros((10, 10), np.uint8); q.ravel()[:50] = 3          # polovina pixelů v minimální kvalitě
        self.assertEqual(S.vyhodnot(self.w(led=100), q, self.M)['stav'], 'nezname')
        r = S.vyhodnot(self.w(led=100), None, self.M)                 # chybějící vrstva kvality: nerozhoduje se
        self.assertEqual((r['stav'], r['qa']), ('nezname', False))

    def test_hranice_a_maska(self):
        self.assertEqual(S.rozhodni(0.69, 1.0), 'nezname'); self.assertEqual(S.rozhodni(0.7, 0.8), 'led'); self.assertEqual(S.rozhodni(0.7, 0.2), 'voda')
        self.assertEqual(S.rozhodni(0.9, 0.79), 'nezname'); self.assertEqual(S.rozhodni(None, None), 'nezname')
        self.assertEqual(S.vyhodnot(self.w(), np.zeros((10, 10), np.uint8), np.zeros((10, 10), bool))['stav'], 'nezname')
        m = S.maska_jezera([[[0, 0], [0, 10], [10, 10], [10, 0]]], [0, 0, 10, 10], 20, 20)
        self.assertFalse(m[0].any() or m[:, 0].any(), 'pixel u břehu je pryč'); self.assertTrue(m[10, 10])

    def test_report(self):
        r = [{'datum': '2026-01-05T10:20:00Z', 'id': 'a', 'validFraction': 0.9, 'iceFraction': 0.95, 'stav': 'led'},
             {'datum': '2026-01-20T10:20:00Z', 'id': 'b', 'validFraction': 0.3, 'iceFraction': 1.0, 'stav': 'nezname'}]
        t = S.report(r, '2025-12-01', '2026-02-28')
        self.assertIn('Nejdelší výpadek bez rozhodnutí: 54 dní', t); self.assertIn('| 2026-W02 | 1 | 1 | 1 | 0 |', t)


if __name__ == '__main__':
    unittest.main()
