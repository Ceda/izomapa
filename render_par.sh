#!/bin/sh
# Souběžný render: nejdřív scény všech čtverců (prep), pak jen změněné čtverce render (všechny varianty) -> dzi.
# ./render_par.sh            souběh podle paměti a jader: kolik čtverců najednou a kolik variant v každém naráz
# ./render_par.sh 2          ručně 2 čtverce najednou; 1 = postaru jeden po druhém (varianty pak po jedné)
# ./render_par.sh 2 "0,0 1,0"  jen vybrané čtverce
# Volby prostředí (všechny nepovinné):
#   IZO_PAMET_GB=24          kolik paměti smí stavba použít (výchozí: celá paměť počítače; skript neměří, kolik je zrovna volno)
#   IZO_VARIANTY_NARAZ=1     kolik variant jednoho čtverce naráz (výchozí podle paměti a počtu změněných čtverců; 1 = po jedné)
#   IZO_DZI_VLAKNA=4         vlákna kódování dlaždic v jednom procesu dzi.py
#   IZO_DZI_KASKADA=1        rychlejší zmenšené úrovně za cenu drobně jiných oddálených dlaždic (viz dzi.py)
# Časy čtverců jsou v build/render_par.log. Na Macu M4 (16 GB) vyšly 3 čtverce najednou zhruba 2× rychleji než po jednom.
set -e
cd "$(dirname "$0")"
if [ -f .venv/bin/activate ]; then . .venv/bin/activate; else . .venv/Scripts/activate; fi   # Windows: Scripts
export PYTHONUTF8=1
RUCNE=$1
LIST=${2:-$(python -c "import geo; print(' '.join(f'{i},{j}' for i, j in sorted(geo.CHUNKS)))")}
# volba souběhu: volba prep|render <počet čtverců> -> „čtverců_najednou variant_naráz“
volba() {
python - "$1" "$2" "$RUCNE" <<'PY'
import os, sys
faze, k, rucne = sys.argv[1], int(sys.argv[2]), sys.argv[3]
var = os.environ.get('IZO_VARIANTY_NARAZ')
if rucne: print(rucne, var or 1); sys.exit()
try:
    import ctypes
    if sys.platform == 'darwin':
        import subprocess; mem = int(subprocess.check_output(['sysctl', '-n', 'hw.memsize']))
    elif sys.platform.startswith('linux'):
        mem = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES')
    else:
        class M(ctypes.Structure): _fields_ = [('l', ctypes.c_ulong), ('m', ctypes.c_ulong), ('t', ctypes.c_ulonglong), ('a', ctypes.c_ulonglong)] + [(f'x{i}', ctypes.c_ulonglong) for i in range(5)]
        s = M(); s.l = ctypes.sizeof(M); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s)); mem = s.t
except Exception:
    mem = 8 << 30
# na čtverec ~4 GB paměti (render v prohlížeči + systém), u detailního rozlišení ~8 GB (skládání dlaždic dzi.py
# potřebuje až 8 GB na variantu); na čtverec aspoň 3 jádra; nejvýš 4
import geo
na_ctverec = 4 if geo.MPP >= 0.2 else 8
jader = os.cpu_count() or 2
gb = float(os.environ.get('IZO_PAMET_GB') or mem / 2 ** 30)
par = max(1, min(4, int(gb / na_ctverec), jader // 3))
if faze == 'prep':        # scéna: jedno jádro a do ~5 GB na čtverec, proto jich může běžet víc než renderů
    print(max(1, min(k, max(par, min(jader * 3 // 4, int(gb / 5))))), 1); sys.exit()
par = min(par, k)
# varianty naráz: každá další je v dzi.py další obraz čtverce v paměti. Bez IZO_PAMET_GB se počítá jen s polovinou paměti
# (kolik je opravdu volno, skript neví); málo změněných čtverců = víc variant naráz
volno = gb if os.environ.get('IZO_PAMET_GB') else gb / 2
print(par, var or max(1, min(5, int(volno / (par * na_ctverec)))))
PY
}
if [ "$RUCNE" = volba ]; then for k in 1 2 3 4 8; do RUCNE=; echo "$k změněných čtverců: $(volba render $k) (čtverců najednou, variant naráz)"; done; exit 0; fi   # ./render_par.sh volba = jen vypíše, co by zvolil
mkdir -p build; : > build/render_par.log; : > build/render_zmenene
T0=$(date +%s)
set -- $(volba prep $(echo $LIST | wc -w))
echo "scény: souběžně $1 čtverců"
echo $LIST | tr ' ' '\n' | IZO_FAZE=prep xargs -P "$1" -n 1 ./render_ctverec.sh
ZMENENE=$(tr '\n' ' ' < build/render_zmenene)
if [ -n "$ZMENENE" ]; then
  set -- $(volba render $(echo $ZMENENE | wc -w))
  export IZO_VARIANTY_NARAZ=$2
  # vlákna kódování dlaždic (dzi.py): jádra se dělí mezi souběžné čtverce a varianty, ať se procesy navzájem nebrzdí
  [ -n "$IZO_DZI_VLAKNA" ] || export IZO_DZI_VLAKNA=$(python -c "import os; print(max(2, (os.cpu_count() or 4) // ($1 * $2)))")
  echo "render: souběžně $1 čtverců, v každém $2 variant naráz"
  echo $ZMENENE | tr ' ' '\n' | IZO_FAZE=render xargs -P "$1" -n 1 ./render_ctverec.sh
fi
echo "render hotov za $(( ($(date +%s) - T0) / 60 )) min" | tee -a build/render_par.log
