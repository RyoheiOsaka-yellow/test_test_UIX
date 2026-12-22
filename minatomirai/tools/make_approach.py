#!/usr/bin/env python3
"""
会場への道 (src/approach.js) と会場のまわり (src/arena.js) のデータを作る。エリアは MM_SITE (utsunomiya / kanseki / green)。出力: data/<エリア>/approach.json (make_site.py が site.json の approach に入れる)
  経路: OpenStreetMap の道 (歩ける道すべて) の上で、クラブの公式サイトの案内の順に通る点を結ぶ。分は公式の案内の値、距離はここで測った値
        https://www.utsunomiyabrex.com/access/brex-arena/ 、https://www.utsunomiyabrex.com/lp/enjoybrex/ (2026 年 12 月に確認)
  駐車場の区画・舗装・建物の形: 地理院タイルの航空写真 (seamlessphoto) と PLATEAU の輪郭から読み取った概形
  公園のプール・噴水・機関車: OpenStreetMap
入場口は南東の前庭側 (公式の案内に向きの記載は無い。航空写真から読み取り、利用者に確認済み)
"""
import glob, heapq, json, math, os, sys, urllib.request
import xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sitecfg
AREA = sitecfg.NAME; CFG = sitecfg.SITE; LAT0, LON0 = CFG["lat0"], CFG["lon0"]
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110940
loc = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
FILES = sorted(glob.glob(os.path.join(sitecfg.WORK, "osm", "*.xml")))
if AREA == "utsunomiya":   # アリーナのまわりは、取り直した新しいデータも足す
    d = os.path.join(sitecfg.WORK, "arena"); os.makedirs(d, exist_ok=True); fn = os.path.join(d, "a.xml"); FILES.append(fn)
    if not os.path.exists(fn):
        open(fn, "wb").write(urllib.request.urlopen(urllib.request.Request("https://api.openstreetmap.org/api/0.6/map?bbox=139.8950,36.5555,139.9185,36.5665", headers={"User-Agent": "tochigi-3d-map/1.0"}), timeout=120).read())
