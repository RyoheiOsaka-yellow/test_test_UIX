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
    "tour": [
        {"title": "宇都宮駅の東西", "h": 15, "gps": {"on": False}, "pp": {"agents": False, "vol": False}, "cam": [0, 0, 2700, 180, 42],
         "text": "宇都宮駅の東西 4 km × 2.6 km を、PLATEAU の建物 約 2 万 3 千棟で再現しています。左が東武宇都宮駅とオリオン通り、中央が JR 宇都宮駅、右がブレックスアリーナ宇都宮です。"},
        {"title": "実測の来訪者（平日）", "h": 15, "gps": {"on": True, "tab": "map", "metric": "total", "scope": "core", "style": "col", "mode": "avg", "cls": 0, "hour": -1}, "pp": {"agents": False, "vol": False}, "cam": [0, -100, 2800, 180, 38],
         "text": "柱の高さは、250 m メッシュごとの平日 1 日の来訪者数です（位置情報データの集計）。JR 宇都宮駅が突出し、西口の大通り沿いとオリオン通りが続きます。"},
        {"title": "ブレックスの試合の日", "h": 19, "gps": {"on": True, "tab": "map", "metric": "total", "scope": "core", "style": "col", "mode": "date"}, "pp": {"agents": False, "vol": False}, "cam": [700, -100, 2300, 150, 34],
         "text": "ホームゲームの日の来訪者数です。右手のアリーナのメッシュが立ち上がります。日付のつまみを動かすと、試合の無い日との違いが分かります。"},
        {"title": "クラブごとの分析", "h": 19, "gps": {"on": True, "tab": "club", "combo": "brex@brex", "metric": "total", "scope": "core", "mode": "date"}, "pp": {"agents": False, "vol": False}, "cam": [1250, 100, 900, 200, 40],
         "text": "右の「クラブ」では、試合日とそれ以外の日を比べます。来訪者数、着いた時間帯、居住地、性別と年代、滞在時間、宿泊地を、会場ごとに見られます。公式の入場者数との対応も確認できます。"},
        {"title": "試合の日の周遊", "h": 19, "gps": {"on": True, "tab": "od", "combo": "brex@brex", "metric": "total", "scope": "core", "mode": "avg", "arcs": True}, "pp": {"agents": False, "vol": False}, "cam": [400, 0, 2400, 175, 46],
         "text": "弧は、試合日にアリーナと同じ日に訪れた場所です。行き先は JR 宇都宮駅と駅東口に集まり、西口の商店街まで足を延ばす人は多くありません。"},
        {"title": "西口商店街の周遊キャンペーン", "h": 19, "gps": {"on": True, "tab": "camp", "metric": "total", "scope": "core", "mode": "avg", "cls": 0}, "pp": {"agents": False, "vol": False}, "cam": [-900, -100, 1900, 200, 42],
         "text": "「施策」では、アリーナ来場者のうち西口エリアにも立ち寄った人の割合を、過去の試合ごとに出しています。キャンペーン実施日の効果を測る基準値になります。"},
        {"title": "ライトラインと沿線", "h": 8, "gps": {"on": True, "tab": "lrt", "metric": "total", "scope": "wide", "style": "heat", "mode": "avg", "cls": 0, "lrtBars": "wk"}, "pp": {"agents": False, "vol": False}, "cam": [6000, 0, 17000, 180, 52],
         "text": "黄色い線が宇都宮ライトレール（ライトライン）です。車両は公式の時刻表どおりの位置を走らせています。柱は停留場のまわりの来訪者数で、「LRT」では試合日の増減や公表の乗降客数とも見比べられます。"},
        {"title": "他県からの流入", "h": 12, "gps": {"on": True, "tab": "tour", "pv": {"mode": "in", "cls": 1, "month": -1, "pref": -1, "city": -1, "layer": "city", "arcs": True, "path": "arc"}}, "pp": {"agents": False, "vol": False}, "cam": [20000, -70000, 420000, 180, 42],
         "text": "視点を関東〜南東北まで引きます。弧は、どの都道府県から栃木県のどの市町へ人が来ているかで、太さが 1 日あたりの人数です。隣の都県は人数で塗り分け、県内の市町は来た人の数だけ高くなります。「観光」タブで、都道府県を押すと行き先を絞り込めます。"},
        {"title": "高速道路と鉄道の軸", "h": 12, "gps": {"on": True, "tab": "tour", "pv": {"mode": "in", "cls": 1, "month": -1, "pref": -1, "city": -1, "layer": "city", "arcs": True, "path": "axis"}}, "pp": {"agents": False, "vol": False}, "cam": [15000, -10000, 260000, 180, 40],
         "text": "同じ流入を、高速道路（橙）と鉄道（青）の主な路線に載せ直した推計です。市町ごとの車と鉄道の比で分け、出発地の側の入口から最寄りの IC・駅までを結んでいます。東北道と新幹線の軸に流れが集まり、北関東道と日光方面へ枝分かれする様子が分かります。実際に通った経路ではなく、目安として見てください。"},
        {"title": "観光地と導線", "h": 12, "gps": {"on": True, "tab": "tour", "pv": {"mode": "spot", "cls": 1, "spot": -1, "layer": "grid", "gf": 2, "arcs": True}}, "pp": {"agents": False, "vol": False}, "cam": [-12000, 18000, 190000, 180, 44],
         "text": "県内の主な観光地と駅です。ピンの高さは県外から来た人の数、線は同じ日のうちに 2 つの場所の間を移った件数です。日光・鬼怒川、那須、佐野・足利といったまとまりと、その間のつながりが見えます。ピンを押すと、月ごとの推移や着いた時間帯が出ます。"},
        {"title": "クラブを中心に見る", "h": 15, "gps": {"on": True, "tab": "tour", "pv": {"mode": "club", "combo": "brex@brex", "cz": "pref", "cmet": "g", "link": "same", "layer": "city", "arcs": True}}, "pp": {"agents": False, "vol": False}, "cam": [1300, 140, 150000, 180, 44],
         "text": "ブレックスアリーナ宇都宮を地図の中心に置きました。同心円は会場から 20・50・100・200 km、線は試合日に来た人の居住地（市外に住む人）です。緑の線は、試合のある日に会場と一緒に回られている観光地や駅。画面下のバーで、会場の建物から関東・全国まで、会場を中心にしたまま縮尺を行き来できます。"},
        {"title": "季節とイベントの比較", "h": 12, "gps": {"on": True, "tab": "tour", "pv": {"mode": "season", "layer": "city", "arcs": False}}, "pp": {"agents": False, "vol": False}, "cam": [-8000, 14000, 210000, 180, 46],
         "text": "期間を選ぶと、同じ曜日区分の平常時と比べて、どの市町・観光地にどれだけ人が増えたかを出します。柱の高さが期間中の人数、色が平常時との比（赤いほど増加）です。紅葉、大型連休、お盆などの期間をあらかじめ用意しています。"},
        {"title": "3 つの会場と広域", "h": 15, "gps": {"on": True, "tab": "map", "scope": "wide", "metric": "up:tochigisc@kanseki", "style": "col", "mode": "avg"}, "pp": {"agents": False, "vol": False}, "cam": [-1500, -2500, 24000, 180, 52],
         "text": "広域の表示です。栃木SC の試合日に増える場所を赤、減る場所を青で示しています。カンセキスタジアムとちぎ（南西）、グリーンスタジアム（東）、日環アリーナ栃木も同じように見られます。"},
        {"title": "駅から歩く人の動き（モデル）", "h": 18.25, "gps": {"on": False}, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14}, "cam": [200, -100, 1100, 200, 40],
         "text": "こちらは実測ではなく、駅の乗降人員（概数）から組み立てた歩行者のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。実測データでの較正は今後の課題です。"},
    ],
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
        "tour": [
            {"title": "栃木県総合運動公園", "h": 14, "gps": {"on": False}, "pp": {"agents": False, "vol": False}, "cam": [-100, -100, 1900, 180, 44], "text": "カンセキスタジアムとちぎ、日環アリーナ栃木、野球場、第 2 陸上競技場が集まる栃木県総合運動公園の周辺 2.6 km × 2.2 km です。左端が東武宇都宮線の西川田駅です。"},
            {"title": "栃木SC の試合の日", "h": 14, "gps": {"on": True, "tab": "map", "metric": "total", "scope": "core", "style": "col", "mode": "date", "combo": "tochigisc@kanseki"}, "pp": {"agents": False, "vol": False}, "cam": [-350, 100, 1300, 160, 38], "text": "栃木SC のホームゲームの日の来訪者数です。スタジアムのメッシュが立ち上がり、客席の点は入場者数に合わせて埋まります。"},
            {"title": "試合日とそれ以外の比較", "h": 14, "gps": {"on": True, "tab": "club", "combo": "tochigisc@kanseki", "metric": "total", "scope": "core", "mode": "date"}, "pp": {"agents": False, "vol": False}, "cam": [-400, 170, 700, 200, 42], "text": "「クラブ」では、試合日とそれ以外の日を比べます。車で来る人の割合、県外からの割合、着いた時間帯を会場ごとに確かめられます。"},
            {"title": "日環アリーナ（ブレックス）", "h": 15, "gps": {"on": True, "tab": "club", "combo": "brex@nikkan", "metric": "up:brex@nikkan", "scope": "core", "mode": "avg", "style": "heat"}, "pp": {"agents": False, "vol": False}, "cam": [400, -250, 900, 190, 42], "text": "宇都宮ブレックスは日環アリーナ栃木でも試合をします。赤いところが試合日に増える場所です。"},
            {"title": "県内のどこへ回ったか", "h": 14, "gps": {"on": True, "tab": "od", "combo": "tochigisc@kanseki", "metric": "total", "scope": "wide", "mode": "avg", "arcs": True}, "pp": {"agents": False, "vol": False}, "cam": [0, 0, 26000, 180, 55], "text": "「周遊」では、試合日に会場と同じ日に訪れた場所と、県内の市町ごとの人数、宿泊地を見られます。"},
            {"title": "駅から歩く人（モデル）", "h": 13.2, "gps": {"on": False}, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "tochigisc"}, "cam": [-700, 150, 800, 200, 40], "text": "こちらは実測ではなく、西川田駅から会場へ歩く人のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。"},
        ]})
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
        "tour": [
            {"title": "清原とグリーンスタジアム", "h": 14, "gps": {"on": False}, "pp": {"agents": False, "vol": False}, "cam": [0, -50, 1900, 180, 44], "text": "栃木県グリーンスタジアム（ホンダヒート・グリーンスタジアム）と清原工業団地の 2.6 km × 2.2 km です。黄色い線が宇都宮ライトレール（ライトライン）で、スタジアムの西に停留場があります。"},
            {"title": "試合の日の来訪者", "h": 14, "gps": {"on": True, "tab": "map", "metric": "total", "scope": "core", "style": "col", "mode": "date", "combo": "tochigisc@green"}, "pp": {"agents": False, "vol": False}, "cam": [-150, -50, 1200, 165, 38], "text": "グリーンスタジアムで試合のあった日の来訪者数です。栃木SC は年に数試合をここで開きます。"},
            {"title": "ライトラインと人流", "h": 14, "gps": {"on": True, "tab": "lrt", "metric": "total", "scope": "wide", "style": "heat", "mode": "avg", "cls": 2}, "pp": {"agents": False, "vol": False}, "cam": [-6000, 0, 17000, 180, 55], "text": "「LRT」では、ライトラインの 19 停留場ごとに、停留場のあるメッシュの来訪者数と、試合日の増減を並べて見られます。"},
            {"title": "ホンダヒートの移転に向けて", "h": 14, "gps": {"on": True, "tab": "club", "combo": "heat@green", "metric": "total", "scope": "core", "mode": "avg"}, "pp": {"agents": False, "vol": False}, "cam": [-130, -90, 650, 200, 44], "text": "栃木ホンダヒートの栃木開催は 2026 年 1 月からで、この期間のデータにはありません。同じ会場のイベント日を代わりに見て、基準をつくっています。"},
            {"title": "停留場から歩く人（モデル）", "h": 13.2, "gps": {"on": False}, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14, "event": "green"}, "cam": [-300, -130, 600, 200, 40], "text": "こちらは実測ではなく、停留場から会場へ歩く人のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。"},
        ]})
    site["catalog"] = site["catalog"]
