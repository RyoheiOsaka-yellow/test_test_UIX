#!/usr/bin/env python3
"""
会場への道とアリーナのまわり (src/arena.js) のデータを作る。出力: data/utsunomiya/approach.json (make_site.py が site.json の approach に入れる)
  経路: OpenStreetMap の道 (歩ける道すべて) の上で、クラブの公式サイトの案内の順に通る点を結ぶ。分は公式の案内の値、距離はここで測った値
        https://www.utsunomiyabrex.com/access/brex-arena/ 、https://www.utsunomiyabrex.com/lp/enjoybrex/ (2026 年 12 月に確認)
  駐車場の区画・舗装・建物の形: 地理院タイルの航空写真 (seamlessphoto) と PLATEAU の輪郭から読み取った概形
  公園のプール・噴水・機関車: OpenStreetMap
入場口の向きは公式の案内に書かれていないので、航空写真で前庭のある南東側と推定し、画面にも「推定」と出す
"""
import glob, heapq, json, math, os, sys, urllib.request
import xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sitecfg
O = json.load(open(os.path.join(sitecfg.DATA_DIR, "site.json"))); LAT0, LON0 = 36.56, 139.8965
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110940
loc = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
d = os.path.join(sitecfg.WORK, "arena"); os.makedirs(d, exist_ok=True); fn = os.path.join(d, "a.xml")
if not os.path.exists(fn):
    open(fn, "wb").write(urllib.request.urlopen(urllib.request.Request("https://api.openstreetmap.org/api/0.6/map?bbox=139.8950,36.5555,139.9185,36.5665", headers={"User-Agent": "tochigi-3d-map/1.0"}), timeout=120).read())
N, W = {}, {}
for f in sorted(glob.glob(os.path.join(sitecfg.WORK, "osm", "*.xml"))) + [fn]:
    r = ET.parse(f).getroot()
    for n in r.findall("node"): N[n.get("id")] = loc(float(n.get("lon")), float(n.get("lat")))
    for w in r.findall("way"): W[w.get("id")] = ({q.get("k"): q.get("v") for q in w.findall("tag")}, [q.get("ref") for q in w.findall("nd")])
G = {}
def edge(a, b): c = math.dist(N[a], N[b]); G.setdefault(a, []).append((b, c)); G.setdefault(b, []).append((a, c))
for t, q in W.values():
    if t.get("highway") in (None, "motorway", "motorway_link", "trunk_link", "construction", "proposed") or t.get("foot") == "no": continue
    for a, b in zip(q, q[1:]):
        if a in N and b in N: edge(a, b)
near = lambda p: min(G, key=lambda k: math.dist(N[k], p))
def path(a, b):
    a, b = near(a), near(b); D, P, H = {a: 0}, {}, [(0, a)]
    while H:
        c, u = heapq.heappop(H)
        if u == b: break
        if c > D[u]: continue
        for v, w in G[u]:
            if c + w < D.get(v, 1e9): D[v] = c + w; P[v] = u; heapq.heappush(H, (c + w, v))
    p = [b]
    while p[-1] != a: p.append(P[p[-1]])
    return [N[k] for k in p[::-1]]
def route(legs):   # legs = 通る点の列。点の前に "-" を置くと、その区間は OSM の道を使わず直線で結ぶ (広場や階段の下など、道のデータが無いところ)
    out, prev, straight = [], None, False
    for q in legs:
        if q == "-": straight = True; continue
        if prev is not None: seg = [prev, q] if straight else path(prev, q); out += [s for s in seg if not out or math.dist(out[-1], s) > 0.5]; prev = seg[-1]
        else: prev = q
        straight = False
    return [[round(x, 1), round(y, 1)] for x, y in out], round(sum(math.dist(a, b) for a, b in zip(out, out[1:])))
