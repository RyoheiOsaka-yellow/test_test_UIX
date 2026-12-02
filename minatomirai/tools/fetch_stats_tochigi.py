#!/usr/bin/env python3
"""栃木版の公開統計 data/utsunomiya/pub_stats.json を作る (実測マップの指標に重ねる)。
  1. 国勢調査 2020 250 m メッシュ「人口及び世帯」  e-Stat 統計地理情報システム 表 T001142
  2. 経済センサス‐活動調査 500 m メッシュ「産業(大分類)別 事業所数・従業者数」  同 表 T001162 (250 m メッシュには 4 等分して入れる)
対象は、実測の広域と同じ範囲 (tools/gps_extract.py の ROI) の 250 m メッシュ。'*' は秘匿で 0 として扱う。出典: 政府統計の総合窓口 (e-Stat) https://www.e-stat.go.jp/gis"""
import io, json, os, sys, urllib.request, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshutil import center250
ROI = (36.44, 139.77, 36.67, 140.06); D = os.environ.get("TG_STATS", "/tmp/tg/stats"); os.makedirs(D, exist_ok=True)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "utsunomiya", "pub_stats.json")
def get(url, fn):
    p = os.path.join(D, fn)
    if not os.path.exists(p) or os.path.getsize(p) < 1000: open(p, "wb").write(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "city-3d/1.0"}), timeout=180).read())
    return p
def num(v):
    try: return float(v)
    except ValueError: return 0.0
def table(stats_id, m1):
    z = zipfile.ZipFile(get(f"https://www.e-stat.go.jp/gis/statmap-search/data?statsId={stats_id}&code={m1}&downloadType=2", f"{stats_id}_{m1}.zip"))
    t = z.read(z.namelist()[0]).decode("cp932", "replace").split("\n"); head = [h.replace("　", "").strip() for h in t[1].split(",")]
    return t[0][:200], head, [r.rstrip("\r").split(",") for r in t[2:] if r.strip()]
def in_roi(code10):
    la, lo = center250(code10); return ROI[0] <= la <= ROI[2] and ROI[1] <= lo <= ROI[3]
pop, emp, food, est = {}, {}, {}, {}; notes = []
for m1 in ("5439", "5440"):
    t0, head, rows = table("T001142", m1); c = head.index("人口（総数）"); notes.append(t0)
    for r in rows:
        if len(r[0]) == 10 and in_roi(r[0]): pop[r[0]] = num(r[c])
    t0, head, rows = table("T001162", m1); first = head.index("Ａ～Ｓ全産業"); second = head.index("Ａ～Ｓ全産業", first + 1); names = head[first:second]; fi = names.index("Ｍ宿泊業，飲食サービス業"); notes.append(t0)
    for r in rows:
        for k in "1234":
            c10 = r[0] + k
            if len(c10) == 10 and in_roi(c10): emp[c10] = num(r[second]) / 4; food[c10] = num(r[first + fi]) / 4; est[c10] = num(r[first]) / 4
codes = sorted(set(pop) | set(emp)); rd = lambda d: [round(d.get(c, 0), 1) for c in codes]
json.dump({"source": "国勢調査 2020（250 m メッシュ 人口）、経済センサス‐活動調査（500 m メッシュ 事業所数・従業者数。250 m メッシュには 4 等分）。政府統計の総合窓口 (e-Stat) 統計地理情報システム", "codes": codes, "pop": rd(pop), "emp": rd(emp), "food": rd(food)}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
print("meshes", len(codes), "pop", round(sum(pop.values())), "emp", round(sum(emp.values())), "food est", round(sum(food.values())), os.path.getsize(OUT), "bytes"); print(notes[:2])
