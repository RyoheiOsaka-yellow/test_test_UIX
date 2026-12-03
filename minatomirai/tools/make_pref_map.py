#!/usr/bin/env python3
"""県全域の表示に使う下敷きを作る。
  data/utsunomiya/pref_map.jpg   栃木県とその周り (地理院タイル 淡色地図)
  data/utsunomiya/kanto_map.jpg  関東〜南東北 (同)
  data/utsunomiya/pref_geo.json  {inner, outer: [南, 西, 北, 東], w/h, prefs: [{n, c: [県庁の緯度, 経度], poly: [[緯度, 経度, ...], ...]}]}
都道府県の形は 地球地図日本 (国土地理院) をもとにした japan.geojson (dataofjapan/land) を間引いたもの。県庁の位置は各都道府県庁の所在地 (概略)。"""
import json, math, os, sys, urllib.request
import numpy as np
from PIL import Image
from shapely.geometry import shape, box
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); DATA = os.path.join(ROOT, "data", "utsunomiya"); WORK = os.environ.get("TG_WORK", "/tmp/tg"); TILES = os.path.join(WORK, "pale"); os.makedirs(TILES, exist_ok=True)
INNER = (36.15, 139.28, 37.20, 140.34); OUTER = (34.85, 138.05, 38.45, 141.45)
def mosaic(roi, Z, W, name, q):
    lat0, lon0, lat1, lon1 = roi; H = int(W * (lat1 - lat0) * 110940 / ((lon1 - lon0) * 111320 * math.cos(math.radians((lat0 + lat1) / 2)))); n = 2 ** Z
    lon = lon0 + (np.arange(W) + 0.5) / W * (lon1 - lon0); lat = lat1 - (np.arange(H) + 0.5) / H * (lat1 - lat0); LON, LAT = np.meshgrid(lon, lat)
    fx = (LON + 180) / 360 * n; fy = (1 - np.log(np.tan(np.radians(LAT)) + 1 / np.cos(np.radians(LAT))) / np.pi) / 2 * n
    tx = np.floor(fx).astype(int); ty = np.floor(fy).astype(int); px = ((fx - tx) * 256).astype(int); py = ((fy - ty) * 256).astype(int); out = np.full((H, W, 3), 222, np.uint8)
    for x in range(tx.min(), tx.max() + 1):
        for y in range(ty.min(), ty.max() + 1):
            fn = os.path.join(TILES, f"{Z}_{x}_{y}.png")
            if not os.path.exists(fn):
                try: open(fn, "wb").write(urllib.request.urlopen(urllib.request.Request(f"https://cyberjapandata.gsi.go.jp/xyz/pale/{Z}/{x}/{y}.png", headers={"User-Agent": "city-3d-map/1.0"}), timeout=60).read())
                except Exception: open(fn, "wb").write(b"")
            if os.path.getsize(fn) == 0: continue
            t = np.array(Image.open(fn).convert("RGB")); m = (tx == x) & (ty == y)
            if m.any(): out[m] = t[py[m], px[m]]
    fn = os.path.join(DATA, name); Image.fromarray(out).save(fn, "JPEG", quality=q, optimize=True, progressive=True); print(name, (W, H), os.path.getsize(fn)); return W, H
CAP = {"北海道": (43.06, 141.35), "青森県": (40.82, 140.74), "岩手県": (39.70, 141.15), "宮城県": (38.27, 140.87), "秋田県": (39.72, 140.10), "山形県": (38.24, 140.36), "福島県": (37.75, 140.47), "茨城県": (36.34, 140.45), "栃木県": (36.57, 139.88), "群馬県": (36.39, 139.06),
       "埼玉県": (35.86, 139.65), "千葉県": (35.60, 140.12), "東京都": (35.69, 139.69), "神奈川県": (35.45, 139.64), "新潟県": (37.90, 139.02), "富山県": (36.70, 137.21), "石川県": (36.59, 136.63), "福井県": (36.07, 136.22), "山梨県": (35.66, 138.57), "長野県": (36.65, 138.18),
       "岐阜県": (35.39, 136.72), "静岡県": (34.98, 138.38), "愛知県": (35.18, 136.91), "三重県": (34.73, 136.51), "滋賀県": (35.00, 135.87), "京都府": (35.02, 135.76), "大阪府": (34.69, 135.52), "兵庫県": (34.69, 135.18), "奈良県": (34.69, 135.83), "和歌山県": (34.23, 135.17),
       "鳥取県": (35.50, 134.24), "島根県": (35.47, 133.05), "岡山県": (34.66, 133.93), "広島県": (34.40, 132.46), "山口県": (34.19, 131.47), "徳島県": (34.07, 134.56), "香川県": (34.34, 134.04), "愛媛県": (33.84, 132.77), "高知県": (33.56, 133.53), "福岡県": (33.61, 130.42),
       "佐賀県": (33.25, 130.30), "長崎県": (32.74, 129.87), "熊本県": (32.79, 130.74), "大分県": (33.24, 131.61), "宮崎県": (31.91, 131.42), "鹿児島県": (31.56, 130.56), "沖縄県": (26.21, 127.68)}
if __name__ == "__main__":
    wi = mosaic(INNER, 12, 2000, "pref_map.jpg", 58); wo = mosaic(OUTER, 10, 1700, "kanto_map.jpg", 55)
    g = json.load(open(os.path.join(WORK, "japan.geojson"), encoding="utf-8")); bb = box(OUTER[1] - 0.3, OUTER[0] - 0.3, OUTER[3] + 0.3, OUTER[2] + 0.3); prefs = []
    for f in g["features"]:
        n = f["properties"]["nam_ja"]; s = shape(f["geometry"]); polys = []
        if s.intersects(bb):
            s = s.intersection(bb).simplify(0.006 if n == "栃木県" else 0.012, preserve_topology=True)
            for p in (s.geoms if hasattr(s, "geoms") else [s]):
                if p.geom_type == "Polygon" and p.area > 0.004: polys.append([round(v, 4) for xy in p.exterior.coords for v in (xy[1], xy[0])])
        prefs.append({"n": n, "c": list(CAP[n]), "poly": polys})
    json.dump({"inner": list(INNER), "outer": list(OUTER), "wi": list(wi), "wo": list(wo), "prefs": prefs, "src": "地理院タイル（淡色地図）、地球地図日本（国土地理院）"}, open(os.path.join(DATA, "pref_geo.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("pref_geo.json", os.path.getsize(os.path.join(DATA, "pref_geo.json")), sum(len(p["poly"]) for p in prefs))
