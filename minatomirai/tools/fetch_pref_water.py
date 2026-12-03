#!/usr/bin/env python3
"""県全域の表示に使う水面 data/utsunomiya/pref_water.json を、OpenStreetMap (Overpass API) から作る。
  lakes   主な湖・ダム湖・遊水地の面 (natural=water。面積 --min-area km² 以上 = 既定 0.2。川の水面 water=river は名前が「湖・沼・池・ダム」のものだけ)
  rivers  主な川の線 (waterway=river。同じ名前の線をつないで、名前ごとの長さが --min-km 以上 = 既定 10 km のものと、MAIN に挙げた川)
範囲は pref_geo.json の inner (36.15, 139.28, 37.20, 140.34)。湖は重心が範囲に入るもの、川は範囲で切る。
形: {"source", "lakes": [{"n": 名前, "a": 面積 km², "p": [lat, lon, lat, lon, ...]}], "rivers": [{"n": 名前, "k": 1 = 主な川 (MAIN) / 2 = その他, "km": その線の長さ, "p": [...]}]}
  ・p は緯度・経度の順の平らな配列、小数 5 桁。湖は外周の輪 (最初と最後が同じ点。島の穴は入れない)、川は折れ線
  ・点は --tol m (既定 湖 25 m、川 30 m) のずれまでで間引いてある (まっすぐな所は点が粗く、曲がった所は細かい)
  ・同じ名前の川でも、つながらない線 (別の川・中州で分かれた流れ) は別の要素になる。名前の無い湖は n が空
使い方: python3 tools/fetch_pref_water.py [--min-area 0.2] [--min-km 10] [--tol 30]
Overpass の応答は $TG_WORK/prefbase/water/ に置いて使い回す (取り直すときは消す)。Overpass は混むと 504 を返すので、間を空けて何度か試し、だめなら次のサーバーへ。
出典: © OpenStreetMap contributors (Open Database License 1.0) https://www.openstreetmap.org/copyright"""
import json, math, os, sys, time, urllib.parse, urllib.request
from shapely.geometry import LineString, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); OUT = os.path.join(ROOT, "data", "utsunomiya", "pref_water.json"); D = os.path.join(os.environ.get("TG_WORK", "/tmp/tg"), "prefbase", "water"); os.makedirs(D, exist_ok=True)
INNER = (36.15, 139.28, 37.20, 140.34); BB = ",".join(str(v) for v in INNER); UA = {"User-Agent": "city-3d-map/1.0"}
EP = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
NOT = '["water"!~"^(river|stream|canal|ditch|drain|moat|wastewater|fishpond)$"]'; NAMED = '["name"~"湖$|沼$|池$|ダム"]'; LONG = "(if:length()>1500)"      # 外周 1.5 km 未満の面は 0.2 km² に届かない
Q = {"lakes": f'[out:json][timeout:240];(way["natural"="water"]{NOT}{LONG}({BB});relation["natural"="water"]{NOT}{LONG}({BB});way["natural"="water"]{NAMED}{LONG}({BB});relation["natural"="water"]{NAMED}{LONG}({BB}););out geom;',
     "rivers": f'[out:json][timeout:240];way["waterway"="river"]({BB});out geom;'}
MAIN = ["鬼怒川", "那珂川", "渡良瀬川", "思川", "利根川", "大谷川", "箒川", "田川", "小貝川", "五行川", "荒川", "黒川", "姿川", "巴波川", "永野川", "秋山川", "蛇尾川", "余笹川", "男鹿川", "阿武隈川", "久慈川", "湯川"]
FIX = {"塩原ダム湖": (36.956, 139.879)}      # OSM で名前の無い面に付ける名前 (すぐ下流の堰堤 waterway=dam の名前から)
KX = 111320 * math.cos(math.radians((INNER[0] + INNER[2]) / 2)); KY = 110940; XY = lambda g: [((p["lon"] - INNER[1]) * KX, (p["lat"] - INNER[0]) * KY) for p in g]
LL = lambda cs: [round(v, 5) for x, y in cs for v in (INNER[0] + y / KY, INNER[1] + x / KX)]
ARG = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
def overpass(name):
    fn = os.path.join(D, name + ".json")
    if os.path.exists(fn) and os.path.getsize(fn) > 1000: return json.load(open(fn, encoding="utf-8"))
    body = urllib.parse.urlencode({"data": Q[name]}).encode(); err = None
    for ep in EP:
        for k in range(4):
            try:
                data = urllib.request.urlopen(urllib.request.Request(ep, data=body, headers=UA), timeout=300).read(); j = json.loads(data)
                if "elements" in j and not any("error" in r for r in [j.get("remark", "")]): open(fn, "wb").write(data); print(name, "←", ep.split("/")[2], len(data), "bytes", j.get("osm3s", {}).get("timestamp_osm_base")); time.sleep(5); return j
                err = j.get("remark")
            except Exception as e: err = e
            time.sleep(15 + 10 * k)
        print("  届かない:", ep.split("/")[2], err)
    raise SystemExit(f"Overpass から {name} を取れなかった: {err}")
