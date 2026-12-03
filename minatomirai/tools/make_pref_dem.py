#!/usr/bin/env python3
"""県全域の表示に使う標高の格子 data/utsunomiya/pref_dem.json を、地理院の標高タイル (DEM10B の PNG タイル) から作る。
  inner  栃木県とその周り (pref_geo.json の inner と同じ範囲)。格子は約 315 m
  outer  関東〜南東北 (同 outer)。格子は約 1.9 km
形: {"source", "note", "inner": {"bbox": [南, 西, 北, 東], "nx": 列数, "ny": 行数, "h": uint16 (リトルエンディアン) の base64}, "outer": {同じ}}
  ・h は ny 行 × nx 列。行は北から南、列は西から東。単位は m (小数は四捨五入)。海・欠測・0 m 未満は 0
  ・格子の点は範囲の端に載る (列 0 = 西の端の経度、列 nx−1 = 東の端、行 0 = 北の端の緯度、行 ny−1 = 南の端)。緯度・経度に等間隔
  ・1 点の値は、その点のまわり 1 マス分の標高の平均 (山頂は実際の標高より少し低く出る)
使い方: python3 tools/make_pref_dem.py [--inner-step 315] [--outer-step 1900]
タイルは $TG_WORK/prefbase/dem/ に置いて使い回す (無いタイル = 海は空のファイルで覚える)。取得は 1 枚ごとに間隔を空ける。
make_pref_map.py が陰影 (ヒルシェード) を作るのにも、このファイルの grid() を使う。
出典: 地理院タイル (標高タイル DEM10B) https://maps.gsi.go.jp/development/ichiran.html 国土地理院コンテンツ利用規約 (出典の明示で利用可。CC BY 4.0 と互換)"""
import base64, json, math, os, sys, time, urllib.error, urllib.request
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); DATA = os.path.join(ROOT, "data", "utsunomiya"); WORK = os.environ.get("TG_WORK", "/tmp/tg"); TILES = os.path.join(WORK, "prefbase", "dem")
INNER = (36.15, 139.28, 37.20, 140.34); OUTER = (34.85, 138.05, 38.45, 141.45); UA = {"User-Agent": "city-3d-map/1.0"}; WAIT = 0.12
SOURCE = "地理院タイル（標高タイル DEM10B）を加工して作成。国土地理院 https://maps.gsi.go.jp/development/ichiran.html （国土地理院コンテンツ利用規約）"
def tile(z, x, y):
    """標高タイル 1 枚を 256×256 の m の配列で返す (無い所・欠測は 0)。x = R·2^16 + G·2^8 + B、x < 2^23 なら 0.01x m、x = 2^23 は欠測、x > 2^23 なら 0.01(x − 2^24) m"""
    os.makedirs(TILES, exist_ok=True); fn = os.path.join(TILES, f"{z}_{x}_{y}.png")
    if not os.path.exists(fn):
        for k in range(4):
            try: data = urllib.request.urlopen(urllib.request.Request(f"https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png", headers=UA), timeout=60).read(); break
            except urllib.error.HTTPError as e:
                if e.code == 404: data = b""; break      # 海だけのタイルは無い
                if k == 3: raise
            except Exception:
                if k == 3: raise
            time.sleep(2 + 3 * k)
        open(fn, "wb").write(data); time.sleep(WAIT)
    if os.path.getsize(fn) == 0: return np.zeros((256, 256), np.float32)
    a = np.array(Image.open(fn).convert("RGB")).astype(np.int32); v = a[..., 0] * 65536 + a[..., 1] * 256 + a[..., 2]
    return np.where(v == 8388608, 0, np.where(v > 8388608, v - 16777216, v) * 0.01).astype(np.float32)
