import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

from nastroje.vrtule import slouceni, vrtule


def _load_hook():
    spec = importlib.util.spec_from_file_location('vrtule_hook', Path('doplnky/vrtule/overlay_hook.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestVrtule(unittest.TestCase):
    def test_osm_parsing_and_dedup(self):
        els = [
            {
                'type': 'node', 'id': 10, 'lat': 50.870965, 'lon': 15.028550,
                'tags': {
                    'power': 'generator', 'generator:source': 'wind',
                    'height:hub': '65 m', 'rotor:diameter': '50',
                    'generator:output:electricity': '2 MW', 'name': 'VTE Sever',
                },
            },
            {
                'type': 'way', 'id': 11, 'center': {'lat': 50.870970, 'lon': 15.028560},
                'tags': {'power': 'generator', 'generator:source': 'wind'},
            },
            {
                'type': 'node', 'id': 20, 'lat': 50.880000, 'lon': 15.040000,
                'tags': {'power': 'generator', 'generator:source': 'wind', 'height': '100', 'rotor:diameter': '52'},
            },
            {
                'type': 'node', 'id': 30, 'lat': 50.890000, 'lon': 15.050000,
                'tags': {'power': 'generator', 'generator:source': 'solar'},
            },
        ]
        res = vrtule(els)
        self.assertEqual(len(res), 2)
        self.assertEqual(res[0]['osm'], 'node/10')
        self.assertEqual(res[0]['h'], 65.0)
        self.assertEqual(res[0]['r'], 25.0)
        self.assertEqual(res[0]['vykon'], '2 MW')
        self.assertEqual(res[0]['nazev'], 'VTE Sever')
        # height=100 minus r=26 -> hub height 74.0
        self.assertEqual(res[1]['osm'], 'node/20')
        self.assertEqual(res[1]['h'], 74.0)
        self.assertEqual(res[1]['r'], 26.0)

    def test_slouceni_preserves_custom_overrides(self):
        stare = [
            {'osm': 'node/10', 'lat': 50.870965, 'lon': 15.028550, 'h': 65.0, 'r': 25.0,
             'nazev': 'Moje větrná elektrárna', 'popis': 'Vlastní lokální popis', 'tubus': False},
            {'lat': 50.860000, 'lon': 15.020000, 'h': 50.0, 'r': 20.0, 'nazev': 'Ruční elektrárna'},
        ]
        nove = [
            {'osm': 'node/10', 'lat': 50.870965, 'lon': 15.028550, 'h': 65.0, 'r': 25.0},
        ]
        res = slouceni(stare, nove)
        self.assertEqual(len(res), 2)
        self.assertEqual(res[0]['nazev'], 'Moje větrná elektrárna')
        self.assertEqual(res[0]['popis'], 'Vlastní lokální popis')
        self.assertIs(res[0]['tubus'], False)
        self.assertEqual(res[1]['nazev'], 'Ruční elektrárna')

    def test_overlay_hook(self):
        hook = _load_hook()
        cam = {'lon0': 15.0, 'lat0': 50.8, 'kx': 70000.0, 'ky': 110574.0}
        with tempfile.TemporaryDirectory() as td:
            f = Path(td, 'vrtule.json')
            self.assertFalse(hook.build_overlay({'data_file': f, 'cam': cam}))
            f.write_text(json.dumps({'enabled': False, 'vrtule': [{'lat': 50.87, 'lon': 15.03}]}), encoding='utf-8')
            self.assertFalse(hook.build_overlay({'data_file': f, 'cam': cam}))
            f.write_text(json.dumps({
                'vrtule': [
                    {'lat': 50.871, 'lon': 15.029, 'h': 65.0, 'r': 25.0, 'nazev': 'VTE 1', 'vykon': '2 MW'},
                    {'lat': 50.872, 'lon': 15.030, 'h': 70.0, 'r': 28.0, 'tubus': False},
                ]
            }), encoding='utf-8')
            out = hook.build_overlay({'data_file': f, 'cam': cam})
            self.assertIsInstance(out, dict)
            self.assertEqual(len(out['vrtule']), 2)
            self.assertTrue(out['vrtule'][0]['tubus'])
            self.assertFalse(out['vrtule'][1]['tubus'])
            self.assertEqual(out['vrtule'][0]['vykon'], '2 MW')
            self.assertNotIn('ma_misto', out['vrtule'][0])

            # lokální mista.json do 35 m označí ma_misto=True, aby lokální popisek přepsal obecný z OSM
            Path(td, 'mista.json').write_text(json.dumps([{'nazev': 'Moje VTE', 'lat': 50.87105, 'lon': 15.02905, 'text': 'Lokální popis'}]), encoding='utf-8')
            out2 = hook.build_overlay({'data_file': f, 'cam': cam, 'root_dir': td})
            self.assertTrue(out2['vrtule'][0].get('ma_misto'))
            self.assertNotIn('ma_misto', out2['vrtule'][1])


if __name__ == '__main__':
    unittest.main()
