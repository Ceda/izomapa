"""Rybaření (minihra): místa na břehu a obrys vody pro hru. Místa spočítá hook doplňku rybari (obrys vody z
assets/doplnky/lode.json nebo vlastní "voda", mimo pláže, půjčovny, domy a kmeny) z assets/doplnky/rybareni.json;
prohlížeči předá místa na břehu, stromy u nich a obrys vody ve světových souřadnicích (m), kdyby nebyl zapnutý doplněk lode,
a pláže a trasy parníků z lode.json (hejna ryb se jim vyhýbají)."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = Path(ctx['data_file'])
    if not f.is_file():
        return False
    spec = importlib.util.spec_from_file_location('_izomapa_rybari_hook', Path(__file__).parents[1] / 'rybari' / 'overlay_hook.py')
    rybari = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(rybari)
    out = rybari.build_overlay(ctx)
    if not out or not out.get('breh'):
        return False                                    # bez vody nebo bez míst na břehu se hrát nedá
    raw = json.loads(f.read_text(encoding='utf-8'))
    lf = f.with_name('lode.json')
    lode = json.loads(lf.read_text(encoding='utf-8')) if lf.is_file() else {}
    voda = raw.get('voda') or lode.get('voda') or []
    import geo
    xy = lambda q: [round(float(v), 1) for v in geo.to_local(q[1], q[0])]   # [lat, lon] -> [x, y]
    from plugins import discover_plugin_configs
    rybari_zap = 'rybari' in discover_plugin_configs(ctx['mesto'], Path(ctx['assets_dir']), Path(ctx['plugin_dir']).parent)
    return {'breh': out['breh'], 'stromy': {} if rybari_zap else out.get('stromy', {}),   # stromy u míst (zakrytí hráče) už předá doplněk rybari
            'voda': [[xy(q) for q in r] for r in voda if len(r) >= 3],
            'plaze': [[xy(q) for q in p['q']] for p in lode.get('plaze') or [] if len(p.get('q') or []) >= 3],
            'trasy': [[xy(q) for q in p['trasa']] for p in lode.get('parniky') or [] if len(p.get('trasa') or []) >= 2]}