N, W = {}, {}
for f in FILES:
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
if AREA == "utsunomiya":
    GATE = (1338, 116.5); FIN = ["-", (1319, 71.5), "-", (1326, 84), "-", (1336, 100), "-", GATE]   # 入場口 (南東の前庭側)
    TAIL = [(633, -126), "-", (640, -72), "-", (647, -20), "-", (653, -24), (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN]
    R = [
        {"id": "walk", "mode": "rail", "s": "駅から徒歩", "n": "JR 宇都宮駅から歩く", "min": 16, "c": "#ff8a1f", "lift": {"x0": 350, "x1": 368, "h": 6.5},   # 駅の通路は 2 階の高さ。階段で降りる
         "note": "公式の案内の順路。改札から通路を進み、階段を降りて東へ。うさぎやTSUTAYA の前をまっすぐ進むと駅東公園に着きます。",
         "legs": [(150, -48), "-", (233, -67), "-", (276, -75), "-", (305, -78), "-", (345, -81), "-", (349, -84), (368, -86), "-", (398, -91), (414, -107), (633, -126), "-", (640, -72), "-", (647, -20), "-", (653, -24), (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN],
         "steps": [["JR 宇都宮駅の改札", 150, -48], ["東口の通路", 233, -71], ["宇都宮テラスの横の階段", 349, -84], ["大通りに出て左へ", 633, -126], ["うさぎやTSUTAYA の角", 648, -15], ["宇都宮駅東公園", 1032, -31], ["アリーナ", 1338, 112]]},
        {"id": "lrt", "mode": "rail", "tram": 1, "s": "LRT", "n": "ライトライン 駅東公園前から", "min": 7, "c": "#ffd400", "note": "宇都宮駅東口から芳賀・高根沢工業団地方面行きで約 4 分、150 円。",
         "legs": [(990, -218), "-", (999, -170), "-", (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN], "steps": [["ライトライン 駅東公園前", 990, -218]]},
        {"id": "bus", "mode": "bus", "s": "白楊高校", "n": "バス停 白楊高校から", "min": 3, "c": "#38b6ff", "note": "宇都宮駅西口 9 番乗り場から越戸・柳田車庫行きで約 10 分。", "legs": [(1192, 275), "-", (1210, 277), "-", (1207, 180), "-", (1205, 73), *FIN], "steps": [["バス停 白楊高校", 1192, 275]]},
        {"id": "bus2", "mode": "bus", "s": "花蔵院角", "n": "バス停 花蔵院角から", "min": 10, "c": "#7fd1a8", "note": "宇都宮駅東口 4 番乗り場から平出工業団地行きで約 5 分。", "legs": [(656, 275), (720, 281), (1091, 271), (1210, 279), "-", (1207, 180), "-", (1205, 73), *FIN], "steps": [["バス停 花蔵院角", 656, 275]]},
        # 車: 公式が案内している有料駐車場から。位置は、宇都宮テラスは OSM の建物、ほかの 2 つは番地の点 (国土地理院の住所検索)
        {"id": "p1", "mode": "car", "cap": 480, "s": "テラス", "n": "NPC24H 宇都宮テラスから", "c": "#2b8a3e", "legs": [(392, -58), "-", (398, -91), (414, -107), *TAIL], "steps": [["NPC24H 宇都宮テラス", 392, -58]]},
        {"id": "p2", "mode": "car", "cap": 250, "s": "NPC 東口", "n": "NPC24H 宇都宮駅東口から", "c": "#2b8a3e", "legs": [(427, -58), "-", (414, -92), (414, -107), *TAIL], "steps": [["NPC24H 宇都宮駅東口", 427, -58]]},
        {"id": "p3", "mode": "car", "cap": 100, "s": "センショー", "n": "センショーパーキングから", "c": "#2b8a3e", "legs": [(583, -376), (1007, -101), (1016, -39), "-", (1032, -31), (1189, 42), (1210, 73), *FIN], "steps": [["センショーパーキング", 583, -376]]},
    ]

    V = [{"venue": "brex", "width": 2, "n": "ブレックスアリーナ宇都宮", "gate": [*GATE], "gateNote": "南東の前庭側", "gateText": "入場口は南東の前庭側です。扉やひさしの形は概形です。", "open": 95, "routes": R, "view": [660, 30, 1550, 180, 38],
          "split": {"a": "walk", "b": "lrt", "n": "駅からライトラインの割合", "bn": "ライトライン", "def": 0.3},
          "pins": [{"k": "P", "t": "有料駐車場", "n": "NPC24H 宇都宮テラス", "cap": 480, "x": 374, "y": -54}, {"k": "P", "t": "有料駐車場", "n": "NPC24H 宇都宮駅東口", "cap": 250, "x": 427, "y": -58, "approx": True}, {"k": "P", "t": "有料駐車場", "n": "センショーパーキング", "cap": 100, "x": 583, "y": -376, "approx": True}],
          "parkNote": "公式が案内する有料駐車場は NPC24H 宇都宮テラス（約 480 台）、NPC24H 宇都宮駅東口（約 250 台）、センショーパーキング（約 100 台）、タイムズなどです。アリーナの敷地内の駐車場は使えません。マロニエプラザや近くの店への無断駐車もできません。",
          "excl": "路線バス、無料シャトルバス、近くから歩いて来る人は含みません。", "src": "順路と所要時間、駐車場: 宇都宮ブレックス公式サイト（2026 年 12 月に確認）。距離: OpenStreetMap の道で計測"}]
    AR = {"hide": [[1320.7, 121.9]],   # 作り直した建物に含まれるので描かない小さな建物 (中心)
         "hall": {"c": [1275, 126.4], "L": 71, "W": 65.5, "rot": -0.042, "z0": 14.3, "eave": 25.6, "top": 32.2}, "strip": {"c": [1315.6, 123.5], "L": 12.5, "W": 60.5, "rot": -0.042, "z1": 24.2},
         "sub": {"c": [1323.2, 173.6], "L": 63, "W": 34.5, "rot": -0.034, "z0": 15.1, "z1": 26.4}, "mid": {"c": [1338.3, 137.2], "L": 32, "W": 39, "rot": -0.03, "z1": 22.6},
         "plaza": [[1321.8, 91.5], [1328.5, 90.5], [1356.5, 104.5], [1355.5, 118], [1322.3, 118.5]],
         "paved": [{"k": "asphalt", "p": [[1218, 208], [1288, 206], [1288, 172], [1271, 160], [1238, 160], [1237, 92], [1318, 90], [1360, 100], [1360, 78], [1214, 82]]}],
         # 駐車の区画の列: a → b の左側に、奥行き d・幅 w の区画を並べる。arc は中心・半径・角度 (度、東から反時計回り)
         "stalls": [{"a": [1286, 206.5], "b": [1222, 208]}, {"a": [1234, 193.5], "b": [1276, 192]}, {"a": [1276, 192], "b": [1234, 193.5]}, {"a": [1234, 181.5], "b": [1276, 180]}, {"a": [1276, 180], "b": [1234, 181.5]},
                    {"a": [1218.5, 170], "b": [1215.5, 92]}, {"a": [1235.8, 100], "b": [1238, 156]}, {"a": [1312, 90.5], "b": [1242, 93.2]}, {"a": [1332, 79.5], "b": [1352, 79]},
                    {"a": [1391, 222], "b": [1387, 150]}, {"a": [1404, 150], "b": [1407, 222]}, {"a": [1492, 168], "b": [1500, 222]}, {"a": [1507, 222], "b": [1499, 168]}],
         "arcs": [{"c": [1450, 224], "r": 50, "a0": 8, "a1": 172}, {"c": [1450, 224], "r": 62, "a0": 20, "a1": 172}]}
    kind = {"swimming_pool": "pool", "pond": "pool"}; AR["water"] = []; AR["deck"] = []
    for i, (t, q) in W.items():
        P = [[round(N[k][0], 1), round(N[k][1], 1)] for k in q if k in N]
        if not P or not all(1085 < x < 1215 and -40 < y < 275 for x, y in P): continue
        if t.get("leisure") == "swimming_pool" or t.get("water") == "pond": AR["water"].append(P)
        if t.get("leisure") == "sports_centre": AR["deck"].append(P)
    lk = [N[k] for k in W["1317078185"][1]]; AR["loco"] = {"p": [[round(x, 1), round(y, 1)] for x, y in lk], "n": "電気機関車 EF57 7"}; AR["locoRoof"] = [[round(N[k][0], 1), round(N[k][1], 1)] for k in W["453229221"][1]]; AR["fountain"] = [round(v, 1) for v in loc(139.911156 - 134 / KX, 36.561266 - 66 / KY)]

P_KAN = {   # 総合運動公園の駐車場: OSM の輪郭の番号と、施設公式の小型車の台数 (https://gsz-northcentralarea.com/access.html)
    "n1": ("北第1", "967815402", 190), "n2": ("北第2", "967815403", 167), "n3": ("北第3", "355294233", 201), "w": ("西", "695034800", 643), "s1": ("南第1", "238138487", 187), "s2": ("南第2", "238138489", 267), "e1": ("東第1", "962974824", 612)}
poly = lambda i: [[round(N[k][0], 1), round(N[k][1], 1)] for k in W[i][1][:-1] if k in N]
def mid(i): p = poly(i); return (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))
def car(ids, fin): return [{"id": k, "mode": "car", "cap": P_KAN[k][2], "s": P_KAN[k][0], "n": f"{P_KAN[k][0]}駐車場から", "c": "#2b8a3e", "legs": [mid(P_KAN[k][1]), *fin], "steps": [[f"{P_KAN[k][0]}駐車場", *map(round, mid(P_KAN[k][1]))]]} for k in ids]
def pins(ids): return [{"k": "P", "t": "公園の駐車場", "n": P_KAN[k][0] + "駐車場", "cap": P_KAN[k][2], "x": round(mid(P_KAN[k][1])[0]), "y": round(mid(P_KAN[k][1])[1])} for k in ids]
if AREA == "kanseki":
    # 入場口と乗降場の位置: 栃木SC 公式の「カンセキスタジアム全体周辺図」と観戦ガイドのゲート図、日環アリーナのフロアマップ (宇都宮ブレックス公式)
    GC, GN = (-396, 44), (388, -236); FK, FN = [(-396, 26), "-", GC], [(372, -262), "-", GN]; AR = {"lots": [{"p": poly(v[1]), "fill": 0.6} for v in P_KAN.values()]}
    SRC = "OpenStreetMap の道で計測"
    V = [{"venue": "kanseki", "n": "カンセキスタジアムとちぎ", "short": "カンセキ", "gate": [*GC], "gateName": "C ゲート", "gateNote": "南側・ホーム側", "gateText": "ゲートは、メインスタンド側が A、ホーム側（南）が C、ビジター側（北）が G です。ここでは C ゲートまでの道で代表しています。", "view": [-560, 20, 1500, 180, 42],
          "routes": [
              {"id": "walk", "mode": "rail", "s": "西川田駅", "n": "東武 西川田駅から歩く", "min": 15, "c": "#ff8a1f", "note": "東武宇都宮線の西川田駅から、公園の西側を通って南側の C ゲートへ。", "legs": [(-1003, 123), *FK], "steps": [["東武 西川田駅", -1010, 128]]},
              {"id": "sb", "mode": "rail", "s": "シャトル", "n": "シャトルバスのりば（17 時までの試合）から", "c": "#ffd400", "note": "JR 雀宮駅東口からシャトルバスで約 10 分、往復 500 円・片道 300 円（高校生以下無料、現金のみ）。行きは試合開始の 3 時間前から。17 時までに始まる試合は、公園の南の中央エントランス側で乗り降りします。", "legs": [(-172, -592), *FK], "steps": [["シャトルバスのりば（〜17:00 開始）", -172, -592]]},
              {"id": "sn", "mode": "rail", "s": "夜シャトル", "n": "シャトルバスのりば（18 時以降の試合）から", "c": "#ffd400", "note": "JR 雀宮駅東口からシャトルバスで約 10 分。18 時以降に始まる試合は、スタジアムの南の円形の乗り場で乗り降りします。", "legs": [(-437, -106), *FK], "steps": [["シャトルバスのりば（18:00〜 開始）", -437, -106]]},
              {"id": "bus", "mode": "bus", "s": "公園西", "n": "バス停 総合運動公園西から", "c": "#38b6ff", "note": "JR 宇都宮駅西口 12 番乗り場から江曽島（西川田東）行きで約 40 分。渋滞で遅れることがあります。", "legs": [(-433, -139), *FK], "steps": [["バス停 総合運動公園西", -433, -139]]},
              *car(["n1", "n2", "n3", "w", "s1", "s2"], FK)],
          "split": {"a": "walk", "b": "sb", "b2": "sn", "k2": 17.5, "n": "雀宮駅からシャトルバスの割合", "bn": "シャトルバス", "def": 0.5},
          "pins": [*pins(["n1", "n2", "n3", "w", "s1", "s2"]), {"k": "G", "t": "ゲート", "n": "A ゲート", "sub": "メインスタンド側", "x": -510, "y": 160}, {"k": "G", "t": "ゲート", "n": "G ゲート", "sub": "ビジター側", "x": -418, "y": 290}],
          "parkNote": "公園内の有料駐車場（2 時間まで無料）は、ほかの競技や遊園地と共用で、満車になることがあります。北第1・北第2 は予約制です。ほかに akippa の予約駐車場（約 500 台）があります。",
          "excl": "路線バス、近くから歩いて来る人は含みません。", "src": "行き方・ゲート・駐車場: 栃木SC 公式サイトと観戦ガイド、台数: 栃木県総合運動公園の公式（2026 年 12 月に確認）。距離: " + SRC},
         {"venue": "nikkan", "n": "日環アリーナ栃木", "gate": [*GN], "gateName": "入場口", "gateNote": "西側・マロニエテラス", "gateText": "入場口は西側 2 階のマロニエテラス側です。", "open": 95, "view": [-120, -150, 1900, 180, 45],
          "routes": [
              {"id": "nwalk", "mode": "rail", "s": "西川田駅", "n": "東武 西川田駅から歩く", "min": 25, "c": "#ff8a1f", "note": "所要は宇都宮ブレックス公式の案内です（施設の公式は 15 分）。", "legs": [(-1003, 123), *FN], "steps": [["東武 西川田駅", -1010, 128]]},
              {"id": "nbus", "mode": "rail", "s": "バス 公園東", "n": "バス停 総合運動公園東から", "min": 1, "c": "#ffd400", "note": "JR 宇都宮駅西口 11 番乗り場から雀宮駅行きで約 20 分、JR 雀宮駅からは約 10 分。ホームゲームの日は、JR 宇都宮駅と JR 雀宮駅から無料のシャトルバスも出ます（乗り降りの場所は公式の試合情報で確認してください）。", "legs": [(322, -206), "-", (350, -222), "-", GN], "steps": [["バス停 総合運動公園東", 322, -206]]},
              *[{**r, "id": "q" + r["id"]} for r in car(["e1", "w", "s1", "s2", "n3"], FN)]],
          "split": {"a": "nwalk", "b": "nbus", "n": "駅からバス・シャトルの割合", "bn": "バス・シャトルバス", "def": 0.7},
          "pins": pins(["e1", "w", "s1", "s2", "n3"]),
          "parkNote": "日環アリーナの敷地内（東第2 駐車場）は使えません。東第1 駐車場は、駐車券の事前購入が必要になることがあります。ほかは公園内の有料駐車場（2 時間まで無料）です。",
          "excl": "近くから歩いて来る人は含みません。無料シャトルバスで来る人は、バス停の位置から歩くとしています。", "src": "行き方・入場口・駐車場: 宇都宮ブレックス公式サイト、台数: 栃木県総合運動公園の公式（2026 年 12 月に確認）。距離: " + SRC}]
if AREA == "green":
    # ゲートの位置: 栃木SC 公式のスタジアム図 (北・中央・ビジターの 3 つが西側の道に面する)。駐車場: 公式の案内の住所 (清原工業団地 12-1)
    GG = (-250, -97); FG = [(-251, -100), "-", GG]; PK = (48, -862); AR = {"lots": [{"p": poly("1455827188"), "fill": 0.2}, {"p": [q for q in poly("1027219428") if q[1] > -1095], "fill": 0.45}]}   # PK: 臨時駐車場の北の角 (OSM のキヤノンの駐車場の輪郭)
    V = [{"venue": "green", "n": "栃木県グリーンスタジアム", "gate": [*GG], "gateName": "中央ゲート", "gateNote": "西側・メインスタンド側", "gateText": "西側の道に、北・中央・ビジターの 3 つのゲートがあります。ここでは中央ゲートまでの道で代表しています。", "view": [-230, -330, 1500, 180, 45],
          "routes": [
              {"id": "lrt", "mode": "rail", "tram": 1, "s": "LRT", "n": "ライトライン グリーンスタジアム前から", "min": 5, "c": "#ff8a1f", "note": "JR 宇都宮駅東口からライトラインで約 27 分、300 円。上りと下りのホームは交差点をはさんで離れています。", "legs": [(-487, -186), *FG], "steps": [["ライトライン グリーンスタジアム前", -487, -186]]},
              {"id": "pc", "mode": "car", "hol": 1, "cap": 2200, "min": 10, "s": "臨時駐車場", "n": "キヤノンの臨時駐車場から", "c": "#2b8a3e", "note": "約 2,200 台。キックオフの 5 時間前から使えます。平日の試合では使えません。", "legs": [PK, *FG], "steps": [["キヤノン臨時駐車場", *PK]]}],
          "pins": [{"k": "P", "t": "臨時駐車場", "n": "キヤノン臨時駐車場", "cap": 2200, "x": 180, "y": -940}, {"k": "G", "t": "ゲート", "n": "北ゲート", "sub": "", "x": -261, "y": -59}, {"k": "G", "t": "ゲート", "n": "ビジターゲート", "sub": "", "x": -232, "y": -176}],
          "parkNote": "キヤノンの厚意による臨時駐車場（約 2,200 台、徒歩 10 分ほど）。平日の試合では使えません。スタジアムへのシャトルバスはありません。",
          "excl": "路線バス、近くから歩いて来る人は含みません。", "src": "行き方・ゲート・駐車場: 栃木SC 公式サイト（2026 年 12 月に確認）、徒歩 5 分: 施設の公式。距離: OpenStreetMap の道で計測"}]

if "-v" in sys.argv:
    for v in V:
        for r in v["routes"]:
            q = [x for x in r["legs"] if x != "-"]
            for a, b in zip(q, q[1:]): p = path(a, b); print("  ", r["id"], a, b, round(math.dist(a, b)), round(sum(math.dist(*z) for z in zip(p, p[1:]))))
for v in V:
    for r in v["routes"]: r["p"], r["m"] = route(r.pop("legs")); print(v["venue"], r["n"], r["m"], "m", round(r["m"] / 80, 1), "分 (80 m/分)。公式", r.get("min", "なし"))
json.dump({"venues": V, "around": AR}, open(os.path.join(sitecfg.DATA_DIR, "approach.json"), "w"), ensure_ascii=False, separators=(",", ":"))
