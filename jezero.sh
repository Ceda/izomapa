#!/bin/sh
# Stav hladiny jezera v zimním pohledu (voda, tenký led, holý led, poprašek, sníh na ledu, tání) jako průhledné vrstvy nad zimními dlaždicemi.
# Zapíná "jezero_vrstvy": true v mesto.json, obrys jezera je "voda" v assets/doplnky/lode.json.
# ./jezero.sh            po novém renderu zimy nebo změně vzhledu (pár minut, bez 3D renderu); ./postav.sh ho pouští sám
# Prohlížeč vrstvu ukáže jen v zimě a jen když je stav hladiny známý (?jezero=voda|tenky|led|poprasek|snih|tani), viz web/js/10-vrstvy.js.
set -e
cd "$(dirname "$0")"
if [ -f .venv/bin/activate ]; then . .venv/bin/activate; else . .venv/Scripts/activate; fi
export PYTHONUTF8=1
KEEP=$(python nastroje/jezero_vrstvy.py)
echo "čtverce s hladinou jezera: ${KEEP:-žádné}"
for c in $KEEP; do
  D=$( [ "$c" = "0,0" ] && echo build || echo build/c$(echo $c | tr ',' '_') )
  OK=""; for x in jezero_voda jezero_tenky jezero_led jezero_poprasek jezero_snih jezero_tani; do [ -f $D/tiles_$x/info.json ] && OK="$OK $x"; done
  if [ "$c" = "0,0" ]; then python dzi.py $OK; else python dzi.py --chunk $c $OK; fi
done
# z tiles.json a ze site/ pryč vrstvy čtverců, kde už hladina není (nebo je funkce vypnutá)
if [ -f site/tiles.json ]; then python - $KEEP <<'PY'      # if, ne &&: chyba pythonu skript zastaví (set -e)
import json, os, shutil, sys
keep = set(sys.argv[1:])
t = json.load(open('site/tiles.json'))
def clean(d, key, kde):
    for v in ('jezero_voda', 'jezero_tenky', 'jezero_led', 'jezero_poprasek', 'jezero_snih', 'jezero_tani'):
        if v in d and (key not in keep or not os.path.exists(f'{kde}/tiles_{v}/info.json')):
            del d[v]; shutil.rmtree(f"site/tiles/{'' if key == '0,0' else 'c' + key.replace(',', '_') + '/'}{v}", ignore_errors=True); print('odstraněno', key, v)
clean(t, '0,0', 'build')
for ch in t.get('chunks', {}).values(): clean(ch, f"{ch['chunk'][0]},{ch['chunk'][1]}", f"build/c{ch['chunk'][0]}_{ch['chunk'][1]}")
json.dump(t, open('site/tiles.json.tmp', 'w')); os.replace('site/tiles.json.tmp', 'site/tiles.json')   # atomicky jako dzi.py
PY
fi
python build_html.py > /dev/null
echo "Hotovo."
