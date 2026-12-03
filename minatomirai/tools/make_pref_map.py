#!/usr/bin/env python3
"""県全域の表示に使う下敷きを作る。
  data/utsunomiya/pref_map.jpg        栃木県とその周り (地理院タイル 淡色地図 に、標高から作った陰影を掛けたもの)
  data/utsunomiya/kanto_map.jpg       関東〜南東北 (同)
  data/utsunomiya/pref_map_dark.jpg   夜景用。濃紺の地に、陰影と、淡色地図の線・文字を明るく反転して薄く載せたもの (範囲・画素数は昼と同じ)
  data/utsunomiya/kanto_map_dark.jpg  同
  data/utsunomiya/pref_geo.json  {inner, outer: [南, 西, 北, 東], w/h, prefs: [{n, c: [県庁の緯度, 経度], poly: [[緯度, 経度, ...], ...]}]}
陰影は北西からの光のヒルシェード (平らな所 = 1 倍。光に向いた斜面は明るく、背を向けた斜面は暗く)。標高は地理院の標高タイル DEM10B (make_pref_dem.py の grid() で地図の画素ごとに読む)。
使い方: python3 tools/make_pref_map.py [--shade 1.0] [--az 315] [--alt 45] [--no-geo]
  --shade  陰影の強さ (0 で陰影なし = 元の淡色地図。1 が既定。大きいほど濃い)。--az 光の方位 (北から時計回りの度)、--alt 光の高さ (度)
  --no-geo 画像だけ作り、pref_geo.json には触らない
都道府県の形は 地球地図日本 (国土地理院) をもとにした japan.geojson (dataofjapan/land) を間引いたもの。県庁の位置は各都道府県庁の所在地 (概略)。
出典: 地理院タイル (淡色地図、標高タイル DEM10B) 国土地理院"""
import json, math, os, sys, urllib.request
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_pref_dem as dem
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); DATA = os.path.join(ROOT, "data", "utsunomiya"); WORK = os.environ.get("TG_WORK", "/tmp/tg"); TILES = os.path.join(WORK, "pale"); os.makedirs(TILES, exist_ok=True)
INNER = (36.15, 139.28, 37.20, 140.34); OUTER = (34.85, 138.05, 38.45, 141.45)
ARG = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
def size(roi, W):
    lat0, lon0, lat1, lon1 = roi; return W, int(W * (lat1 - lat0) * 110940 / ((lon1 - lon0) * 111320 * math.cos(math.radians((lat0 + lat1) / 2))))
def mosaic(roi, Z, W):
    """淡色地図のタイルを、緯度・経度に等間隔の画像 (H×W×3) に並べ直す"""
    lat0, lon0, lat1, lon1 = roi; W, H = size(roi, W); n = 2 ** Z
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
    return out
def hillshade(roi, W, H, Z, zf, az, alt):
    """地図の画素ごとの陰影の倍率 s (平らな所 = 1、光に正対する斜面 = 1 / sin(alt)、影 = 0)、傾き t (高さ ÷ 水平距離。強調なし)、標高 h。zf は高さの強調 (広い範囲の地図は斜面がなだらかに写るので大きくする)"""
    lat0, lon0, lat1, lon1 = roi; h = dem.grid(roi, W, H, Z); dx = (lon1 - lon0) * 111320 * math.cos(math.radians((lat0 + lat1) / 2)) / W; dy = (lat1 - lat0) * 110940 / H
    gs, ge = np.gradient(h, dy, dx); t = np.hypot(gs, ge); ge = ge * zf; gn = -gs * zf; a = math.radians(az); e = math.radians(alt)      # 行は北から南なので、北向きの勾配は符号を返す
    s = (-ge * math.sin(a) * math.cos(e) - gn * math.cos(a) * math.cos(e) + math.sin(e)) / np.sqrt(1 + ge * ge + gn * gn)
    return np.clip(s, 0, None) / math.sin(e), t, h
def day(pale, s, t, k):
    """昼: 淡色地図に陰影を乗算する。平地 (s = 1) はそのまま。影は 0.55 倍まで、光の当たる斜面は少しだけ明るく (白は白のまま)。急な斜面は向きによらず少し沈めて、山地と平地を見分けやすくする"""
    f = np.clip(1 + k * (0.52 * (s - 1) - 0.08 * np.minimum(t / 0.6, 1)), 0.55, 1.08); return np.clip(pale.astype(np.float32) * f[..., None], 0, 255).astype(np.uint8)
