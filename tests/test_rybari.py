"""Doplněk rybari: stromy po čtvercích do site/doplnky/rybari/ a seznam čtverců `st` u míst na břehu."""
import importlib.util
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('rybari_hook', ROOT / 'doplnky' / 'rybari' / 'overlay_hook.py')
hook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hook)


class StromyPoCtvercich(unittest.TestCase):
    def test_zapise_soubory_a_st(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            scena = tmp / 'c'
            scena.mkdir()
            # strom 16 m jihozápadně od ručního místa na břehu (203, 100): v obálce 30 m a na straně ke kameře
            (scena / 'scene.json').write_text(json.dumps({'buildings': [], 'trees': [[190, 90, 8, 3, 0, 0], [-250, -250, 8, 3, 0, 0]]}), encoding='utf-8')
            geo = types.SimpleNamespace(CHUNKS=[(0, 0)], HALF=300.0, chunk_center=lambda c: (0.0, 0.0), chunk_dir=lambda c: str(scena),
                                        to_local=lambda lon, lat: (lon, lat))
            (tmp / 'rybari.json').write_text(json.dumps({'voda': [[[0, 0], [200, 0], [200, 200], [0, 200]]], 'rozestup': 0, 'mista': [[100, 203]]}), encoding='utf-8')
            sys.modules['geo'] = geo
            try:
                out = hook.build_overlay({'data_file': tmp / 'rybari.json', 'site_dir': tmp / 'site', 'plugin_id': 'rybari'})
            finally:
                del sys.modules['geo']
            self.assertEqual(out['stromy'].keys(), {'0_0'})
            soubor = json.loads((tmp / 'site' / 'doplnky' / 'rybari' / 'stromy_0_0.json').read_text(encoding='utf-8'))
        self.assertEqual([t[:2] for t in soubor], [[190, 90]])               # daleký strom mimo obálku rybáře se nezapíše
        self.assertEqual(out['st'][-1], ['0_0'])                             # ruční místo je poslední
