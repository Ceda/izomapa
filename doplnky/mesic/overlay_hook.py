"""Měsíc nad vodou (doplněk): vodní plochy v pixelech mapy stejně jako doplněk mlha (jezero z lode.json, ruční `voda`
a rybníky od `rybniky_ha` z assets/doplnky/mesic.json). Bez vody se doplněk vypne."""
from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    if not Path(ctx['data_file']).is_file():
        return False
    spec = importlib.util.spec_from_file_location('_izomapa_mlha_hook', Path(__file__).parents[1] / 'mlha' / 'overlay_hook.py')
    mlha = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mlha)
    return mlha.build_overlay(ctx)
