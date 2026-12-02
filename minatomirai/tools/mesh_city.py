#!/usr/bin/env python3
"""提供データに付いている 250 m メッシュの一覧から、栃木県内のメッシュ → 市町コード の対応を作る ($TG_AGG/mesh_city.json)。周遊先を市町別にまとめるのに使う。"""
import json, os, re
src = os.path.join(os.environ.get("TG_DRIVE", "/tmp/tg/drive"), "03_all_250m_meshes_client_tochigi.geojson"); out = os.path.join(os.environ.get("TG_AGG", "/tmp/tg/agg"), "mesh_city.json")
pat = re.compile(r'"id":(\d+),"name":"[^"]*","map_url":"[^"]*","status":"[^"]*","text":"[^"]*","citycode":"(09\d+)"'); res = {}
with open(src, encoding="utf-8") as f:
    buf = ""
    while True:
        chunk = f.read(8 << 20)
        if not chunk: break
        buf += chunk; cut = buf.rfind('{"type":"Feature"'); part, buf = buf[:cut], buf[cut:]
        for m in pat.finditer(part): res[m.group(1)] = m.group(2)
    for m in pat.finditer(buf): res[m.group(1)] = m.group(2)
json.dump(res, open(out, "w")); print(len(res), "meshes in Tochigi")
