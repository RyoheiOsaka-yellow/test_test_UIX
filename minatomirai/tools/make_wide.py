#!/usr/bin/env python3
"""広域 (宇都宮市とその周辺) の下敷きにする地図画像 data/utsunomiya/wide.jpg を、地理院タイル (淡色地図) から作る。
画像は緯度経度の四角 (集計の広域と同じ) をそのまま等間隔に並べ直したもの。出典: 地理院タイル"""
import json, math, os, sys, urllib.request
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("MM_SITE", "utsunomiya")
import sitecfg
from gps_extract import ROI
Z = 13; W = 2300; lat0, lon0, lat1, lon1 = ROI; H = int(W * (lat1 - lat0) * 110940 / ((lon1 - lon0) * 111320 * math.cos(math.radians((lat0 + lat1) / 2))))
n = 2 ** Z; lon = lon0 + (np.arange(W) + 0.5) / W * (lon1 - lon0); lat = lat1 - (np.arange(H) + 0.5) / H * (lat1 - lat0); LON, LAT = np.meshgrid(lon, lat)
fx = (LON + 180) / 360 * n; fy = (1 - np.log(np.tan(np.radians(LAT)) + 1 / np.cos(np.radians(LAT))) / np.pi) / 2 * n
tx = np.floor(fx).astype(int); ty = np.floor(fy).astype(int); px = ((fx - tx) * 256).astype(int); py = ((fy - ty) * 256).astype(int); out = np.full((H, W, 3), 235, np.uint8)
d = os.path.join(sitecfg.WORK, "pale"); os.makedirs(d, exist_ok=True)
for x in range(tx.min(), tx.max() + 1):
    for y in range(ty.min(), ty.max() + 1):
        fn = os.path.join(d, f"{Z}_{x}_{y}.png")
        if not os.path.exists(fn):
            try: open(fn, "wb").write(urllib.request.urlopen(urllib.request.Request(f"https://cyberjapandata.gsi.go.jp/xyz/pale/{Z}/{x}/{y}.png", headers={"User-Agent": "city-3d-map/1.0"}), timeout=60).read())
            except Exception: open(fn, "wb").write(b"")
        if os.path.getsize(fn) == 0: continue
        t = np.array(Image.open(fn).convert("RGB")); m = (tx == x) & (ty == y)
        if m.any(): out[m] = t[py[m], px[m]]
fn = os.path.join(sitecfg.DATA_DIR, "wide.jpg"); Image.fromarray(out).save(fn, "JPEG", quality=62, optimize=True, progressive=True)
json.dump({"roi": list(ROI), "w": W, "h": H}, open(os.path.join(sitecfg.DATA_DIR, "wide.json"), "w")); print("wide.jpg", (W, H), os.path.getsize(fn))
