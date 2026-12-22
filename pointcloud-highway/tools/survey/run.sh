#!/usr/bin/env bash
# Rebuild data/<site>.{json,lpc,road} from the public sources (about 6 GB of downloads, 10 GB of scratch space).
#   python: numpy scipy matplotlib pillow · node: npm i --no-save draco3dgltf meshoptimizer
# By downloading the point cloud you accept the terms of the Tokyo Metropolitan Government (see README).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$here/../.."
export SURVEY_WORK="${SURVEY_WORK:-$here/.work}" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
mkdir -p "$SURVEY_WORK/lp" "$SURVEY_WORK/plateau"
[ -f "$SURVEY_WORK/plateau/ds.json" ] || curl -sSf -o "$SURVEY_WORK/plateau/ds.json" https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets
node "$here/affine.mjs"
xargs -P 8 -I{} python3 "$here/1_fetch_lidar.py" {} < "$here/meshes.txt"
for site in hakozaki ohashi; do
  node "$root/tools/build_data.mjs" "$site"; rm -f "$SURVEY_WORK/lp/${site}_osm.json"; cp "$root/data/$site.json" "$SURVEY_WORK/lp/${site}_osm.json"
  node "$here/plateau_fetch.mjs" "$site" bldg_lod1 brid_lod2; node "$here/plateau_extract.mjs" "$site"
  python3 "$here/2_terrain.py" "$site"; python3 "$here/3_heights.py" "$site"
done
xargs -P 4 -I{} python3 "$here/4_classify.py" {} < "$here/meshes.txt"
xargs -P 4 -I{} python3 "$here/4_classify.py" {} pave < "$here/meshes.txt"
for site in hakozaki ohashi; do
  python3 "$here/5_pack.py" "$site" json; python3 "$here/5_pack.py" "$site" lpc
  node "$root/tools/bake_roads.mjs" "$site" "$SURVEY_WORK"/lp/pave/${site}_*.f32
done