# ライトライン (宇都宮ライトレール) の線形と停留場を、このエリアの原点からの m に直す。出典は data/utsunomiya/lrt.json (OpenStreetMap)
_lf = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "lrt.json")
if os.path.exists(_lf):
    _L = json.load(open(_lf)); site["lrt"] = {"length": _L["length"], "line": [list(loc(la, lo)) for la, lo in _L["line"]], "stops": [{"n": q["n"], "m": q["m"], "x": loc(q["lat"], q["lon"])[0], "y": loc(q["lat"], q["lon"])[1], "lat": q["lat"], "lon": q["lon"], **({"tc": True} if q.get("tc") else {}), **({"src": q["src"]} if q.get("src") else {})} for q in _L["stops"]]}
# 3D モデルに付ける名前のラベル (PLATEAU と OSM に名前が無い施設)
site["labels"] = [{"n": m["n"], "p": [m["x"], m["y"]], "h": 46 if m["kind"] != "arena" else 34, "kind": "bldg"} for m in site["venueModels"] if AREA != "utsunomiya"]
fn = os.path.join(sitecfg.DATA_DIR, "site.json"); json.dump(site, open(fn, "w"), ensure_ascii=False, indent=1); print(fn, [(s["n"], s["x"], s["y"]) for s in site["stations"]][:3], "venues", [(m["id"], m["x"], m["y"]) for m in site["venueModels"]], "fields", len((V3 or {}).get("fields", [])))