def lakes(min_area, tol):
    out = []; area = box(0, 0, (INNER[3] - INNER[1]) * KX, (INNER[2] - INNER[0]) * KY)
    for e in overpass("lakes")["elements"]:
        t = e.get("tags", {})
        if e["type"] == "way": g = XY(e.get("geometry", [])); polys = [Polygon(g)] if len(g) > 3 and g[0] == g[-1] else []
        else: polys = list(polygonize(unary_union([LineString(XY(m["geometry"])) for m in e.get("members", []) if m["type"] == "way" and m.get("role") != "inner" and len(m.get("geometry", [])) > 1])))
        for p in polys:
            if not p.is_valid: p = p.buffer(0)
            if p.geom_type != "Polygon" or p.area < min_area * 1e6 or not area.contains(p.centroid): continue
            n = t.get("name", ""); c = p.centroid
            for k, (la, lo) in FIX.items():
                if not n and math.hypot(c.y / KY + INNER[0] - la, (c.x / KX + INNER[1] - lo) * KX / KY) < 0.004: n = k
            out.append({"n": n, "a": round(p.area / 1e6, 2), "p": LL(p.simplify(tol, preserve_topology=True).exterior.coords)})
    out.sort(key=lambda o: -o["a"]); seen = set(); out = [o for o in out if not ((o["n"], o["a"]) in seen or seen.add((o["n"], o["a"])))]; return out      # 2 つの問い合わせの両方に当たった面は 1 つに
def rivers(min_km, tol):
    by = {}; area = box(0, 0, (INNER[3] - INNER[1]) * KX, (INNER[2] - INNER[0]) * KY)
    for e in overpass("rivers")["elements"]:
        n = e.get("tags", {}).get("name", ""); g = XY(e.get("geometry", []))
        if n and len(g) > 1: by.setdefault(n, []).append(LineString(g))
    out = []
    for n, ls in by.items():
        u = unary_union(ls); m = (linemerge(u) if u.geom_type == "MultiLineString" else u).intersection(area); parts = [p for p in (m.geoms if hasattr(m, "geoms") else [m]) if p.geom_type == "LineString"]; tot = sum(p.length for p in parts) / 1000
        if tot < min_km and n not in MAIN: continue
        for p in parts:
            if p.length >= (1500 if n in MAIN else 3000): out.append({"n": n, "k": 1 if n in MAIN else 2, "km": round(p.length / 1000, 1), "p": LL(p.simplify(tol, preserve_topology=False).coords)})
    out.sort(key=lambda o: (o["k"], MAIN.index(o["n"]) if o["n"] in MAIN else 0, o["n"], -o["km"])); return out
if __name__ == "__main__":
    tol = ARG("--tol", 30); L = lakes(ARG("--min-area", 0.2), min(tol, 25)); R = rivers(ARG("--min-km", 10), tol)
    json.dump({"source": "© OpenStreetMap contributors（Open Database License 1.0）https://www.openstreetmap.org/copyright 。Overpass API で取った湖沼の面 (natural=water) と川の線 (waterway=river) を選び、間引いて作成",
               "lakes": L, "rivers": R}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("pref_water.json", os.path.getsize(OUT), "bytes"); print(f"  湖 {len(L)} 面 {sum(len(o['p']) for o in L) // 2} 点: " + "、".join(f"{o['n'] or '(名前なし)'} {o['a']}" for o in L))
    names = {}; [names.__setitem__(o["n"], names.get(o["n"], 0) + o["km"]) for o in R]
    print(f"  川 {len(names)} 本 ({len(R)} 線) {sum(len(o['p']) for o in R) // 2} 点 {sum(names.values()):.0f} km: " + "、".join(f"{n} {v:.0f}" for n, v in names.items()))
