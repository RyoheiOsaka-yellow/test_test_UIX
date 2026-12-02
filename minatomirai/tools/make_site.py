#!/usr/bin/env python3
"""宇都宮 (栃木) 版のアプリ側の設定 data/utsunomiya/site.json を作る。駅・停留場やエリアの位置を、原点からの m に直して入れる。"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("MM_SITE", "utsunomiya")
import sitecfg
from pyproj import Transformer
T = Transformer.from_crs("EPSG:6668", "EPSG:6677", always_xy=True); GN = sitecfg.origin()
def loc(lat, lon):
    x, y = T.transform(lon, lat); return round(x - GN[0], 1), round(y - GN[1], 1)

# 駅・停留場 (人流モデル用)。1 日の乗降人員は概数で、公表値との照合は未了 (assumed = 画面に「仮」と出す)
ST = [("jr", "JR 宇都宮駅", 36.5590, 139.8985, 66000, "JR 東日本の乗車人員 約 3.3 万人/日 × 2（概数・要確認）"),
      ("tobu", "東武宇都宮駅", 36.5587, 139.8776, 8000, "乗降 約 8 千人/日（概数・要確認）"),
      ("lrt_e", "LRT 宇都宮駅東口", 36.55904, 139.89947, 9000, "ライトライン 停留場別の利用は概数（要確認）"),
      ("lrt_h", "LRT 東宿郷", 36.55825, 139.90407, 1500, "同上"), ("lrt_k", "LRT 駅東公園前", 36.55795, 139.90814, 1800, "同上"), ("lrt_m", "LRT 峰", 36.55752, 139.91627, 1800, "同上")]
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
    "stations": [{"id": i, "n": n, "st": n, "x": loc(la, lo)[0], "y": loc(la, lo)[1], "daily": d, "src": s, "assumed": True} for i, n, la, lo, d, s in ST],
    "events": {"brex": {"n": "宇都宮ブレックス ホームゲーム（約 4,500 人・19:05 開始）", "match": "ブレックスアリーナ|宇都宮市体育館", "people": 4500, "arrive": [16.5, 18.2, 19.1], "leave": [20.9, 21.2, 22.0]}},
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
        {"title": "3 つの会場と広域", "h": 15, "gps": {"on": True, "tab": "map", "scope": "wide", "metric": "up:tochigisc@kanseki", "style": "col", "mode": "avg"}, "pp": {"agents": False, "vol": False}, "cam": [-1500, -2500, 24000, 180, 52],
         "text": "広域の表示です。栃木SC の試合日に増える場所を赤、減る場所を青で示しています。カンセキスタジアムとちぎ（南西）、グリーンスタジアム（東）、日環アリーナ栃木も同じように見られます。"},
        {"title": "駅から歩く人の動き（モデル）", "h": 18.25, "gps": {"on": False}, "pp": {"agents": True, "vol": True, "look": "trails", "accel": 14}, "cam": [200, -100, 1100, 200, 40],
         "text": "こちらは実測ではなく、駅の乗降人員（概数）から組み立てた歩行者のモデルです。{時刻} 現在、約 {歩行者数} 人が歩いている想定です。実測データでの較正は今後の課題です。"},
    ],
    "useLabel": "用途（PLATEAU の建物用途）", "useNote": "PLATEAU（宇都宮市 2023 年度）の建物用途。ホテルや集客施設などは OpenStreetMap のタグで補っています。",
    "catalog": [
        {"s": "use", "n": "位置情報（GPS）にもとづく人流データ 2024〜2025 年", "by": "ご提供データ（栃木県・250 m メッシュ）", "g": "250 m メッシュ・日別・時間帯別。性別、年代、居住地、交通手段、滞在時間、宿泊、メッシュ間の周遊", "u": "実測の来訪者数、3 会場の試合日の分析、周遊、キャンペーンの基準値。アプリには集計値だけを入れている"},
        {"s": "use", "n": "3D都市モデル（Project PLATEAU）宇都宮市 2023 年度", "by": "国土交通省 都市局", "g": "建物 LOD1/LOD2・道路・建物用途", "u": "建物と道路の形、建物の用途"},
        {"s": "use", "n": "OpenStreetMap", "by": "OpenStreetMap contributors", "g": "道路・鉄道・LRT・店舗・駐車場・信号", "u": "歩行者ネットワーク、車線、店舗、駐車場、バス停"},
        {"s": "use", "n": "地理院タイル（標高 DEM5A/DEM10B・全国最新写真）", "by": "国土地理院", "g": "5〜10 m・写真", "u": "地形、リアル表示の地表"},
        {"s": "use", "n": "3 クラブのホームゲーム日程・入場者数", "by": "各リーグ・クラブの公開情報", "g": "試合ごと", "u": "試合日とそれ以外の日の比較"},
        {"s": "ref", "n": "宇都宮駅西口商店街 周遊キャンペーンの実施について", "by": "栃木県 記者発表（2026-11-27）", "g": "実施日・対象・内容", "u": "キャンペーン分析の対象日と対象エリア"},
        {"s": "can", "n": "国勢調査・経済センサスのメッシュ統計（e-Stat 統計GIS）", "by": "総務省統計局ほか", "g": "250 m・500 m", "u": "未取り込み。夜間人口や従業者数との比較に使える"},
        {"s": "can", "n": "駅別乗降客数（国土数値情報 S12）・ライトラインの利用者数", "by": "国土交通省・宇都宮市", "g": "駅・停留場", "u": "未照合。いまの人流モデルの駅の人数は概数（仮）"},
    ],
}
fn = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "site.json"); json.dump(site, open(fn, "w"), ensure_ascii=False, indent=1); print(fn, [(s["n"], s["x"], s["y"]) for s in site["stations"]][:3])