GATE = (1338, 116.5); FIN = ["-", (1319, 71.5), "-", (1326, 84), "-", (1336, 100), "-", GATE]   # 入場口 (推定)
R = [
    {"id": "walk", "n": "JR 宇都宮駅から歩く", "min": 16, "c": "#ff8a1f", "lift": {"x0": 350, "x1": 368, "h": 6.5},   # 駅の通路は 2 階の高さ。階段で降りる
     "note": "公式の案内の順路。改札から通路を進み、階段を降りて東へ。うさぎやTSUTAYA の前をまっすぐ進むと駅東公園に着きます。",
     "legs": [(150, -48), "-", (233, -67), "-", (276, -75), "-", (305, -78), "-", (345, -81), "-", (349, -84), (368, -86), "-", (398, -91), (414, -107), (633, -126), "-", (640, -72), "-", (647, -20), "-", (653, -24), (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN],
     "steps": [["JR 宇都宮駅の改札", 150, -48], ["東口の通路", 233, -71], ["宇都宮テラスの横の階段", 349, -84], ["大通りに出て左へ", 633, -126], ["うさぎやTSUTAYA の角", 648, -15], ["宇都宮駅東公園", 1032, -31], ["アリーナ", 1338, 112]]},
    {"id": "lrt", "n": "ライトライン 駅東公園前から", "min": 7, "c": "#ffd400", "note": "宇都宮駅東口から芳賀・高根沢工業団地方面行きで約 4 分、150 円。",
     "legs": [(990, -218), "-", (999, -170), "-", (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN], "steps": [["ライトライン 駅東公園前", 990, -218]]},
    {"id": "bus", "n": "バス停 白楊高校から", "min": 3, "c": "#38b6ff", "note": "宇都宮駅西口 9 番乗り場から越戸・柳田車庫行きで約 10 分。", "legs": [(1192, 275), "-", (1210, 277), "-", (1207, 180), "-", (1205, 73), *FIN], "steps": [["バス停 白楊高校", 1192, 275]]},
    {"id": "bus2", "n": "バス停 花蔵院角から", "min": 10, "c": "#7fd1a8", "note": "宇都宮駅東口 4 番乗り場から平出工業団地行きで約 5 分。", "legs": [(656, 275), (720, 281), (1091, 271), (1210, 279), "-", (1207, 180), "-", (1205, 73), *FIN], "steps": [["バス停 花蔵院角", 656, 275]]},
]
if "-v" in sys.argv:
    for r in R:
        q = [x for x in r["legs"] if x != "-"]
        for a, b in zip(q, q[1:]): print("  ", r["id"], a, b, round(math.dist(a, b)), round(sum(math.dist(*z) for z in zip(path(a, b), path(a, b)[1:]))))
for r in R: r["p"], r["m"] = route(r.pop("legs")); print(r["n"], r["m"], "m", round(r["m"] / 80, 1), "分 (80 m/分)。公式", r["min"], "分")
A = {"venue": "brex", "gate": [*GATE], "routes": R, "src": "経路の順と所要時間: 宇都宮ブレックス公式サイト (2026 年 12 月に確認)。距離: OpenStreetMap の道で計測",
     "open": 95,   # 開場は試合開始の 95 分前 (公式の観戦ガイド)
     # 公式が案内している有料駐車場。位置: 宇都宮テラスは OSM の建物、センショーは番地 (東宿郷 2-18) の代表点
     "pins": [{"k": "P", "n": "NPC24H 宇都宮テラス", "cap": 480, "x": 374, "y": -54}, {"k": "P", "n": "センショーパーキング", "cap": 100, "x": round(loc(139.90303, 36.556606)[0]), "y": round(loc(139.90303, 36.556606)[1]), "approx": True}],
     "parkNote": "ほかに NPC24H 宇都宮駅東口（約 250 台、東宿郷 1-31）、タイムズなど。すべて有料です。アリーナの敷地内の駐車場は使えません。マロニエプラザや近くの店への無断駐車もできません。",
     "hide": [[1320.7, 121.9]],   # 作り直した建物に含まれるので描かない小さな建物 (中心)
     "hall": {"c": [1275, 126.4], "L": 71, "W": 65.5, "rot": -0.042, "z0": 14.3, "eave": 25.6, "top": 32.2}, "strip": {"c": [1315.6, 123.5], "L": 12.5, "W": 60.5, "rot": -0.042, "z1": 24.2},
     "sub": {"c": [1323.2, 173.6], "L": 63, "W": 34.5, "rot": -0.034, "z0": 15.1, "z1": 26.4}, "mid": {"c": [1338.3, 137.2], "L": 32, "W": 39, "rot": -0.03, "z1": 22.6},
     "plaza": [[1321.8, 91.5], [1328.5, 90.5], [1356.5, 104.5], [1355.5, 118], [1322.3, 118.5]],
     "paved": [{"k": "asphalt", "p": [[1218, 208], [1288, 206], [1288, 172], [1271, 160], [1238, 160], [1237, 92], [1318, 90], [1360, 100], [1360, 78], [1214, 82]]}],
     # 駐車の区画の列: a → b の左側に、奥行き d・幅 w の区画を並べる。arc は中心・半径・角度 (度、東から反時計回り)
     "stalls": [{"a": [1286, 206.5], "b": [1222, 208]}, {"a": [1234, 193.5], "b": [1276, 192]}, {"a": [1276, 192], "b": [1234, 193.5]}, {"a": [1234, 181.5], "b": [1276, 180]}, {"a": [1276, 180], "b": [1234, 181.5]},
                {"a": [1218.5, 170], "b": [1215.5, 92]}, {"a": [1235.8, 100], "b": [1238, 156]}, {"a": [1312, 90.5], "b": [1242, 93.2]}, {"a": [1332, 79.5], "b": [1352, 79]},
                {"a": [1391, 222], "b": [1387, 150]}, {"a": [1404, 150], "b": [1407, 222]}, {"a": [1492, 168], "b": [1500, 222]}, {"a": [1507, 222], "b": [1499, 168]}],
     "arcs": [{"c": [1450, 224], "r": 50, "a0": 8, "a1": 172}, {"c": [1450, 224], "r": 62, "a0": 20, "a1": 172}]}
kind = {"swimming_pool": "pool", "pond": "pool"}; A["water"] = []; A["deck"] = []
for i, (t, q) in W.items():
    P = [[round(N[k][0], 1), round(N[k][1], 1)] for k in q if k in N]
    if not P or not all(1085 < x < 1215 and -40 < y < 275 for x, y in P): continue
    if t.get("leisure") == "swimming_pool" or t.get("water") == "pond": A["water"].append(P)
    if t.get("leisure") == "sports_centre": A["deck"].append(P)
lk = [N[k] for k in W["1317078185"][1]]; A["loco"] = {"p": [[round(x, 1), round(y, 1)] for x, y in lk], "n": "電気機関車 EF57 7"}; A["locoRoof"] = [[round(N[k][0], 1), round(N[k][1], 1)] for k in W["453229221"][1]]; A["fountain"] = [round(v, 1) for v in loc(139.911156 - 134 / KX, 36.561266 - 66 / KY)]
json.dump(A, open(os.path.join(sitecfg.DATA_DIR, "approach.json"), "w"), ensure_ascii=False, separators=(",", ":")); print("water", len(A["water"]), "deck", len(A["deck"]), "loco", A["loco"]["p"], A["fountain"])
