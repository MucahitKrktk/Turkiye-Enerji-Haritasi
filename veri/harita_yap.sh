#!/bin/sh
# İl ve ilçe sınırlarını sitenin okuduğu TopoJSON dosyalarına çevirir. Yalnızca sınırlar değişirse gerekir.
# Kullanım: veri/harita_yap.sh <adm1.json> <adm2.json> <çalışma klasörü>
# Kaynak: geoBoundaries TUR ADM1 ve ADM2 (OpenStreetMap, ODbL). Gereken: Node, mapshaper (MAPSHAPER ile yolu verilebilir).
set -e
M=${MAPSHAPER:-mapshaper}
PROJE=$(cd "$(dirname "$0")/.." && pwd)
T=$3
"$M" -i "$1" name=il -rename-fields il=shapeName -filter-fields il -o "$T/il.json"
"$M" -i "$2" name=ilce -rename-fields ilce=shapeName -filter-fields ilce -clean -join "$T/il.json" point-method -o "$T/ilce.json"
"$PROJE/.venv/bin/python" "$PROJE/veri/koordinat_bul.py" "$T/ilce.json" "$T/duzgun.json"
"$M" -i "$T/duzgun.json" name=ilce -simplify visvalingam weighted 9% keep-shapes -clean -dissolve il name=iller + \
  -o "$PROJE/site/veri/iller.topo.json" target=iller format=topojson quantization=20000
mkdir -p "$PROJE/site/veri/il" "$T/il"
"$M" -i "$T/duzgun.json" name=ilce -clean -split slug -filter-fields ilce target='*' \
  -o "$T/il" format=topojson quantization=10000 singles
for f in "$T"/il/*.json; do cp "$f" "$PROJE/site/veri/il/$(basename "$f" .json).topo.json"; done
