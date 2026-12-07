"""Přiřazení objektů RÚIAN k budovám (třída, podlaží, druh konstrukce)."""
import importlib.util
from pathlib import Path
import sys
import types
import unittest
import shapely

sys.modules.setdefault('geo', types.ModuleType('geo'))      # bez mesto.json (CI)
spec = importlib.util.spec_from_file_location('ruian', Path(__file__).resolve().parents[1] / 'nastroje/ruian.py')
ruian = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ruian)


class TestRuian(unittest.TestCase):
    def test_druh_konstrukce(self):
        b = {'a': shapely.box(0, 0, 10, 10), 'b': shapely.box(20, 0, 30, 10), 'c': shapely.box(40, 0, 50, 10)}
        o = [(shapely.box(0, 0, 10, 10), 7, 1, 61), (shapely.box(20, 0, 30, 10), 7, 2, None), (shapely.box(40, 0, 50, 10), 19, None, 6)]
        out = ruian.prirad(b, o)
        self.assertEqual(out['a'], ['house', 1, 61])
        self.assertEqual(out['b'], ['house', 2])                  # bez konstrukce zůstane dvojice
        self.assertEqual(out['c'], [None, None, 6])               # jen konstrukce taky stačí


if __name__ == '__main__':
    unittest.main()
