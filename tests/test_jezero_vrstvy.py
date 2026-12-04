"""Stav hladiny jezera: přebarvení zimních dlaždic (nastroje/jezero_vrstvy.py)."""
import os, sys, unittest
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'nastroje'))
import jezero_vrstvy as V

LIT = np.rint(V.LED * 0.947).astype(np.uint8)                      # led na světle v renderu
SHADE = np.rint(V.LED * V.STIN * 0.947).astype(np.uint8)           # led ve stínu
MOLO, SNIH_STIN = (104, 80, 60), (164, 173, 196)                   # dřevo mola a sníh ve stínu: nejsou led


def dlazdice():
    rgb = np.zeros((8, 8, 3), np.uint8); rgb[:] = LIT
    rgb[0, :] = MOLO; rgb[1, :] = SHADE; rgb[2, 0] = SNIH_STIN
    yy, xx = np.mgrid[0:8, 0:8]
    return rgb, xx * 0.1 + 500.0, yy * 0.1 + 500.0, xx.astype(np.int64), yy.astype(np.int64)


class Vrstvy(unittest.TestCase):
    def test_rodina(self):
        k, sv, st = V.rodina(np.array([LIT, SHADE, MOLO, SNIH_STIN, (0, 0, 0)]))
        self.assertEqual(sv.tolist(), [True, False, False, False, False])
        self.assertEqual(st.tolist(), [False, True, False, False, False])
        self.assertAlmostEqual(float(k[0]), 0.947, 2); self.assertAlmostEqual(float(k[1]), 0.947, 2)

    def test_prebarvi_jen_led_uvnitr_obrysu(self):
        rgb, x, y, qx, qy = dlazdice()
        uvnitr = np.ones((8, 8), bool); uvnitr[:, 7] = False        # poslední sloupec je mimo obrys jezera
        d = np.full((8, 8), 200.0)                                   # daleko od břehu: voda kreslí všude
        o = V.prebarvi(rgb, uvnitr, 'voda', x, y, qx, qy, d)
        self.assertFalse(o[0, :, 3].any(), 'molo zůstává z podkladu')
        self.assertEqual(o[2, 0, 3], 0, 'sníh ve stínu není led')
        self.assertFalse(o[:, 7, 3].any(), 'mimo obrys nic')
        self.assertTrue(o[3:, :7, 3].all() and o[1, :7, 3].all())
        self.assertTrue((o[3:, :7, 2].astype(int) < 180).all(), 'voda je tmavší než led')
        # stín zůstane stínem: stejný povrch vyjde ve stínu tmavší
        lit2 = rgb.copy(); lit2[1, :] = LIT
        o2 = V.prebarvi(lit2, uvnitr, 'voda', x, y, qx, qy, d)
        self.assertTrue((o[1, :7, :3].astype(int).sum(1) < o2[1, :7, :3].astype(int).sum(1)).all())

    def test_voda_nechava_krajovy_led(self):
        rgb, x, y, qx, qy = dlazdice()
        o = V.prebarvi(rgb, np.ones((8, 8), bool), 'voda', x, y, qx, qy, np.full((8, 8), 0.5))
        self.assertFalse(o[..., 3].any(), 'půl metru od břehu zůstává led z podkladu')

    def test_stavy_se_lisi_a_jsou_deterministicke(self):
        rgb, x, y, qx, qy = dlazdice(); m = np.ones((8, 8), bool); d = np.full((8, 8), 200.0)
        out = {s: V.prebarvi(rgb, m, s, x, y, qx, qy, d) for s in V.STAVY}
        for s in V.STAVY: self.assertTrue(np.array_equal(out[s], V.prebarvi(rgb, m, s, x, y, qx, qy, d)))
        self.assertFalse(np.array_equal(out['voda'], out['led'])); self.assertFalse(np.array_equal(out['led'], out['snih']))

    def test_vzor_navazuje_pres_sev(self):
        # stejné světové souřadnice dají stejnou barvu bez ohledu na to, ve které dlaždici (čtverci) pixel leží
        x = np.linspace(100, 160, 50); y = np.linspace(-40, 30, 50); q = np.arange(50); d = np.full(50, 80.0)
        for s in V.STAVY:
            a, ma = V.povrch(s, x, y, q, q, d); b, mb = V.povrch(s, x[25:], y[25:], q[25:], q[25:], d[25:])
            self.assertTrue(np.array_equal(a[25:], b) and np.array_equal(ma[25:], mb))


if __name__ == '__main__':
    unittest.main()