def mosaic(roi, z):
    """範囲にかかるタイルを 1 枚の配列につなぐ。返り値は (配列, 左上のタイルの x, y)"""
    lat0, lon0, lat1, lon1 = roi; n = 2 ** z; ty = lambda la: (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
    x0, x1 = int((lon0 + 180) / 360 * n), int((lon1 + 180) / 360 * n); y0, y1 = int(ty(lat1)), int(ty(lat0)); out = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1): out[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = tile(z, x, y)
    return out, x0, y0
def sample(m, lat, lon, z):
    """mosaic() の配列 m から、緯度・経度 (同じ形の配列) の標高を双一次補間で読む"""
    a, x0, y0 = m; n = 2 ** z * 256; u = (lon + 180) / 360 * n - x0 * 256 - 0.5; v = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n - y0 * 256 - 0.5
    u = np.clip(u, 0, a.shape[1] - 1.001); v = np.clip(v, 0, a.shape[0] - 1.001); i = u.astype(int); j = v.astype(int); fu = (u - i).astype(np.float32); fv = (v - j).astype(np.float32)
    return (a[j, i] * (1 - fu) + a[j, i + 1] * fu) * (1 - fv) + (a[j + 1, i] * (1 - fu) + a[j + 1, i + 1] * fu) * fv
def grid(roi, nx, ny, z, node=False, sub=1, m=None):
    """範囲 roi を nx 列 × ny 行に分けた標高 (行は北から南)。node=False は画素の中心 (地図画像と同じ並べ方)、True は端に点が載る格子。sub > 1 なら 1 マスの中を sub×sub 点読んで平均する"""
    lat0, lon0, lat1, lon1 = roi; m = m or mosaic(roi, z); dx = (lon1 - lon0) / (nx - 1 if node else nx); dy = (lat1 - lat0) / (ny - 1 if node else ny)
    lon = lon0 + (np.arange(nx) + (0 if node else 0.5)) * dx; lat = lat1 - (np.arange(ny) + (0 if node else 0.5)) * dy; out = np.zeros((ny, nx), np.float32)
    for a in range(sub):
        for b in range(sub):
            LON, LAT = np.meshgrid(np.clip(lon + ((a + 0.5) / sub - 0.5) * dx, lon0, lon1), np.clip(lat + ((b + 0.5) / sub - 0.5) * dy, lat0, lat1)); out += sample(m, LAT, LON, z)
    return out / (sub * sub)
def size(roi, step):
    lat0, lon0, lat1, lon1 = roi; return round((lon1 - lon0) * 111320 * math.cos(math.radians((lat0 + lat1) / 2)) / step) + 1, round((lat1 - lat0) * 110940 / step) + 1
def pack(roi, step, z, sub):
    nx, ny = size(roi, step); h = np.clip(np.rint(grid(roi, nx, ny, z, node=True, sub=sub)), 0, 65535).astype("<u2"); print(f"  z={z} {nx}×{ny} 最高 {h.max()} m 0 m の点 {(h == 0).mean():.1%}")
    return {"bbox": list(roi), "nx": nx, "ny": ny, "h": base64.b64encode(h.tobytes()).decode()}
def at(g, lat, lon):
    """作った格子から 1 点の標高を読む (検算用。JS 側と同じ読み方)"""
    la0, lo0, la1, lo1 = g["bbox"]; h = np.frombuffer(base64.b64decode(g["h"]), "<u2").reshape(g["ny"], g["nx"]); return int(h[round((la1 - lat) / (la1 - la0) * (g["ny"] - 1)), round((lon - lo0) / (lo1 - lo0) * (g["nx"] - 1))])
if __name__ == "__main__":
    arg = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
    out = {"source": SOURCE, "note": "h は uint16 LE の base64。ny 行 × nx 列、行は北から南、列は西から東、単位 m。格子の点は bbox の端に載る (緯度・経度に等間隔)。海・欠測は 0",
           "inner": pack(INNER, arg("--inner-step", 315), 12, 5), "outer": pack(OUTER, arg("--outer-step", 1900), 10, 7)}
    fn = os.path.join(DATA, "pref_dem.json"); json.dump(out, open(fn, "w"), ensure_ascii=False, separators=(",", ":")); print("pref_dem.json", os.path.getsize(fn), "bytes")
    for n, la, lo in (("男体山", 36.765, 139.491), ("宇都宮駅", 36.559, 139.898), ("那須岳 (茶臼岳)", 37.125, 139.963), ("中禅寺湖", 36.74, 139.47), ("東京湾", 35.50, 139.90), ("筑波山", 36.2253, 140.1067), ("富士山", 35.3606, 138.7274)):
        print(f"  {n}: " + " / ".join(f"{k} {at(out[k], la, lo)} m" for k in ("inner", "outer") if out[k]["bbox"][0] <= la <= out[k]["bbox"][2] and out[k]["bbox"][1] <= lo <= out[k]["bbox"][3]))
