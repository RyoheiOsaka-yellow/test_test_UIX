"""対象地区の設定。環境変数 MM_SITE で切り替える (既定は minatomirai)。
データ生成のスクリプト (fetch_plateau / fetch_osm / build_data / make_ground など) が共通で読む。"""
import os

SITES = {
    "minatomirai": {
        "title": "みなとみらい", "lon0": 139.6318, "lat0": 35.4578, "gn": (-18292.7, -60134.6), "box": (-1300, -1350, 1500, 1200),
        "work": "/tmp/mm", "data": "data", "pack": "minatomirai.pack",
        "bbox": (139.616, 35.445, 139.650, 35.470),
        "plateau": {"tilesets": {"nishi_lod3": "14103_bldg_lod3_no_texture", "naka_lod3": "14104_bldg_lod3_no_texture", "brid_lod2": "14100_brid_lod2", "brid_lod3": "14100_brid_lod3"}, "mvt": "14100_tran_lod1"},
        "bldg_dec": ["dec_lod3.json"], "brid_dec": ["dec_brid2.json", "dec_brid3.json"],
        "credit": "3D都市モデル (Project PLATEAU) 横浜市 (2024年度) / 国土交通省",
    },
    # 宇都宮駅の東西: 東武宇都宮駅・オリオン通り 〜 JR 宇都宮駅 〜 ブレックスアリーナ宇都宮 (4.0 × 2.6 km)
    "utsunomiya": {
        "title": "宇都宮", "lon0": 139.8965, "lat0": 36.5600, "gn": None, "box": (-2000, -1300, 2000, 1300),
        "work": "/tmp/tg/city", "data": "data/utsunomiya", "pack": "city.pack", "zbase": 100.0, "ground_res": 1.8,
        "bbox": (139.8735, 36.5478, 139.9195, 36.5722),
        "plateau": {"tilesets": {"bldg_lod2": "09201_bldg_lod2_no_texture"}, "mvt": "09201_tran_lod1"},
        "bldg_dec": ["dec_lod2.json"], "brid_dec": [],   # LOD2 の配信には LOD2 が無い建物の LOD1 も入っている。橋梁モデルは無い
        "credit": "3D都市モデル (Project PLATEAU) 宇都宮市 (2023年度) / 国土交通省",
        "landmarks": [("ブレックスアリーナ宇都宮", r"宇都宮市体育館|ブレックスアリーナ"), ("JR 宇都宮駅", r"^宇都宮駅$"), ("東武宇都宮駅", r"東武宇都宮"), ("宇都宮二荒山神社", r"二荒山神社"), ("栃木県庁", r"^栃木県庁"),
                      ("宇都宮市役所", r"^宇都宮市役所"), ("オリオン通り", r"オリオン通り"), ("宇都宮城址公園", r"宇都宮城"), ("ライトキューブ宇都宮", r"ライトキューブ"), ("宇都宮 PARCO 跡", r"パルコ|PARCO"),
                      ("東武宇都宮百貨店", r"東武宇都宮百貨店|東武百貨店"), ("二荒山神社前 バンバ広場", r"バンバ"), ("カトリック松が峰教会", r"松が峰教会"), ("駅東公園", r"^駅東公園$"), ("ウツノミヤテラス", r"ウツノミヤテラス|Utsunomiya Terrace")],
    },
    # カンセキスタジアムとちぎ・日環アリーナ栃木の周辺 (栃木県総合運動公園、東武 西川田駅)。2.6 × 2.2 km
    "kanseki": {
        "title": "カンセキスタジアム周辺", "lon0": 139.8620, "lat0": 36.5135, "gn": None, "box": (-1300, -1100, 1300, 1100),
        "work": "/tmp/tg/kanseki", "data": "data/kanseki", "pack": "city.pack", "zbase": 80.0, "ground_res": 1.6,
        "bbox": (139.8470, 36.5030, 139.8770, 36.5240),
        "plateau": {"tilesets": {"bldg_lod2": "09201_bldg_lod2_no_texture"}, "mvt": "09201_tran_lod1"},
        "bldg_dec": ["dec_lod2.json"], "brid_dec": [],
        "credit": "3D都市モデル (Project PLATEAU) 宇都宮市 (2023年度) / 国土交通省",
        "walk_roads": ("residential", "unclassified", "tertiary", "secondary"),   # 西川田駅から公園までは歩道が OSM に無いので、生活道路と県道も歩く道に入れる
        "drop_in": ["カンセキスタジアム"], "landmarks": [("カンセキスタジアムとちぎ", r"カンセキスタジアム|総合運動公園陸上競技場|栃木県総合運動公園"), ("日環アリーナ栃木", r"日環アリーナ|東エリア"), ("西川田駅", r"^西川田駅$"), ("とちぎスポーツ医科学センター", r"スポーツ医科学")],
    },
    # 栃木県グリーンスタジアム (ホンダヒート・グリーンスタジアム) の周辺 (清原工業団地、ライトラインの停留場)。2.6 × 2.2 km
    "green": {
        "title": "グリーンスタジアム周辺", "lon0": 139.9880, "lat0": 36.5575, "gn": None, "box": (-1300, -1100, 1300, 1100),
        "work": "/tmp/tg/green", "data": "data/green", "pack": "city.pack", "zbase": 100.0, "ground_res": 1.6,
        "bbox": (139.9730, 36.5470, 140.0030, 36.5680),
        "plateau": {"tilesets": {"bldg_lod2": "09201_bldg_lod2_no_texture"}, "mvt": "09201_tran_lod1"},
        "bldg_dec": ["dec_lod2.json"], "brid_dec": [],
        "credit": "3D都市モデル (Project PLATEAU) 宇都宮市 (2023年度) / 国土交通省",
        "drop_in": ["グリーンスタジアム"], "landmarks": [("栃木県グリーンスタジアム", r"グリーンスタジアム"), ("清原球場", r"清原球場|宇都宮清原球場"), ("清原体育館", r"清原体育館"), ("清原工業団地管理センター", r"管理センター")],
    },
}
NAME = os.environ.get("MM_SITE", "minatomirai")
SITE = SITES[NAME]
WORK = os.environ.get("MM_WORK", SITE["work"])
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA_DIR = os.path.join(ROOT, SITE["data"])

def origin():
    """原点の平面直角座標 (EPSG:6677, IX 系)。栃木県も神奈川県と同じ IX 系"""
    if SITE["gn"]: return SITE["gn"]
    from pyproj import Transformer
    x, y = Transformer.from_crs("EPSG:6668", "EPSG:6677", always_xy=True).transform(SITE["lon0"], SITE["lat0"])
    return (round(x, 1), round(y, 1))
