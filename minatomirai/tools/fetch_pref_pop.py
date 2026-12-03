#!/usr/bin/env python3
"""県全域の表示に使う人口メッシュ data/utsunomiya/pref_pop.json を作る (街のかたまりを立体で見せる下地)。
  1. 国勢調査 2020 250 m メッシュ (4 分の 1 地域メッシュ)「人口及び世帯」 e-Stat 統計地理情報システム 表 T001142 の「人口（総数）」
     (--size 500 なら 500 m メッシュ = 表 T001141)
  2. 経済センサス‐活動調査 500 m メッシュ「産業(大分類)別 事業所数・従業者数」 同 表 T001162 の「Ａ～Ｓ全産業」の従業者数 → emp
範囲は pref_geo.json の inner (36.15, 139.28, 37.20, 140.34)。メッシュの中心が範囲に入り、値が 1 以上のものだけ (県の内外は見ない。隣の県の分も入る)。1 次メッシュは 5439, 5440, 5539, 5540。
形: {"source", "size": 250, "lat0", "lon0": 格子の原点 (南西の角), "dlat", "dlon": 1 メッシュの幅 (度), "n": メッシュ数, "total": 人口の合計,
     "xy": uint16 (リトルエンディアン) の (列, 行) の組の base64, "pop": uint16 の人口の base64, "emp": {"size": 500, "lat0", "lon0", "dlat", "dlon", "n", "total", "xy", "v": uint16 の従業者数}}
  ・メッシュ (列 c, 行 r) の南西の角は (lat0 + r·dlat, lon0 + c·dlon)。行は南から北、列は西から東。並びは行 → 列の順
  ・'*' (秘匿) は 0 として扱う。人口の総数は秘匿されない (秘匿されるのは内訳だけ)
使い方: python3 tools/fetch_pref_pop.py [--size 250|500]
生データは $TG_WORK/prefbase/stats/ に置いて使い回す。出典: 政府統計の総合窓口 (e-Stat) https://www.e-stat.go.jp/gis （政府統計の利用規約。出典の明示で利用可、CC BY 4.0 と互換）"""
import base64, json, math, os, sys, time, urllib.request, zipfile
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); OUT = os.path.join(ROOT, "data", "utsunomiya", "pref_pop.json"); D = os.path.join(os.environ.get("TG_WORK", "/tmp/tg"), "prefbase", "stats"); os.makedirs(D, exist_ok=True)
INNER = (36.15, 139.28, 37.20, 140.34); M1 = ("5439", "5440", "5539", "5540")
def get(url, fn):
    p = os.path.join(D, fn)
    if not os.path.exists(p) or os.path.getsize(p) < 1000: open(p, "wb").write(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "city-3d/1.0"}), timeout=180).read()); time.sleep(1.5)
    return p
def table(stats_id, m1):
    """(見出しの行, データの行)。1 行目は項目の記号、2 行目が項目の名前"""
    z = zipfile.ZipFile(get(f"https://www.e-stat.go.jp/gis/statmap-search/data?statsId={stats_id}&code={m1}&downloadType=2", f"{stats_id}_{m1}.zip"))
    t = z.read(z.namelist()[0]).decode("cp932", "replace").split("\n"); return [h.replace("　", "").strip() for h in t[1].split(",")], [r.rstrip("\r").split(",") for r in t[2:] if r.strip()]
def num(v):
    try: return float(v)
    except ValueError: return 0.0
def index(code, size):
    """メッシュコード (250 m は 10 桁、500 m は 9 桁) → 緯度 0 度・経度 100 度から数えた (列, 行)"""
    p, u, q, v, r, w, a = int(code[0:2]), int(code[2:4]), int(code[4]), int(code[5]), int(code[6]), int(code[7]), int(code[8]) - 1; iy = ((p * 8 + q) * 10 + r) * 2 + a // 2; ix = ((u * 8 + v) * 10 + w) * 2 + a % 2
    if size == 250: b = int(code[9]) - 1; iy = iy * 2 + b // 2; ix = ix * 2 + b % 2
    return ix, iy
