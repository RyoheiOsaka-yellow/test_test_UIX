#!/usr/bin/env python3
"""栃木版のアプリ側の設定 data/<エリア>/site.json を作る (エリア: utsunomiya / kanseki / green、all で 3 つとも)。
駅・停留場やエリアの位置を原点からの m に直し、競技場の形 (tools/osm_extra.py の出力) から会場の 3D モデルの寸法を決める。"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
AREA = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("MM_SITE", "utsunomiya")
if AREA == "all":
    import subprocess
    for a_ in ("utsunomiya", "kanseki", "green"): subprocess.run([sys.executable, os.path.abspath(__file__), a_], check=True)
    sys.exit(0)
os.environ["MM_SITE"] = AREA
import math, sitecfg
from shapely.geometry import Polygon
from pyproj import Transformer
T = Transformer.from_crs("EPSG:6668", "EPSG:6677", always_xy=True); GN = sitecfg.origin()
def loc(lat, lon):
    x, y = T.transform(lon, lat); return round(x - GN[0], 1), round(y - GN[1], 1)

# 駅・停留場 (人流モデル用) の 1 日の乗降人員。公表値 (data/utsunomiya/lrt_public.json。tools/make_lrt_public.py) があればそれを使い、無いものは概数 (assumed = 画面に「仮」と出す)
_pf = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "lrt_public.json"); PUB = json.load(open(_pf)) if os.path.exists(_pf) else {"stations": [], "stops": {}}
def pub_station(name, mult=1):
    q = next((t for t in PUB["stations"] if t["name"] == name), None)
    return (round(q["daily"] * (2 if q["kind"] == "乗車人員" else 1)), f'{q["kind"]} {q["daily"]:,} 人/日（{q["year"]}）{"× 2" if q["kind"] == "乗車人員" else ""}', False) if q else None
def lrt_stop(n, default):
    v = PUB["stops"].get(n); return (v, PUB.get("stopsLabel", "停留場別の乗降客数") + "（宇都宮ライトレール）", False) if v else (default, "ライトライン 停留場別の利用は概数（要確認）", True)
def mkst(i, n, la, lo, val):
    d, src, assumed = val; x, y = loc(la, lo); return {"id": i, "n": n, "st": n, "x": x, "y": y, "daily": d, "src": src, **({"assumed": True} if assumed else {})}
ST = [mkst("jr", "JR 宇都宮駅", 36.5590, 139.8985, pub_station("JR 宇都宮駅") or (66000, "概数（要確認）", True)), mkst("tobu", "東武宇都宮駅", 36.5587, 139.8776, pub_station("東武宇都宮駅") or (8000, "概数（要確認）", True)),
      mkst("lrt_e", "LRT 宇都宮駅東口", 36.55904, 139.89947, lrt_stop("宇都宮駅東口", 9000)), mkst("lrt_h", "LRT 東宿郷", 36.55825, 139.90407, lrt_stop("東宿郷", 1500)), mkst("lrt_k", "LRT 駅東公園前", 36.55795, 139.90814, lrt_stop("駅東公園前", 1800)), mkst("lrt_m", "LRT 峰", 36.55752, 139.91627, lrt_stop("峰", 1800))]
# エリア (250 m メッシュの中心がこの四角に入るものをまとめる)。[南の緯度, 西の経度, 北の緯度, 東の経度]
ZONES = [("w_tobu", "東武宇都宮駅・ユニオン通り", "west", [36.5562, 139.8719, 36.5604, 139.8781]), ("w_orion", "オリオン通り", "west", [36.5583, 139.8781, 36.5604, 139.8875]),
         ("w_futaara", "二荒山神社・バンバ", "west", [36.5604, 139.8812, 36.5646, 139.8875]), ("w_odori", "大通り・馬場通り東", "west", [36.5562, 139.8875, 36.5625, 139.8937]),
         ("w_ekimae", "駅前（西口）", "gate", [36.5562, 139.8937, 36.5625, 139.8969]), ("jr", "JR 宇都宮駅", "station", [36.5562, 139.8969, 36.5625, 139.9000]),
         ("e_ekihigashi", "駅東口・ライトキューブ", "east", [36.5562, 139.9000, 36.5625, 139.9062]), ("e_park", "駅東公園・東宿郷", "east", [36.5541, 139.9062, 36.5604, 139.9094]),
         ("kencho", "県庁・市役所周辺", "other", [36.5625, 139.8812, 36.5687, 139.8906]), ("joshi", "宇都宮城址公園周辺", "other", [36.5520, 139.8844, 36.5562, 139.8906])]
def view(n, lat, lon, dx, h, dz, ty=10):
    x, y = loc(lat, lon); return {"n": n, "pos": [round(x + dx), h, round(-y + dz)], "target": [round(x), ty, round(-y)]}
VIEWS = [view("JR駅", 36.5590, 139.8985, 120, 300, 520), view("オリオン通り", 36.5596, 139.8820, 60, 260, 420), view("二荒山", 36.5627, 139.8858, 80, 240, 380), view("アリーナ", 36.561266, 139.911156, -120, 240, 420), view("東武駅", 36.5587, 139.8776, 100, 240, 400)]
site = {
    "name": "utsunomiya", "title": "とちぎ 人流 3D マップ", "sub": "UTSUNOMIYA · 3 CLUBS &amp; CITY FLOW", "cam": [350, 1150, 1750], "noTower": True, "views": VIEWS,
    "credit": '出典: <a href="https://www.mlit.go.jp/plateau/" target="_blank" rel="noopener">3D都市モデル（Project PLATEAU）宇都宮市（2023年度）</a>（国土交通省）を加工して作成 ／ 道路・鉄道・店舗: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors ／ 標高・航空写真・地図: <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a> ／ 人流: 位置情報データの集計（ご提供データ）／ 試合日程・入場者数: 各リーグ・クラブの公開情報',
    "stations": ST,
    "events": {"brex": {"n": "宇都宮ブレックス ホームゲーム（約 4,500 人・19:05 開始）", "match": "ブレックスアリーナ|宇都宮市体育館", "people": 4500, "arrive": [16.5, 18.2, 19.1], "leave": [20.9, 21.2, 22.0], "venue": "brex", "kick": 19.08, "title": "宇都宮ブレックス ホームゲーム"}},
    "zones": [{"id": i, "n": n, "g": g, "rect": r} for i, n, g, r in ZONES],
    "clubs": [{"id": "brex", "n": "宇都宮ブレックス", "sport": "バスケットボール（B.LEAGUE）", "venue": "brex", "color": "#f5c400"},
              {"id": "tochigisc", "n": "栃木SC", "sport": "サッカー（J リーグ）", "venue": "kanseki", "color": "#ffd400", "alt": "#0057b8"},
              {"id": "heat", "n": "栃木ホンダヒート", "sport": "ラグビー（リーグワン）", "venue": "green", "color": "#ff4652"}],
    "campaign": {"n": "宇都宮駅西口商店街 周遊キャンペーン（第 1 弾: 宇都宮ブレックス）", "club": "brex", "to": "west", "dates": ["2026-12-25", "2026-12-27", "2027-01-27"],
                 "src": "栃木県 生活文化スポーツ部 スポーツ振興課 記者発表（2026 年 11 月 27 日）",
                 "zoneNote": "駅前（西口）は駅の行き帰りで通る人が多いため、商店街の立ち寄りには入れていません。", "desc": "対象試合の開催日に、宇都宮駅西口商店街の協力店舗で買い物・食事をし、観戦チケットかファンクラブ会員証を見せると抽選に応募できる。駅東側のアリーナから西口商店街への、試合前後の周遊を促す。"},
    "useLabel": "用途（PLATEAU の建物用途）", "useNote": "PLATEAU（宇都宮市 2023 年度）の建物用途。ホテルや集客施設などは OpenStreetMap のタグで補っています。",
    "catalog": [
        {"s": "use", "n": "位置情報（GPS）にもとづく人流データ 2024〜2025 年", "by": "ご提供データ（栃木県・250 m メッシュ）", "g": "250 m メッシュ・日別・時間帯別。性別、年代、居住地、交通手段、滞在時間、宿泊、メッシュ間の周遊", "u": "実測の来訪者数、3 会場の試合日の分析、周遊、キャンペーンの基準値。アプリには集計値だけを入れている"},
        {"s": "use", "n": "3D都市モデル（Project PLATEAU）宇都宮市 2023 年度", "by": "国土交通省 都市局", "g": "建物 LOD1/LOD2・道路・建物用途", "u": "建物と道路の形、建物の用途"},
        {"s": "use", "n": "OpenStreetMap", "by": "OpenStreetMap contributors", "g": "道路・鉄道・LRT・店舗・駐車場・信号・競技場の形", "u": "歩行者ネットワーク、車線、店舗、駐車場、バス停、ライトラインの線形、会場の 3D モデルの輪郭、飲食店と宿泊施設の数"},
        {"s": "use", "n": "地理院タイル（標高 DEM5A/DEM10B・全国最新写真）", "by": "国土地理院", "g": "5〜10 m・写真", "u": "地形、リアル表示の地表"},
        {"s": "use", "n": "3 クラブのホームゲーム日程・入場者数", "by": "各リーグ・クラブの公開情報", "g": "試合ごと", "u": "試合日とそれ以外の日の比較"},
        {"s": "ref", "n": "宇都宮駅西口商店街 周遊キャンペーンの実施について", "by": "栃木県 記者発表（2026-11-27）", "g": "実施日・対象・内容", "u": "キャンペーン分析の対象日と対象エリア"},
        {"s": "use", "n": "国勢調査 2020・令和 3 年経済センサス‐活動調査（2021）のメッシュ統計（e-Stat 統計GIS）", "by": "総務省統計局・経済産業省", "g": "250 m・500 m", "u": "実測マップの指標（夜間人口、従業者数、宿泊・飲食の事業所数、来訪者 ÷ 夜間人口）。経済センサスの調査年は未確認"},
        {"s": "use", "n": "ライトラインの時刻表・停留場別乗降客数・年間利用者数", "by": "宇都宮ライトレール株式会社・宇都宮市", "g": "停留場・時間帯・年度", "u": "LRT タブの運行本数、停留場別の利用者数、歩行者モデルの停留場の人数"},
        {"s": "use", "n": "駅の乗車人員・乗降人員", "by": "JR 東日本・東武鉄道（国土数値情報 S12 で照合）", "g": "駅・年度", "u": "歩行者モデルの駅の人数"},
        {"s": "use", "n": "ライトライン 全路線着発時刻表（2026-04-01 改正）", "by": "宇都宮ライトレール株式会社", "g": "全列車 × 19 停留場・平日と土休日", "u": "車両の位置（時刻表どおり）、ダイヤ図、このあとの発車。遅れや臨時列車は入らない"},
        {"s": "use", "n": "栃木県 観光客入込数・宿泊数推定調査（2025 年）", "by": "栃木県", "g": "25 市町・月別（県計）", "u": "「観光」タブで位置情報の人数と形を見比べる"},
        {"s": "use", "n": "市町営バスの GTFS-JP（GTFS データリポジトリ、CC BY 4.0）", "by": "足利市・壬生町・那須塩原市・那須町・日光市・大田原市・矢板市", "g": "路線・停留所・便数", "u": "「観光」タブの市町営バスの路線。鹿沼市と那珂川町は取得できず"},
        {"s": "use", "n": "都道府県の境界（地球地図日本）・地理院タイル（淡色地図）", "by": "国土地理院", "g": "都道府県・地図画像", "u": "「観光」タブの県全域の地図"},
        {"s": "na", "n": "ライトラインの走行位置（公式の位置情報サービス）", "by": "宇都宮ライトレール株式会社", "g": "閲覧用の Web ページのみ", "u": "機械で読める形の公開がないので未使用"},
        {"s": "na", "n": "関東自動車・JR バス関東の時刻表データ", "by": "各社", "g": "GTFS の公開なし", "u": "未使用。路線の形と 2011 年度の本数は国土数値情報 N07 にある"},
    ],
}
# ---- 会場の 3D モデルの寸法 (OpenStreetMap の競技場・ピッチの形から) ----
def rect_of(poly):
    """多角形 → 最小の外接長方形 (中心, 長辺, 短辺, 長辺の向き [東から反時計回りの rad])"""
    r = Polygon(poly).minimum_rotated_rectangle; q = list(r.exterior.coords)[:4]; e = [(q[(k + 1) % 4][0] - q[k][0], q[(k + 1) % 4][1] - q[k][1]) for k in range(4)]
    l0, l1 = math.hypot(*e[0]), math.hypot(*e[1]); L, W, d = (l0, l1, e[0]) if l0 >= l1 else (l1, l0, e[1])
    return [round(r.centroid.x, 1), round(r.centroid.y, 1)], round(L, 1), round(W, 1), round(math.atan2(d[1], d[0]) % math.pi, 4)
def venues3d():
    fn = os.path.join(sitecfg.DATA_DIR, "osm_extra.json")
    if not os.path.exists(fn): return None
    X = json.load(open(fn)); fields, stadiums, paths = [], [], []
    for sp in X["sports"]:
        poly = sp["poly"]; c, L, W, rot = rect_of(poly); sport = sp["sport"].split(";")[0]; area = Polygon(poly).area
        if sp["kind"] == "pitch" and sport in ("soccer", "rugby_union", "tennis", "multi", "") and 150 < area < 12000 and L < 135:
            fields.append({"k": {"rugby_union": "rugby"}.get(sport, sport or "plain"), "c": c, "L": L, "W": W, "rot": rot, "n": sp["name"]})
        elif sp["kind"] == "pitch" and sport == "baseball":   # 扇形。本塁は中心からいちばん遠い頂点
            P = Polygon(poly); cx, cy = P.centroid.x, P.centroid.y; apex = max(poly, key=lambda q: math.hypot(q[0] - cx, q[1] - cy)); far = max(math.hypot(q[0] - apex[0], q[1] - apex[1]) for q in poly)
            fields.append({"k": "baseball", "c": [apex[0], apex[1]], "L": round(far, 1), "W": round(far, 1), "rot": round(math.atan2(cy - apex[1], cx - apex[0]), 4), "n": sp["name"]})
        elif sp["kind"] == "track" and sport == "running" and area > 8000: fields.append({"k": "track", "c": c, "L": L, "W": W, "rot": rot, "n": sp["name"]})
        elif sp["kind"] == "stadium": stadiums.append({"n": sp["name"], "c": c, "L": L, "W": W, "rot": rot, "poly": [[round(a), round(b)] for a, b in poly]})
        elif sp["kind"] == "hall" and sp["building"] in ("stadium", "grandstand"): paths.append({"c": c, "L": L, "W": W, "rot": rot})
    return {"fields": fields, "stadiums": stadiums, "stands": paths}
V3 = venues3d()
def find_stadium(name):
    return next((q for q in (V3 or {}).get("stadiums", []) if name in q["n"]), None)
# href は、エリアごとに分けて作った版 (MM_SITE=kanseki など) から移るときの行き先。1 つにまとめた版 (MM_SITE=tochigi) はページの中で切り替える
AREAS = [{"id": "utsunomiya", "n": "宇都宮駅・ブレックスアリーナ", "href": "index.html#area=utsunomiya", "venues": ["brex"]}, {"id": "kanseki", "n": "カンセキスタジアム・日環アリーナ", "href": "index.html#area=kanseki", "venues": ["kanseki", "nikkan"]}, {"id": "green", "n": "グリーンスタジアム", "href": "index.html#area=green", "venues": ["green"]}]
site["area"] = AREA; site["areas"] = AREAS; site["venues3d"] = V3; site["mainVenue"] = {"utsunomiya": "brex", "kanseki": "kanseki", "green": "green"}[AREA]
# 会場の諸元 (公開情報)。スタジアムの収容人数は公表値。アリーナは固定席の公表値が試合時の入場者数より少ないので、試合時の最大の入場者数に近い値にしている
# hall: アリーナの主競技場のおおよその位置 (会場の点からのずれ dx 東, dy 北 m)・大きさ・向き (長辺 = コートの長辺)・屋根の高さ。PLATEAU の建物の形から読んだ概数 (場内の分解表示に使う)
# home: ホーム側のゴール裏の方角、main: メインスタンド (アリーナはベンチ側) の方角、visions: 大型ビジョンの面数 (ホームの反対側のゴール裏)。公開情報 (Wikipedia) による。無い会場は未確認
VEN = {"brex": {"n": "ブレックスアリーナ宇都宮", "kind": "arena", "cap": 5012, "club": "brex", "ll": (36.561266, 139.911156), "osm": "ブレックスアリーナ", "hall": {"dx": -18.5, "dy": -15.9, "L": 80, "W": 64, "rot": -0.06, "h": 18}},
       "kanseki": {"n": "カンセキスタジアムとちぎ", "kind": "athletics", "cap": 25244, "club": "tochigisc", "ll": (36.514987, 139.857458), "osm": "カンセキスタジアム", "home": "S", "main": "W", "visions": 2},
       "nikkan": {"n": "日環アリーナ栃木", "kind": "arena", "cap": 5040, "club": "brex", "ll": (36.51146, 139.86719), "osm": "日環アリーナ", "hall": {"dx": -26.9, "dy": 9.2, "L": 66, "W": 62, "rot": 1.598, "h": 20}, "main": "W"},
       "green": {"n": "栃木県グリーンスタジアム", "kind": "football", "cap": 14119, "club": "tochigisc", "ll": (36.55672, 139.9865), "osm": "グリーンスタジアム", "home": "N", "main": "W", "visions": 1}}
B = sitecfg.SITE["box"]; site["venueModels"] = []
for k, v in VEN.items():
    x, y = loc(*v["ll"]); st = find_stadium(v["osm"])
    if st: x, y = st["c"]
    if B[0] < x < B[2] and B[1] < y < B[3]: site["venueModels"].append({"id": k, "n": v["n"], "kind": v["kind"], "cap": v["cap"], "club": v["club"], "x": x, "y": y, **({"L": st["L"], "W": st["W"], "rot": st["rot"], "poly": st["poly"]} if st else {}), **{q: v[q] for q in ("hall", "home", "main", "visions") if q in v}})

if AREA == "kanseki":
    site.update({"name": "kanseki", "sub": "KANSEKI STADIUM · NIKKAN ARENA", "cam": [-250, 900, 1500],
        "views": [view("スタジアム", 36.51497, 139.85746, 60, 260, 460), view("日環アリーナ", 36.51146, 139.86719, 80, 220, 380), view("野球場", 36.5098, 139.8610, 60, 220, 380), view("西川田駅", 36.5147, 139.8505, 80, 200, 340), view("公園全体", 36.5125, 139.8605, 0, 1100, 1300)],
        "stations": [mkst("nishikawada", "東武 西川田駅", 36.51468, 139.85047, pub_station("東武 西川田駅") or (3400, "概数（要確認）", True))],
        "events": {"tochigisc": {"n": "栃木SC ホームゲーム（約 5,000 人・14:00 開始）", "match": "カンセキスタジアム", "people": 5000, "arrive": [11.5, 13.2, 14.0], "leave": [15.9, 16.2, 17.2], "venue": "kanseki", "kick": 14.0, "title": "栃木SC ホームゲーム"},
                   "brexn": {"n": "宇都宮ブレックス 日環アリーナ開催（約 4,800 人・15:05 開始）", "match": "日環アリーナ", "people": 4800, "arrive": [12.5, 14.2, 15.1], "leave": [16.9, 17.2, 18.0], "venue": "nikkan", "kick": 15.08, "title": "宇都宮ブレックス 日環アリーナ開催"}},
        "zones": [{"id": "k_stadium", "n": "カンセキスタジアムとちぎ", "g": "venue", "rect": [36.5125, 139.8531, 36.5167, 139.8594]}, {"id": "k_arena", "n": "日環アリーナ栃木", "g": "venue", "rect": [36.5104, 139.8656, 36.5146, 139.8719]},
                  {"id": "k_park", "n": "総合運動公園（野球場・第 2 陸上競技場）", "g": "park", "rect": [36.5083, 139.8531, 36.5125, 139.8656]}, {"id": "k_station", "n": "西川田駅周辺", "g": "station", "rect": [36.5125, 139.8469, 36.5167, 139.8531]},
                  {"id": "k_east", "n": "公園の東（国道 121 号沿い）", "g": "other", "rect": [36.5062, 139.8719, 36.5188, 139.8781]}],
        "campaign": None,
})
elif AREA == "green":
    def stp(n, la, lo): return mkst("lrt_" + n, "LRT " + n, la, lo, lrt_stop(n, 900))
    site.update({"name": "green", "sub": "GREEN STADIUM · KIYOHARA", "cam": [-100, 900, 1500],
        "views": [view("スタジアム", 36.55672, 139.98650, 60, 240, 420), view("停留場", 36.5558, 139.9826, 60, 180, 300), view("工業団地", 36.5520, 139.9900, 0, 500, 700), view("全体", 36.5575, 139.9880, 0, 1100, 1300)],
        "stations": [stp("グリーンスタジアム前", 36.55583, 139.98255), stp("清原地区市民センター前", 36.54764, 139.98426), stp("ゆいの杜西", 36.56716, 139.98623)],
        "events": {"green": {"n": "グリーンスタジアムでの試合（約 3,000 人・14:00 開始）", "match": "グリーンスタジアム", "people": 3000, "arrive": [11.5, 13.2, 14.0], "leave": [15.9, 16.2, 17.2], "venue": "green", "kick": 14.0, "title": "グリーンスタジアムでの試合"}},
        "zones": [{"id": "g_stadium", "n": "グリーンスタジアム", "g": "venue", "rect": [36.5542, 139.9844, 36.5583, 139.9906]}, {"id": "g_stop", "n": "グリーンスタジアム前 停留場", "g": "station", "rect": [36.5542, 139.9781, 36.5583, 139.9844]},
                  {"id": "g_center", "n": "清原地区市民センター前", "g": "station", "rect": [36.5458, 139.9812, 36.5500, 139.9875]}, {"id": "g_yui", "n": "ゆいの杜（西）", "g": "other", "rect": [36.5646, 139.9812, 36.5688, 139.9906]},
                  {"id": "g_ind", "n": "清原工業団地（南東）", "g": "other", "rect": [36.5479, 139.9906, 36.5562, 140.0031]}],
        "campaign": None,
})
    site["catalog"] = site["catalog"]
# ライトライン (宇都宮ライトレール) の線形と停留場を、このエリアの原点からの m に直す。出典は data/utsunomiya/lrt.json (OpenStreetMap)
_lf = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "lrt.json")
if os.path.exists(_lf):
    _L = json.load(open(_lf)); site["lrt"] = {"length": _L["length"], "line": [list(loc(la, lo)) for la, lo in _L["line"]], "stops": [{"n": q["n"], "m": q["m"], "x": loc(q["lat"], q["lon"])[0], "y": loc(q["lat"], q["lon"])[1], "lat": q["lat"], "lon": q["lon"], **({"tc": True} if q.get("tc") else {}), **({"src": q["src"]} if q.get("src") else {})} for q in _L["stops"]]}
# ---- ガイドツアーのコース ----
# 県全体・宇都宮ブレックス・栃木SC (と、グリーンスタジアム) の 4 コース。どのエリアにも全コースの題と場面数を入れ、場面そのものは、そのコースを見られるエリアにだけ入れる
# (会場の 3D が別のエリアにあるコースは、選ぶとそのエリアに切り替えて始まる)。cam = [x, y, 距離, 方位, 仰角]。県全体の視点は宇都宮エリアの原点からの m で書き、エリアの原点の差を足す
# 説明文の {クラブ@会場:項目} は、画面を開いたときに実測の集計値に置き換わる (src/gps.js の tok)。数値そのものはここに書かない
_OX, _OY = loc(36.5600, 139.8965)
def _pc(x, y, d, az=180, el=44): return [round(_OX + x), round(_OY + y), d, az, el]
_OFF = {"agents": False, "vol": False}
_NOGPS = {"on": False, "tab": "map"}   # 実測の層を消す場面。県全域の表示から戻れるよう、タブも地図に戻す
def _pv(**k): return {"on": True, "tab": "tour", "pv": {"cls": 1, "month": -1, "pref": -1, "city": -1, "spot": -1, "layer": "city", "arcs": True, "path": "arc", **k}}
def _club(cb, **k): return {"on": True, "tab": "club", "combo": cb, "metric": "total", "scope": "core", "style": "col", "mode": "avg", "cls": 0, "clubView": "sum", **k}
def _day(cb, v, **k): return {"on": True, "tab": "map", "combo": cb, "metric": "total", "scope": "core", "style": "col", "mode": "date", "date": "last:" + v, **k}
_NK = loc(36.5125, 139.8688); _BX = loc(36.561266, 139.911156); _KS = loc(36.5146, 139.8562)
T_PREF = [
    {"title": "栃木県の全体", "h": 12, "gps": _pv(mode="in", arcs=False), "pp": _OFF, "cam": _pc(-6000, 0, 235000, 180, 50),
     "text": "栃木県の全体です。県内 25 市町を、休日に県外から来た人の数だけ高くしています（位置情報データの集計）。このコースでは、県外からの流入、道路と鉄道、市町のあいだの周遊、観光地、季節の変化を順に見ていきます。右の「観光」タブで、平日と休日、月を切り替えられます。"},
    {"title": "他県からの流入", "h": 12, "gps": _pv(mode="in"), "pp": _OFF, "cam": _pc(20000, -70000, 420000, 180, 42),
     "text": "弧は、どの都道府県から栃木県のどの市町へ人が来ているかで、太さが 1 日あたりの人数です。隣の都県は人数で塗り分けています。都道府県を押すと、その都道府県から来た人の行き先だけに絞り込めます。"},
    {"title": "道路と鉄道に載せた流れ", "h": 12, "gps": _pv(mode="in", path="axis"), "pp": _OFF, "cam": _pc(15000, -10000, 260000, 180, 40),
     "text": "同じ流入を、実際の高速道路・国道・主要地方道と鉄道の線形に載せ直した推計です。橙が車、青が鉄道で、太いほど多くの人が通る区間です。市町ごとの車と鉄道の比で分け、出発地の側の入口から所要時間のいちばん短い道順で結んでいます。実際に通った経路ではないので、目安として見てください。"},
    {"title": "市町のあいだの周遊", "h": 12, "gps": _pv(mode="circ"), "pp": _OFF, "cam": _pc(5000, 5000, 230000, 180, 46),
     "text": "県内の市町のあいだを、同じ日に回った人の流れです。線が太いほど、2 つの市町を両方訪れた人が多いことを示します。市町を押すと、その市町と行き来のある相手だけに絞れます。"},
    {"title": "観光地と導線", "h": 12, "gps": _pv(mode="spot", layer="grid", gf=2), "pp": _OFF, "cam": _pc(-12000, 18000, 190000, 180, 44),
     "text": "県内の主な観光地と駅です。ピンの高さは県外から来た人の数、線は同じ日のうちに 2 つの場所の間を移った件数です。日光・鬼怒川、那須、佐野・足利といったまとまりと、その間のつながりが見えます。ピンを押すと、月ごとの推移やいた時間帯が出ます。"},
    {"title": "季節とイベントの比較", "h": 12, "gps": _pv(mode="season", arcs=False), "pp": _OFF, "cam": _pc(-8000, 14000, 210000, 180, 46),
     "text": "期間を選ぶと、同じ曜日区分の平常時と比べて、どの市町・観光地にどれだけ人が増えたかを出します。柱の高さが期間中の人数、色が平常時との比（赤いほど増加）です。紅葉、大型連休、お盆などの期間をあらかじめ用意しています。"},
    {"title": "スポーツの会場と県内", "h": 15, "gps": _pv(mode="club", combo="all", cz="pref", cmet="g", link="same"), "pp": _OFF, "cam": _pc(1300, 140, 170000, 180, 46),
     "text": "プロスポーツの会場を地図の中心に置いた表示です。線は試合日に来た人の居住地、緑の線は、試合のある日に会場と一緒に回られている観光地や駅です。クラブごとの詳しい動きは、「宇都宮ブレックス」と「栃木SC」のコースで見られます。"},
]
T_BREX = [
    {"title": "ブレックスアリーナ宇都宮と宇都宮駅", "h": 15, "gps": _NOGPS, "pp": _OFF, "cam": [700, -100, 2300, 150, 34],
     "text": "宇都宮ブレックスのホーム、ブレックスアリーナ宇都宮は、JR 宇都宮駅の東口から東へ約 1 km にあります。右手がアリーナ、中央が JR 宇都宮駅、左が東武宇都宮駅とオリオン通りです。このコースでは、ホームゲームの日の人の動きを、会場から県全域まで順に見ていきます。"},
    {"title": "ホームゲームの日", "h": 19, "gps": _day("brex@brex", "brex"), "pp": _OFF, "cam": [700, -100, 2300, 150, 34],
     "text": "いちばん新しいホームゲームの日の来訪者数です（250 m メッシュ、位置情報データの集計）。アリーナのメッシュが立ち上がります。ブレックスアリーナでの {brex@brex:games} 試合の平均では、会場の来訪者は 1 日 {brex@brex:g} 人で、試合のない同じ曜日区分の日（{brex@brex:b} 人）の {brex@brex:x} 倍です。"},
    {"title": "試合の日を 15 分刻みで", "h": 16, "dur": 14, "gps": _day("brex@brex", "brex", q="ko-12", tm="stay", tsp=0.5, play=True), "pp": _OFF, "cam": [750, 0, 1900, 160, 36],
     "text": "同じ日を、開始の 3 時間前から 15 分刻みで再生しています。柱は、その時刻にいる人の推計です。開始に向けてアリーナに人が集まり、終わると駅の側へ移っていきます。元のデータは 1 時間ごとなので、15 分刻みはそのあいだを補った推計です。"},
    {"title": "だれが、どこから来るか", "h": 19, "gps": _club("brex@brex"), "pp": _OFF, "cam": [1250, 100, 900, 200, 40],
     "text": "右の「クラブ」の概要です。試合日の来訪者のうち、県外から来た人は {brex@brex:out}、鉄道で来た人は {brex@brex:rail}、有料の宿に泊まった人は 1 日 {brex@brex:lodge} 人です。居住地の地図、性別と年代、滞在時間も、試合のない日と並べて見られます。来訪者は市外に住む人の拡大推計で、入場者数そのものではありません。"},
    {"title": "試合の前後に人が動く先", "h": 19, "gps": _club("brex@brex", clubView="ba", bam="stay"), "pp": _OFF, "cam": [700, 0, 2000, 165, 40],
     "text": "「試合の前後」では、開始の 3 時間前から 5 時間後までを、会場・駅・まちの区画ごとに並べます。色が明るいほど、ふだんより人が多い時間帯です。白枠が行ごとの山で、会場の山のあとに駅やまちの山が来れば、試合のあとに人がそこへ移っています。"},
    {"title": "相手と曜日で変わること", "h": 19, "gps": _club("brex@brex", clubView="cond"), "pp": _OFF, "cam": [1250, 100, 900, 200, 40],
     "text": "「条件別」では、対戦相手、曜日と開始の時間帯、シーズン、勝敗ごとに来訪者を分けます。相手のホームの都道府県から来た人の上乗せが、アウェイ客の目安になります。宿泊費の推計もここで見られます。"},
    {"title": "試合の日の周遊", "h": 19, "gps": {"on": True, "tab": "od", "combo": "brex@brex", "metric": "total", "scope": "core", "style": "col", "mode": "avg", "cls": 0, "arcs": True}, "pp": _OFF, "cam": [400, 0, 2400, 175, 46],
     "text": "弧は、試合日にアリーナと同じ日に訪れた場所です。行き先は JR 宇都宮駅と駅東口に集まり、西口の商店街まで足を延ばす人は多くありません。"},
    {"title": "西口商店街の周遊キャンペーン", "h": 19, "gps": {"on": True, "tab": "camp", "combo": "brex@brex", "metric": "total", "scope": "core", "style": "col", "mode": "avg", "cls": 0}, "pp": _OFF, "cam": [-900, -100, 1900, 200, 42],
     "text": "「施策」では、アリーナ来場者のうち西口エリアにも立ち寄った人の割合を、過去の試合ごとに出しています。キャンペーン実施日の効果を測る基準値になります。"},
    {"title": "ライトラインと試合の日", "h": 18, "gps": {"on": True, "tab": "lrt", "combo": "brex@brex", "metric": "total", "scope": "wide", "style": "heat", "mode": "avg", "cls": 0, "lrtBars": "up"}, "pp": _OFF, "cam": [6000, 0, 17000, 180, 52],
     "text": "黄色い線が宇都宮ライトレール（ライトライン）です。柱は、停留場のあるメッシュで試合日に増える来訪者の数です。車両は公式の時刻表どおりの位置を走らせています。"},
    {"title": "県内と関東から集まる人", "h": 15, "gps": _pv(mode="club", combo="brex@brex", cz="pref", cmet="g", link="same"), "pp": _OFF, "cam": [_BX[0], _BX[1], 150000, 180, 44],
     "text": "ブレックスアリーナ宇都宮を地図の中心に置きました。同心円は会場から 20・50・100・200 km、線は試合日に来た人の居住地（市外に住む人）です。緑の線は、試合のある日に会場と一緒に回られている観光地や駅。画面下のバーで、会場の建物から関東・全国まで、会場を中心にしたまま縮尺を行き来できます。"},
    {"title": "もう 1 つのホーム、日環アリーナ栃木", "h": 15, "gps": _pv(mode="club", combo="brex@nikkan", cz="pref", cmet="g", link="same"), "pp": _OFF, "cam": [_NK[0], _NK[1], 150000, 180, 44],
     "text": "ブレックスは、宇都宮市西川田の日環アリーナ栃木でも {brex@nikkan:games} 試合を開いています。こちらの来訪者は 1 日 {brex@nikkan:g} 人で、車で来る人が {brex@nikkan:car} を占めます。会場の 3D は、左上の「カンセキスタジアム・日環アリーナ」に切り替えると見られます。"},
    {"title": "駅から歩く人の動き（モデル）", "h": 18.5, "gps": _NOGPS, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "brex"}, "cam": [700, 0, 1300, 170, 40],
     "text": "こちらは実測ではなく、駅や停留場から会場へ歩く人のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。着く時刻と鉄道で来る人の割合は、位置情報データに合わせてあります。"},
    {"title": "会場への道と、人の流れ", "h": 17, "th": "model", "dur": 16, "gps": _NOGPS, "pp": _OFF, "ap": {"show": True, "v": "brex", "r": "walk", "play": True}, "cam": [660, 30, 1550, 180, 40],
     "text": "ブレックスアリーナへの順路です。橙の道が JR 宇都宮駅から徒歩 16 分（公式）、黄色がライトラインの駅東公園前から、緑が有料駐車場からの道です。人形は 1 体が 1 人で、鉄道と車で来る人の流れの推計です。左の「会場への道」で試合を選べます。"},
]
T_SC = [
    {"title": "カンセキスタジアムとちぎと総合運動公園", "h": 14, "gps": _NOGPS, "pp": _OFF, "cam": [-100, -100, 1900, 180, 44],
     "text": "栃木SC のホーム、カンセキスタジアムとちぎは、宇都宮市西川田の栃木県総合運動公園にあります。日環アリーナ栃木、野球場、第 2 陸上競技場が集まり、左端が東武宇都宮線の西川田駅です。このコースでは、ホームゲームの日の人の動きを、会場から県全域まで順に見ていきます。"},
    {"title": "ホームゲームの日", "h": 14, "gps": _day("tochigisc@kanseki", "kanseki"), "pp": _OFF, "cam": [-350, 100, 1300, 160, 38],
     "text": "いちばん新しいホームゲームの日の来訪者数です（250 m メッシュ、位置情報データの集計）。スタジアムのメッシュが立ち上がり、客席の点は入場者数に合わせて埋まります。カンセキスタジアムでの {tochigisc@kanseki:games} 試合の平均では、会場の来訪者は 1 日 {tochigisc@kanseki:g} 人で、試合のない同じ曜日区分の日（{tochigisc@kanseki:b} 人）の {tochigisc@kanseki:x} 倍です。"},
    {"title": "試合の日を 15 分刻みで", "h": 12, "dur": 14, "gps": _day("tochigisc@kanseki", "kanseki", q="ko-12", tm="stay", tsp=0.5, play=True), "pp": _OFF, "cam": [-200, 50, 1700, 170, 40],
     "text": "同じ日を、開始の 3 時間前から 15 分刻みで再生しています。柱は、その時刻にいる人の推計です。開始に向けてスタジアムに人が集まり、終わると公園のまわりと駅へ散っていきます。元のデータは 1 時間ごとなので、15 分刻みはそのあいだを補った推計です。"},
    {"title": "だれが、どこから来るか", "h": 14, "gps": _club("tochigisc@kanseki"), "pp": _OFF, "cam": [-400, 170, 700, 200, 42],
     "text": "右の「クラブ」の概要です。試合日の来訪者のうち、車で来た人は {tochigisc@kanseki:car}、県外から来た人は {tochigisc@kanseki:out}、有料の宿に泊まった人は 1 日 {tochigisc@kanseki:lodge} 人です。居住地の地図、性別と年代、滞在時間も、試合のない日と並べて見られます。来訪者は市外に住む人の拡大推計で、入場者数そのものではありません。"},
    {"title": "試合の前後に人が動く先", "h": 14, "gps": _club("tochigisc@kanseki", clubView="ba", bam="stay"), "pp": _OFF, "cam": [-100, -50, 1800, 175, 44],
     "text": "「試合の前後」では、開始の 3 時間前から 5 時間後までを、スタジアム・西川田駅・公園のまわりの区画ごとに並べます。色が明るいほど、ふだんより人が多い時間帯です。白枠が行ごとの山で、スタジアムの山のあとに駅やまわりの山が来れば、試合のあとに人がそこへ移っています。"},
    {"title": "相手と曜日で変わること", "h": 14, "gps": _club("tochigisc@kanseki", clubView="cond"), "pp": _OFF, "cam": [-400, 170, 700, 200, 42],
     "text": "「条件別」では、対戦相手、曜日と開始の時間帯、シーズン、勝敗ごとに来訪者を分けます。相手のホームの都道府県から来た人の上乗せが、アウェイ客の目安になります。宿泊費の推計もここで見られます。"},
    {"title": "県内のどこへ回ったか", "h": 14, "gps": {"on": True, "tab": "od", "combo": "tochigisc@kanseki", "metric": "total", "scope": "wide", "style": "col", "mode": "avg", "cls": 0, "arcs": True}, "pp": _OFF, "cam": [0, 0, 26000, 180, 55],
     "text": "「周遊」では、試合日に会場と同じ日に訪れた場所と、県内の市町ごとの人数、宿泊地を見られます。弧が、スタジアムと同じ日に訪れた場所です。"},
    {"title": "県内と関東から集まる人", "h": 15, "gps": _pv(mode="club", combo="tochigisc@kanseki", cz="pref", cmet="g", link="same"), "pp": _OFF, "cam": [_KS[0], _KS[1], 150000, 180, 44],
     "text": "カンセキスタジアムとちぎを地図の中心に置きました。同心円は会場から 20・50・100・200 km、線は試合日に来た人の居住地（市外に住む人）です。緑の線は、試合のある日に会場と一緒に回られている観光地や駅。画面下のバーで、会場の建物から関東・全国まで、会場を中心にしたまま縮尺を行き来できます。"},
    {"title": "グリーンスタジアムでの開催と比べる", "h": 14, "gps": _club("tochigisc@kanseki", clubView="cmp"), "pp": _OFF, "cam": [-400, 170, 900, 200, 42],
     "text": "「クラブ比較」では、クラブと会場の組み合わせを横に並べます。栃木SC は清原の栃木県グリーンスタジアムでも {tochigisc@green:games} 試合を開いていて、来訪者は 1 日 {tochigisc@green:g} 人です。会場による来訪者の数、県外からの割合、交通手段の違いを確かめられます。"},
    {"title": "西川田駅から歩く人（モデル）", "h": 13.2, "gps": _NOGPS, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "tochigisc"}, "cam": [-700, 150, 800, 200, 40],
     "text": "こちらは実測ではなく、西川田駅から会場へ歩く人のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。着く時刻と鉄道で来る人の割合は、位置情報データに合わせてあります。"},
    {"title": "会場への道と、人の流れ", "h": 13, "th": "model", "dur": 16, "gps": _NOGPS, "pp": _OFF, "ap": {"show": True, "v": "kanseki", "r": "walk", "play": True}, "cam": [-560, 20, 1500, 180, 42],
     "text": "カンセキスタジアムへの順路です。橙の道が東武 西川田駅から徒歩 15 分（公式）、黄色が JR 雀宮駅からのシャトルバスのりば、緑が公園の駐車場からの道です。人形は 1 体が 1 人で、鉄道と車で来る人の流れの推計です。左の「会場への道」で、試合や会場を選んで見られます。"},
]
T_GREEN = [
    {"title": "清原とグリーンスタジアム", "h": 14, "gps": _NOGPS, "pp": _OFF, "cam": [0, -50, 1900, 180, 44],
     "text": "栃木県グリーンスタジアム（ホンダヒート・グリーンスタジアム）と清原工業団地の 2.6 km × 2.2 km です。黄色い線が宇都宮ライトレール（ライトライン）で、スタジアムの西に停留場があります。"},
    {"title": "試合の日の来訪者", "h": 14, "gps": _day("tochigisc@green", "green"), "pp": _OFF, "cam": [-150, -50, 1200, 165, 38],
     "text": "グリーンスタジアムで試合のあった日の来訪者数です。栃木SC は年に数試合をここで開きます。"},
    {"title": "ライトラインと人流", "h": 14, "gps": {"on": True, "tab": "lrt", "metric": "total", "scope": "wide", "style": "heat", "mode": "avg", "cls": 2, "lrtBars": "hol"}, "pp": _OFF, "cam": [-6000, 0, 17000, 180, 55],
     "text": "「LRT」では、ライトラインの 19 停留場ごとに、停留場のあるメッシュの来訪者数と、試合日の増減を並べて見られます。"},
    {"title": "ホンダヒートの移転に向けて", "h": 14, "gps": _club("heat@green"), "pp": _OFF, "cam": [-130, -90, 650, 200, 44],
     "text": "栃木ホンダヒートの栃木開催は 2026 年 1 月からで、この期間のデータにはありません。同じ会場のイベント日を代わりに見て、基準をつくっています。"},
    {"title": "停留場から歩く人（モデル）", "h": 13.2, "gps": _NOGPS, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "green"}, "cam": [-300, -130, 600, 200, 40],
     "text": "こちらは実測ではなく、停留場から会場へ歩く人のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。"},
    {"title": "会場への道と、人の流れ", "h": 13, "th": "model", "dur": 16, "gps": _NOGPS, "pp": _OFF, "ap": {"show": True, "v": "green", "r": "lrt", "play": True}, "cam": [-230, -330, 1500, 180, 45],
     "text": "グリーンスタジアムへの道です。橙の道がライトラインのグリーンスタジアム前から徒歩 5 分、緑が臨時駐車場から徒歩 10 分ほど（公式）です。人形は 1 体が 1 人で、来る人の流れの推計です。左の「会場への道」で試合を選べます。"},
]
# ---- ブレックス専用版 (dist/tochigi/brex.html。MM_SITE=utsunomiya MM_FOCUS=brex でつくる) ----
# アリーナを画面の中心に固定し、見る向き・高さ・範囲と、切り口 (views) を左パネルで切り替える。切り口はツアーの場面と同じ書き方 (視点は持たない)。
#   range: その切り口を選んだときに合わせる範囲 (venue / walk / station / city / pref / wide)。省くと、いまの範囲のまま
#   per="game": 左パネルで選んだ試合で見る切り口 (日付・試合の前後の対象・歩く人の時刻を、その試合に合わせる)。ほかは全試合の平均
_AX, _AY = round(_BX[0]), round(_BX[1]); _JR = loc(36.5590, 139.8985)
_AZ_ST = round(math.degrees(math.atan2(_JR[0] - _AX, _JR[1] - _AY))) % 360   # アリーナから見た JR 宇都宮駅の方位
_GD = _day("brex@brex", "brex"); _GDF = {**_GD, "fine": 4}   # 視点を変えるコースは、62 m の推定で見せる
T_BREXVIEW = [
    {"title": "真上から見るアリーナ", "h": 19, "gps": _GDF, "pp": _OFF, "cam": [_AX, _AY, 900, 180, 86],
     "text": "ブレックスアリーナ宇都宮を真上から見ています。柱は、いちばん新しいホームゲームの日の来訪者数を、62 m のマスに割り振った推定です。アリーナのまわりの輪は 1 周が収容人数で、色の付いた長さが、この日の入場者数です。このコースは、アリーナを画面の中心に置いたまま、向きと範囲を変えて同じ試合の日を見ていきます。"},
    {"title": "南から、アリーナと駅東口", "h": 19, "gps": _GDF, "pp": _OFF, "cam": [_AX, _AY, 1100, 180, 34],
     "text": "南から北を見ています。左手が JR 宇都宮駅、中央がアリーナです。アリーナの人数は、柱ではなく、まわりの輪と名札で示しています。駅の側の柱とあわせて、人の集まる場所を見られます。"},
    {"title": "駅からの順路", "h": 15, "gps": _NOGPS, "pp": _OFF, "dur": 16, "ap": {"show": True, "v": "brex", "r": "walk", "play": True}, "cam": [_AX - 480, _AY - 90, 1900, 180, 46],
     "text": "JR 宇都宮駅の改札からアリーナまでの、公式の案内の順路です。東口の通路を抜けて階段を降り、大通りのうさぎやTSUTAYA の角を東へまっすぐ進むと、駅東公園の先がアリーナで、徒歩 16 分（公式）です。道の上の人形は、鉄道で来る人の流れの推計で、1 体が 1 人です。"},
    {"title": "駅の側から、歩いて向かう人", "h": 18.5, "gps": _NOGPS, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "brex"}, "cam": [_AX, _AY, 1500, _AZ_ST, 24],
     "text": "JR 宇都宮駅の側から、アリーナの方向を見ています。線は、駅や停留場から会場へ歩く人のモデルです（実測ではありません）。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。"},
    {"title": "東から、試合の日を 15 分刻みで", "h": 16, "dur": 14, "gps": {**_GDF, "q": "ko-12", "tm": "stay", "tsp": 0.5, "play": True}, "pp": _OFF, "cam": [_AX, _AY, 1300, 90, 30],
     "text": "東の側から、駅の方向を見ています。開始の 3 時間前から 15 分刻みで再生していて、柱はその時刻にいる人の推計です。手前のアリーナの輪が伸び、終わると奥の駅の側へ移っていきます。"},
    {"title": "北から、試合の日の周遊", "h": 19, "gps": {"on": True, "tab": "od", "combo": "brex@brex", "metric": "total", "scope": "core", "style": "col", "mode": "avg", "cls": 0, "arcs": True}, "pp": _OFF, "cam": [_AX, _AY, 2600, 0, 42],
     "text": "北から南を見ています。弧は、試合日にアリーナと同じ日に訪れた場所です。右手の駅と、その先の西口の商店街へどれだけ弧が伸びているかを見られます。"},
    {"title": "市内の範囲で、試合の日に増える場所", "h": 19, "gps": {"on": True, "tab": "lrt", "combo": "brex@brex", "metric": "total", "scope": "wide", "style": "heat", "mode": "avg", "cls": 0, "lrtBars": "up"}, "pp": _OFF, "cam": [_AX, _AY, 15000, 180, 50],
     "text": "アリーナを中心に、市内の約 15 km まで引きました。黄色い線がライトラインで、柱は停留場のあるメッシュで試合日に増える来訪者の数です。"},
    {"title": "県全域で、どこから来るか", "h": 15, "gps": _pv(mode="club", combo="brex@brex", cz="pref", cmet="g", link="same"), "pp": _OFF, "cam": [_AX, _AY, 150000, 180, 44],
     "text": "同じくアリーナを中心に、県全域まで引きました。同心円は会場から 20・50・100・200 km、線は試合日に来た人の居住地（市外に住む人）です。"},
    {"title": "関東・全国で、どこから来るか", "h": 15, "gps": _pv(mode="club", combo="brex@brex", cz="wide", cmet="g", link="same"), "pp": _OFF, "cam": [_AX, _AY, 420000, 180, 42],
     "text": "さらに関東と全国まで引きました。試合日の来訪者のうち、県外から来た人は {brex@brex:out}、鉄道で来た人は {brex@brex:rail} です。"},
    {"title": "夜のアリーナを低い位置から", "h": 19.5, "th": "night", "gps": _NOGPS, "pp": {"agents": True, "vol": True, "look": "dots", "accel": 8, "event": "brex"}, "cam": [_AX, _AY, 420, 200, 14],
     "text": "最後に、試合の時刻のアリーナを低い位置から見ています。点は、駅や停留場から歩いてくる人のモデルです。左パネルの「アリーナを中心に見る」で、向き・高さ・範囲・切り口を自由に組み合わせられます。"},
]
if AREA == "utsunomiya":
    _V = lambda i, n, tip, sc, **k: {"id": i, "n": n, "tip": tip, **{q: sc[q] for q in ("h", "th", "gps", "pp", "dur", "ap") if q in sc}, **k}
    site["focus"] = {"brex": {
        "title": "宇都宮ブレックス 人流 3D", "sub": "BREX ARENA · GAME DAY FLOW", "name": "ブレックスアリーナ宇都宮", "venue": "brex", "combo": "brex@brex", "clubs": ["brex"],
        "c": [_AX, _AY], "station": {"n": "駅から", "az": _AZ_ST}, "tours": ["brex", "brexview"], "start": {"view": "day", "az": 180, "el": 38, "range": "walk", "fine": 4, "theme": "model"},   # fine: メッシュの細かさ (4 = 62 m の推定)、theme: 街の見た目
        "views": [
            _V("day", "試合の日", "いちばん新しいホームゲームの日の来訪者数（250 m メッシュ）", T_BREX[1], per="game"),
            _V("q15", "15 分刻み", "開始の 3 時間前から、15 分刻みで再生する", T_BREX[2], per="game"),
            _V("ba", "試合の前後", "会場・駅・まちの区画ごとに、試合の前後で人が増える時間帯を並べる", T_BREX[4], per="game"),
            _V("access", "会場への道", "駅・停留場・バス停からの順路と駐車場（公式の案内）、選んだ試合で道を歩く人の流れ（推計）", {"h": 15, "gps": _NOGPS, "pp": _OFF, "ap": {"show": True, "v": "brex", "r": "walk", "play": True}}, range="station", cc=[660, 30, 1550]),
            _V("walk", "歩く人（モデル）", "駅や停留場から会場へ歩く人のモデル（実測ではない）", T_BREX[11], per="game"),
            _V("who", "だれが・どこから", "来訪者の居住地、性別と年代、交通手段、滞在時間", T_BREX[3]),
            _V("cond", "相手・曜日別", "対戦相手、曜日と開始の時間帯、シーズン、勝敗ごとの来訪者", T_BREX[5]),
            _V("od", "周遊", "試合日にアリーナと同じ日に訪れた場所", T_BREX[6]),
            _V("camp", "西口商店街", "アリーナ来場者のうち、西口エリアにも立ち寄った人の割合", T_BREX[7], range="station"),
            _V("lrt", "ライトライン", "停留場のあるメッシュで、試合日に増える来訪者", T_BREX[8], range="city"),
            _V("nikkan", "日環と比べる", "クラブと会場の組み合わせを横に並べる", {"h": 19, "gps": _club("brex@brex", clubView="cmp"), "pp": _OFF}),
        ]}}
site["tours"] = [{"id": i, "title": t, "sub": sub, "area": a, "n": len(sc), **({"scenes": sc} if a in (None, AREA) else {})} for i, t, sub, a, sc in [
    ("pref", "県全体", "他県からの流入、道路と鉄道、市町の周遊、観光地、季節の変化", None, T_PREF),
    ("brex", "宇都宮ブレックス", "ホームゲームの日の動きを、アリーナから駅・商店街・県全域まで", "utsunomiya", T_BREX),
    ("tochigisc", "栃木SC", "ホームゲームの日の動きを、カンセキスタジアムから県全域まで", "kanseki", T_SC),
    ("green", "グリーンスタジアム（ホンダヒート）", "清原の会場とライトライン。ホンダヒートの移転に向けた基準", "green", T_GREEN)]]
if AREA == "utsunomiya":   # ブレックス専用版だけに入れるコース (focus の付いたコースは、ふつうの版ではビルド時に外す)
    site["tours"].append({"id": "brexview", "title": "アリーナを中心に、視点を変えて見る", "sub": "真上・南・駅の側・東・北から。会場の建物から市内・県全域・関東まで", "area": "utsunomiya", "n": len(T_BREXVIEW), "focus": "brex", "scenes": T_BREXVIEW})
# 3D モデルに付ける名前のラベル (PLATEAU と OSM に名前が無い施設)
site["labels"] = [{"n": m["n"], "p": [m["x"], m["y"]], "h": 46 if m["kind"] != "arena" else 34, "kind": "bldg"} for m in site["venueModels"] if AREA != "utsunomiya"]
fn = os.path.join(sitecfg.DATA_DIR, "site.json"); json.dump(site, open(fn, "w"), ensure_ascii=False, indent=1); print(fn, [(s["n"], s["x"], s["y"]) for s in site["stations"]][:3], "venues", [(m["id"], m["x"], m["y"]) for m in site["venueModels"]], "fields", len((V3 or {}).get("fields", [])))