def night(pale, s, t, h, k, gain):
    """夜: 濃紺の地 (陸) と、さらに暗い海・湖。陸には陰影を掛け (少しぼかす)、淡色地図の線・文字・市街地の濃さを明るい色に反転して薄く足す (gain = その明るさ)。山地の等高線 (暖色の細い線) は陰影の邪魔になるので弱める"""
    p = pale.astype(np.float32) / 255; L = p @ np.array([0.30, 0.59, 0.11], np.float32); w = np.clip((p[..., 2] - p[..., 0] - 0.06) / 0.16, 0, 1)      # w: 水の色 (青) らしさ
    q = np.pad(s, 1, mode="edge"); q = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4; s = (q[:, :-2] + 2 * q[:, 1:-1] + q[:, 2:]) / 4      # 3×3 のぼかし
    f = np.clip(1 + k * 0.9 * (s - 1), 0.6, 1.9) * (1 + np.clip(h, 0, 2500) / 2500 * 0.3)                                                       # 高い所ほど少し明るく
    land = np.array([18, 29, 50], np.float32) * f[..., None]; sea = np.array([5, 10, 22], np.float32); base = land * (1 - w[..., None]) + sea * w[..., None]
    warm = np.clip((p[..., 0] - p[..., 2]) / 0.3, 0, 1) * np.clip(t / 0.12, 0, 1); ink = np.clip((1 - 0.16 * w) - L, 0, 1) ** 0.8 * (1 - 0.85 * warm)
    hue = p / np.maximum(p.max(-1, keepdims=True), 0.01); tint = 0.45 * hue + 0.55 * np.array([0.72, 0.82, 1.0], np.float32)
    return np.clip(base + ink[..., None] * tint * gain, 0, 255).astype(np.uint8)
def save(a, name, q):
    fn = os.path.join(DATA, name); Image.fromarray(a).save(fn, "JPEG", quality=q, optimize=True, progressive=True); print(name, a.shape[1::-1], os.path.getsize(fn)); return a.shape[1], a.shape[0]
def make(roi, Z, W, Zd, zf, gain, name, q, qd):
    k = ARG("--shade", 1.0); pale = mosaic(roi, Z, W); H = pale.shape[0]; s, t, h = hillshade(roi, W, H, Zd, zf, ARG("--az", 315), ARG("--alt", 45))
    save(night(pale, s, t, h, k, gain), name.replace(".jpg", "_dark.jpg"), qd); return save(day(pale, s, t, k) if k > 0 else pale, name, q)
CAP = {"北海道": (43.06, 141.35), "青森県": (40.82, 140.74), "岩手県": (39.70, 141.15), "宮城県": (38.27, 140.87), "秋田県": (39.72, 140.10), "山形県": (38.24, 140.36), "福島県": (37.75, 140.47), "茨城県": (36.34, 140.45), "栃木県": (36.57, 139.88), "群馬県": (36.39, 139.06),
       "埼玉県": (35.86, 139.65), "千葉県": (35.60, 140.12), "東京都": (35.69, 139.69), "神奈川県": (35.45, 139.64), "新潟県": (37.90, 139.02), "富山県": (36.70, 137.21), "石川県": (36.59, 136.63), "福井県": (36.07, 136.22), "山梨県": (35.66, 138.57), "長野県": (36.65, 138.18),
       "岐阜県": (35.39, 136.72), "静岡県": (34.98, 138.38), "愛知県": (35.18, 136.91), "三重県": (34.73, 136.51), "滋賀県": (35.00, 135.87), "京都府": (35.02, 135.76), "大阪府": (34.69, 135.52), "兵庫県": (34.69, 135.18), "奈良県": (34.69, 135.83), "和歌山県": (34.23, 135.17),
       "鳥取県": (35.50, 134.24), "島根県": (35.47, 133.05), "岡山県": (34.66, 133.93), "広島県": (34.40, 132.46), "山口県": (34.19, 131.47), "徳島県": (34.07, 134.56), "香川県": (34.34, 134.04), "愛媛県": (33.84, 132.77), "高知県": (33.56, 133.53), "福岡県": (33.61, 130.42),
       "佐賀県": (33.25, 130.30), "長崎県": (32.74, 129.87), "熊本県": (32.79, 130.74), "大分県": (33.24, 131.61), "宮崎県": (31.91, 131.42), "鹿児島県": (31.56, 130.56), "沖縄県": (26.21, 127.68)}
if __name__ == "__main__":
    wi = make(INNER, 12, 2000, 12, 1.0, 235, "pref_map.jpg", 50, 58); wo = make(OUTER, 10, 1700, 10, 1.8, 200, "kanto_map.jpg", 55, 60)
    if "--no-geo" in sys.argv: sys.exit()
    from shapely.geometry import shape, box
    g = json.load(open(os.path.join(WORK, "japan.geojson"), encoding="utf-8")); bb = box(OUTER[1] - 0.3, OUTER[0] - 0.3, OUTER[3] + 0.3, OUTER[2] + 0.3); prefs = []
    for f in g["features"]:
        n = f["properties"]["nam_ja"]; s = shape(f["geometry"]); polys = []
        if s.intersects(bb):
            s = s.intersection(bb).simplify(0.006 if n == "栃木県" else 0.012, preserve_topology=True)
            for p in (s.geoms if hasattr(s, "geoms") else [s]):
                if p.geom_type == "Polygon" and p.area > 0.004: polys.append([round(v, 4) for xy in p.exterior.coords for v in (xy[1], xy[0])])
        prefs.append({"n": n, "c": list(CAP[n]), "poly": polys})
    json.dump({"inner": list(INNER), "outer": list(OUTER), "wi": list(wi), "wo": list(wo), "prefs": prefs, "src": "地理院タイル（淡色地図、標高タイル DEM10B）、地球地図日本（国土地理院）"}, open(os.path.join(DATA, "pref_geo.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("pref_geo.json", os.path.getsize(os.path.join(DATA, "pref_geo.json")), sum(len(p["poly"]) for p in prefs))