def pack(vals, size):
    """{メッシュコード: 値} → 範囲に入るものを (列, 行) と値の配列に"""
    k = 1000 // size; dlat = 1 / (120 * k); dlon = 1 / (80 * k); y0 = math.floor(INNER[0] / dlat + 1e-9); x0 = math.floor((INNER[1] - 100) / dlon + 1e-9); rows = []
    for c, v in vals.items():
        ix, iy = index(c, size); la = (iy + 0.5) * dlat; lo = 100 + (ix + 0.5) * dlon; v = min(65535, round(v))
        if v >= 1 and INNER[0] <= la <= INNER[2] and INNER[1] <= lo <= INNER[3]: rows.append((iy - y0, ix - x0, v))
    rows.sort(); a = np.array(rows, np.int64)
    return {"size": size, "lat0": round(y0 * dlat, 8), "lon0": round(100 + x0 * dlon, 8), "dlat": dlat, "dlon": dlon, "n": len(rows), "total": int(a[:, 2].sum()),
            "xy": base64.b64encode(a[:, [1, 0]].astype("<u2").tobytes()).decode()}, base64.b64encode(a[:, 2].astype("<u2").tobytes()).decode(), a
if __name__ == "__main__":
    size = int(sys.argv[sys.argv.index("--size") + 1]) if "--size" in sys.argv else 250; sid = {250: "T001142", 500: "T001141"}[size]; pop, emp = {}, {}
    for m1 in M1:
        head, rows = table(sid, m1); c = head.index("人口（総数）")
        for r in rows:
            if len(r[0]) == (10 if size == 250 else 9): pop[r[0]] = num(r[c])
        head, rows = table("T001162", m1); c = head.index("Ａ～Ｓ全産業", head.index("Ａ～Ｓ全産業") + 1)      # 2 つ目の「全産業」が従業者数 (1 つ目は事業所数)
        for r in rows:
            if len(r[0]) == 9: emp[r[0]] = num(r[c])
    g, v, a = pack(pop, size); e, ev, ea = pack(emp, 500); e["v"] = ev
    out = {"source": f"国勢調査 2020（{size} m メッシュ 人口。表 {sid}）、経済センサス‐活動調査（500 m メッシュ 全産業の従業者数。表 T001162）を加工して作成。政府統計の総合窓口 (e-Stat) 統計地理情報システム https://www.e-stat.go.jp/gis （政府統計の利用規約）",
           **g, "pop": v, "emp": e}
    json.dump(out, open(OUT, "w"), ensure_ascii=False, separators=(",", ":")); print("pref_pop.json", os.path.getsize(OUT), "bytes")
    for n, x, t in (("人口", a, g), ("従業者", ea, e)):
        print(f"  {n}: {t['size']} m メッシュ {t['n']} 個、合計 {t['total']:,}、最大 {x[:, 2].max()}、列 0〜{x[:, 1].max()}、行 0〜{x[:, 0].max()}、原点 ({t['lat0']}, {t['lon0']})")
        for nm, la, lo in (("宇都宮駅", 36.559, 139.898), ("宇都宮 二荒山神社", 36.5627, 139.8857), ("小山駅", 36.3127, 139.8063), ("那須塩原駅", 36.9317, 140.0205), ("中禅寺湖の上", 36.74, 139.47)):
            r = int((la - t["lat0"]) / t["dlat"]); c = int((lo - t["lon0"]) / t["dlon"]); m = x[(abs(x[:, 0] - r) <= 1) & (abs(x[:, 1] - c) <= 1)]; print(f"    {nm}: そのメッシュ {int(x[(x[:, 0] == r) & (x[:, 1] == c), 2].sum())}、まわり 3×3 の合計 {int(m[:, 2].sum())}")
