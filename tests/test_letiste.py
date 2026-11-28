"""Doplněk letiste: build hook (doplnky/letiste/overlay_hook.py), přelety fungují i bez letiště."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('letiste_hook', ROOT / 'doplnky/letiste/overlay_hook.py')
H = importlib.util.module_from_spec(spec)
spec.loader.exec_module(H)
SAMPLE = json.loads((ROOT / 'priklady/letiste.sample.json').read_text(encoding='utf-8'))


def build(raw):
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / 'letiste.json'
        if raw is not None: f.write_text(json.dumps(raw), encoding='utf-8')
        return H.build_overlay({'data_file': f})


class TestLetiste(unittest.TestCase):
    def test_ukazka(self):
        out = build(SAMPLE)
        self.assertTrue(out['drahy'] and out['stani'])
        self.assertEqual(len(out['prelety']['cile']), 2)

    def test_jen_prelety(self):
        out = build({'prelety': {'cile': [{'q': [50.58, 14.65], 'r': 900}, {'q': [50.5]}]}})
        self.assertEqual(set(out), {'prelety'})
        self.assertEqual(len(out['prelety']['cile']), 1)          # cíl bez [lat, lon] se zahodí

    def test_nic(self):
        self.assertFalse(build(None))
        self.assertFalse(build({}))
        self.assertFalse(build({'prelety': {'cile': []}}))
        self.assertFalse(build({**SAMPLE, 'enabled': False}))
        self.assertEqual(set(build({k: v for k, v in SAMPLE.items() if k != 'prelety'})) & {'prelety'}, set())


if __name__ == '__main__':
    unittest.main()
