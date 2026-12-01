"""Pověsti (doplněk): místa z assets/doplnky/povesti.json promítne do mapy a obrázky (assets/doplnky/povesti/<soubor>)
převede na pixel-art do site/doplnky/povesti/img/ (jako fotky míst v overlay.py). Místo bez pověstí nebo mimo mapu vynechá."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

JISTOTY = {'dolozena', 'stredni', 'slaba'}


def pixel(src: Path, dst: Path, h: int = 120, barev: int = 48) -> None:
    from PIL import Image                                # jako pixel_foto v overlay.py: zmenšit, omezit paletu, bezeztrátově
    with Image.open(src) as im:
        im = im.convert('RGB')
        im = im.resize((max(1, round(im.width * h / im.height)), h), Image.BOX)
        im.quantize(barev, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB').save(dst, lossless=True)


def build_overlay(ctx: dict[str, Any]) -> dict[str, Any] | bool:
    f = ctx['data_file']
    if not f.is_file():
        return False
    raw = json.loads(f.read_text(encoding='utf-8')).get('mista') or []
    cam, img_src = ctx['cam'], f.parent / 'povesti'
    grounds, half = cam.get('grounds') or [], cam.get('half') or 0
    img_dst = Path(ctx['site_dir']) / 'doplnky' / 'povesti' / 'img'
    out = []
    for m in raw:
        try:                                             # ručně psaný soubor nesmí shodit sdílený overlay.py
            lat, lon = float(m['lat']), float(m['lon'])
            pov = [p for p in m['povesti'] if p.get('nazev') and p.get('text')]
        except (KeyError, TypeError, ValueError):
            continue
        x, y = (lon - cam['lon0']) * cam['kx'], (lat - cam['lat0']) * cam['ky']
        if not pov or not any(abs(x - g['cx']) <= half and abs(y - g['cy']) <= half for g in grounds):
            continue
        P = []
        for p in pov:
            q = {k: p[k] for k in ('nazev', 'text', 'druh') if p.get(k)}
            q['jistota'] = p.get('jistota') if p.get('jistota') in JISTOTY else 'slaba'
            q['zdroje'] = [z for z in p.get('zdroje') or [] if isinstance(z, dict) and str(z.get('url', '')).startswith('https://')]
            o = img_src / str(p.get('obrazek', ''))
            if p.get('obrazek') and o.is_file():
                img_dst.mkdir(parents=True, exist_ok=True)
                pixel(o, img_dst / (o.stem + '.webp'))
                q['img'] = f'doplnky/povesti/img/{o.stem}.webp'
            P.append(q)
        P.sort(key=lambda q: ['dolozena', 'stredni', 'slaba'].index(q['jistota']))   # nejlépe doložená první
        ix, iy = ctx['project_xy'](lat, lon)
        out.append({'n': str(m.get('nazev', ''))[:80], 'lat': lat, 'lon': lon, 'ix': round(ix, 1), 'iy': round(iy, 1), 'p': P})
    return {'m': out} if out else False
