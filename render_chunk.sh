#!/bin/sh
# vyrenderuje jeden čtverec mapy: ./render_chunk.sh 0,-1 [varianty]
# okraje s řezem zeminou se berou ze scény (strany bez souseda), všechny čtverce s průhledným pozadím
# rozlišení (0,2 nebo 0,1 m na pixel) si render.mjs vezme z "rozliseni" v mesto.json
set -e
C=$1; shift; V=${*:-"autumn winter spring summer lights"}
if [ "$C" = "0,0" ]; then D=build; else D=build/c$(echo $C | tr ',' '_'); fi
# kotva mřížky pixelů (render.html PARAMS.gx0/gy1): hodnota (z Liberce) je libovolná, jen musí být stejná pro všechny čtverce a rendery; změna posune mřížku proti hotovým dlaždicím
G="gx0=-1646.34559672906 gy1=988.7958500237901"
jedna() {
  s=$1
  # výstup do logu a kontrola návratového kódu node (dřív rozhodoval grep a pád renderu prošel jako HOTOVO)
  if [ "$s" = xmas_winter ] || [ "$s" = xmas_autumn ]; then     # průhledná vrstva vánoční výzdoby (vanoce.sh)
    rm -rf $D/tiles_$s
    node render.mjs dir=$D out=$D/tiles_$s season=${s#xmas_} mode=xmas alpha=1 $G > $D/render_$s.log 2>&1 || { tail -5 $D/render_$s.log; echo "RENDER SELHAL $C $s"; exit 1; }
  elif [ "$s" = lights ]; then
    node render.mjs dir=$D out=$D/tiles_lights season=autumn mode=lights alpha=1 $G > $D/render_$s.log 2>&1 || { tail -5 $D/render_$s.log; echo "RENDER SELHAL $C $s"; exit 1; }
  else
    node render.mjs dir=$D out=$D/tiles_$s season=$s alpha=1 $G > $D/render_$s.log 2>&1 || { tail -5 $D/render_$s.log; echo "RENDER SELHAL $C $s"; exit 1; }
  fi
  grep -c dlaždice $D/render_$s.log || true          # vrstva xmas může mít 0 dlaždic
}
# IZO_VARIANTY_NARAZ=3 (jakékoli číslo nad 1): varianty se kreslí všechny naráz, každá ve svém prohlížeči (stejné dlaždice, ~3× rychleji);
# stejná volba pouští souběžně i dzi.py, kde jde o paměť. Výchozí je po jedné.
if [ "${IZO_VARIANTY_NARAZ:-1}" -gt 1 ]; then
  P=""; for s in $V; do jedna $s & P="$P $!"; done
  for p in $P; do wait $p || exit 1; done
else
  for s in $V; do jedna $s; done
fi
echo HOTOVO $C
