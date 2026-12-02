#!/usr/bin/env python3
"""提供データに付いている全国 250 m メッシュの一覧 (geojson) から、市区町村ごとの中心 (メッシュ中心の平均) を出す。
居住地 (市区町村コード) を地図や一覧に出すために使う。出力: $TG_AGG/cities.json = {コード: [名称, 緯度, 経度, メッシュ数]}"""
import json, os, re, sys
src = os.path.join(os.environ.get("TG_DRIVE", "/tmp/tg/drive"), "03_all_250m_meshes_client_tochigi.geojson"); out = os.path.join(os.environ.get("TG_AGG", "/tmp/tg/agg"), "cities.json")
pat = re.compile(r'"coordinates":\[\[\[([\d.]+),([\d.]+)\].*?"citycode":"(\d+)","cityname":"([^"]*)"'); acc = {}
with open(src, encoding="utf-8") as f:
    buf = ""
    while True:
        chunk = f.read(8 << 20)
        if not chunk: break
        buf += chunk; cut = buf.rfind('{"type":"Feature"'); part, buf = buf[:cut], buf[cut:]
        for m in pat.finditer(part):
            a = acc.setdefault(m.group(3), [m.group(4), 0.0, 0.0, 0]); a[1] += float(m.group(2)) + 1 / 960; a[2] += float(m.group(1)) + 1 / 640; a[3] += 1
    for m in pat.finditer(buf):
        a = acc.setdefault(m.group(3), [m.group(4), 0.0, 0.0, 0]); a[1] += float(m.group(2)) + 1 / 960; a[2] += float(m.group(1)) + 1 / 640; a[3] += 1
res = {k: [v[0], round(v[1] / v[3], 4), round(v[2] / v[3], 4), v[3]] for k, v in acc.items()}
json.dump(res, open(out, "w"), ensure_ascii=False); print(len(res), "cities", res.get("09201"), res.get("13104"))
