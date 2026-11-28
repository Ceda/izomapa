import unittest

import numpy as np

from nastroje.les_druhy import jehlicnan_px, podil


class LesDruhy(unittest.TestCase):
    def test_jehlicnan_px(self):
        px = np.array([[[40, 70, 45], [120, 110, 100], [60, 55, 50]]], np.uint8)   # tmavě zelená, holý listnáč, stín
        self.assertEqual(jehlicnan_px(px).tolist(), [[True, False, False]])

    def test_podil_jen_v_lese(self):
        les = np.zeros((20, 20), bool); les[:, :10] = True
        jehl = np.zeros((20, 20), bool); jehl[:, :5] = True; jehl[:, 15:] = True      # vpravo zelené pole mimo les
        p = podil(jehl, les, 3)
        self.assertAlmostEqual(p[10, 2], 1.0); self.assertAlmostEqual(p[10, 8], 0.0)
        self.assertEqual(p[10, 17], 0.0)                                               # mimo les se nepočítá


if __name__ == '__main__':
    unittest.main()
