import importlib.util
import math
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('penalty_hook', Path(__file__).parents[1] / 'doplnky' / 'penalty' / 'overlay_hook.py')
hook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hook)


class Zpresneni(unittest.TestCase):
    def test_podle_bran(self):                          # hřiště čtverce -1,0 v Doksech a jeho brány z prep.py (props.goal)
        h = hook.zpresni([499.48, 813.3, 3.04, 101.55, 69.7], [[550.0, 807.95, 1.0, 4.607, 7.32], [449.0, 818.66, 1.0, 1.465, 7.32], [500, 813, 1, 0, 3.0]])
        self.assertAlmostEqual(h[0], 499.5, 2)
        self.assertAlmostEqual(h[3], math.hypot(101, 10.71), 2)
        self.assertAlmostEqual(math.cos(h[2]), -101 / h[3], 3)

    def test_bez_bran(self):
        self.assertEqual(hook.zpresni([0, 0, 0, 100, 60], [[50, 0, 0, 0, 3.0]]), [0, 0, 0, 100, 60])


if __name__ == '__main__':
    unittest.main()
