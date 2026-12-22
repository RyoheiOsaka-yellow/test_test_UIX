#!/usr/bin/env bash
# src/ を連結して単一 HTML（index.html）を生成する。
set -euo pipefail
cd "$(dirname "$0")"
out=index.html
{
  cat src/00_head.html
  for f in src/05_logo.js src/10_data.js src/20_core.js src/22_render.js src/23_shapes.js src/30_site.js src/40_building.js src/50_interior.js src/55_overhead.js src/56_lanes.js src/57_mep.js src/58_detail.js src/59_floors.js src/60_movers.js src/65_assets.js src/66_people.js src/70_ui.js; do
    printf '\n// ===== %s =====\n' "$f"; cat "$f"
  done
  cat src/99_tail.html
} > "$out"
echo "built $out ($(wc -c < "$out") bytes, $(wc -l < "$out") lines)"
# 多人数版（XANTALOS Space）：同じモデル＋ src/80_space.js。space-server から配信する。
{ head -n -"$(wc -l < src/99_tail.html)" "$out"; for f in src/80_space.js src/81_space_nav.js src/82_space_gesture.js src/83_space_local.js; do printf '\n// ===== %s =====\n' "$f"; cat "$f"; done; cat src/99_tail.html; } > space.html
echo "built space.html ($(wc -c < space.html) bytes)"
# 画像を base64 で埋め込んだ単体配布版も生成する
python3 -I - <<'PY'
import base64, re, os
s = open("index.html", encoding="utf-8").read()
def rep(m):
    p = m.group(1)
    if not os.path.exists(p): return m.group(0)
    mime = "model/gltf-binary" if p.endswith(".glb") else "application/octet-stream" if p.endswith(".hdr") else "image/png" if p.endswith(".png") else "image/jpeg"
    return '"data:%s;base64,' % mime + base64.b64encode(open(p,"rb").read()).decode() + '"'
s = re.sub(r'"((?:img|models)/[^"]+\.(?:jpg|png|glb|hdr))"', rep, s)
# 多人数版のオフライン体験版（サーバーなしで HTML だけで動く。画像・モデルを埋め込む）
sp = open("space.html", encoding="utf-8").read()
sp = re.sub(r'"((?:img|models)/[^"]+\.(?:jpg|png|glb|hdr))"', rep, sp)
open("xantalos-space-demo.html", "w", encoding="utf-8").write(sp)
print("built xantalos-space-demo.html (%d bytes)" % os.path.getsize("xantalos-space-demo.html"))
out = "xantalos-ota-factory-standalone.html"
if os.path.exists("yellow-ota-factory-standalone.html"): os.remove("yellow-ota-factory-standalone.html")
open(out, "w", encoding="utf-8").write(s)
print("built %s (%d bytes)" % (out, os.path.getsize(out)))
PY
