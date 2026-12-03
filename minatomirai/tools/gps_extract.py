#!/usr/bin/env python3
"""
位置情報 (GPS) の人流データ (栃木県・250 m メッシュ・2024〜2025 年) を月ごとに読み、分析に使う範囲だけを中間ファイルにまとめる。
  入力: $TG_DRIVE/<種類>/tochigi_<YYYYMM>_<種類>.csv.gz   (spot_visitors / spot_visitors_h / spot_circulation)
  出力: $TG_AGG/<YYYYMM>.pkl
生データは契約にもとづく提供データなので、リポジトリには入れない。ここで作る中間ファイルも作業用で、リポジトリに入れるのは
tools/gps_aggregate.py が作る集計値 (data/utsunomiya/gps.json) だけ。

集計の範囲:
  広域 (ROI)   : 宇都宮市とその周辺 (北緯 36.44〜36.67、東経 139.77〜140.06) の 250 m メッシュ
  中心部 (core): 3D で街を描く 3 エリア (宇都宮駅の東西、カンセキスタジアム周辺、グリーンスタジアム周辺) のメッシュ。時間帯別も持つ
  会場 (venue) : 4 会場それぞれの中心メッシュとその周り 8 メッシュ。居住地・属性・周遊先も持つ
使い方: gps_extract.py 202412 [202501 ...]   (引数なしは全 24 か月を並列で処理)
"""
import collections, csv, gzip, os, pickle, re, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshutil import encode250, center250

DRIVE = os.environ.get("TG_DRIVE", "/tmp/tg/drive"); AGG = os.environ.get("TG_AGG", "/tmp/tg/agg")
ROI = (36.44, 139.77, 36.67, 140.06)
# 3D で街を描く 3 つのエリア (tools/sitecfg.py の bbox と同じ)。この中のメッシュは時間帯別も持つ
CORES = {"utsunomiya": (36.5478, 139.8735, 36.5722, 139.9195), "kanseki": (36.5030, 139.8470, 36.5240, 139.8770), "green": (36.5470, 139.9730, 36.5680, 140.0030)}
VENUES = {"brex": (36.561266, 139.911156), "kanseki": (36.514987, 139.857458), "green": (36.55672, 139.9865), "nikkan": (36.51146, 139.86719)}   # nikkan = 日環アリーナ栃木 (ブレックスの第 2 会場。試合日の山が出るメッシュの中心)
DY, DX = 1 / 480, 1 / 320
def cluster(lat, lon): return [encode250(lat + j * DY, lon + i * DX) for j in (-1, 0, 1) for i in (-1, 0, 1)]
VMESH = {}                                                                 # メッシュ → 会場 (重なるメッシュは中心が近い方)
for _v, _p in VENUES.items():
    for _m in cluster(*_p):
        _c = center250(_m); _d = (_c[0] - _p[0]) ** 2 + (_c[1] - _p[1]) ** 2; _o = VMESH.get(str(_m))
        if _o is None or _d < _o[1]: VMESH[str(_m)] = (_v, _d)
VMESH = {k: v[0] for k, v in VMESH.items()}
MODES = {"CAR": 1, "TRAIN": 2, "WALK": 3}; AGES = {"10": 14, "20": 15, "30": 16, "40": 17, "50": 18, "60": 19, "70": 20}
NF = 24   # 0 計, 1 車, 2 鉄道, 3 徒歩, 4 手段不明, 5 宇都宮市内, 6 県内他市町, 7 県外, 8〜11 stay_flag 0〜3, 12 女, 13 男, 14〜21 年代 (10〜70, 不明), 22 滞在分×人数, 23 宿泊費×人数
STAY_BINS = (30, 60, 120, 180, 240, 360)
_where = {}
def where(code):
    """0 = 範囲外, 1 = 広域, 2 = 中心部"""
    w = _where.get(code)
    if w is None:
        try: lat, lon = center250(code)
        except Exception: lat = lon = 0
        w = 0 if not (ROI[0] <= lat <= ROI[2] and ROI[1] <= lon <= ROI[3]) else 2 if any(c[0] <= lat <= c[2] and c[1] <= lon <= c[3] for c in CORES.values()) else 1
        _where[code] = w
    return w

def run(ym):
    t0 = time.time(); out = {"ym": ym}
    f = lambda kind: os.path.join(DRIVE, kind, f"tochigi_{ym}_{kind}.csv.gz")
    # ---- 来訪者 (日別) ----
    sv = collections.defaultdict(lambda: np.zeros(NF, np.float64)); org = collections.defaultdict(collections.Counter); lodg = collections.defaultdict(collections.Counter)
    demo = collections.defaultdict(lambda: np.zeros((2, 8), np.float64)); stayh = collections.defaultdict(lambda: np.zeros(len(STAY_BINS) + 1, np.float64))
    with gzip.open(f("spot_visitors"), "rt", encoding="utf-8", newline="") as fh:
        rd = csv.reader(fh); h = next(rd); ix = {k: i for i, k in enumerate(h)}
        iS, iD, iG, iA, iHC, iHP, iM, iF, iW, iT, iE, iLC = (ix[k] for k in ("d_spot_id", "d_arrive_date", "gender", "age_group", "home_city", "home_pref_name", "mode", "stay_flag", "countw", "d_stay_time", "lodging_expenditure", "lodging_city"))
        for r in rd:
            s = r[iS]
            if not where(s): continue
            try: w = float(r[iW])
            except ValueError: continue   # 人数が空の行は飛ばす
            day = int(r[iD][8:10]); v = sv[(day, s)]; v[0] += w; v[MODES.get(r[iM], 4)] += w
            hc = r[iHC]; v[5 if hc == "09201" else 6 if r[iHP] == "栃木県" else 7] += w
            fl = r[iF]; v[8 + (int(fl) if fl in "0123" and fl else 0)] += w
            g = r[iG]; v[12 if g == "F" else 13 if g == "M" else 21] += 0 if g not in "FM" else w
            v[AGES.get(r[iA], 21)] += w
            try: st = float(r[iT] or 0)
            except ValueError: st = 0.0
            v[22] += st   # d_stay_time と lodging_expenditure は、その行の人数 (countw) ぶんを合計した値。1 人あたりは countw で割る (会場の試合日の滞在時間と、1 人あたりの宿泊費が自然な水準になることで確かめた)
            if fl == "1":
                try: v[23] += float(r[iE] or 0)
                except ValueError: pass
            ven = VMESH.get(s)
            if ven:
                k = (day, s); org[k][hc] += w
                if fl == "1": lodg[k][r[iLC]] += w
                if g in "FM" and g: demo[k][0 if g == "F" else 1, AGES.get(r[iA], 21) - 14] += w
                b = 0
                while b < len(STAY_BINS) and st / max(w, 1e-9) >= STAY_BINS[b]: b += 1   # 1 人あたりの分
                stayh[k][b] += w
    out["sv"] = {k: v.astype(np.float32) for k, v in sv.items()}; out["org"] = dict(org); out["lodg"] = dict(lodg); out["demo"] = dict(demo); out["stayh"] = dict(stayh)
    # ---- 来訪者 (時間帯別): 中心部と会場 ----
    svh = collections.defaultdict(lambda: np.zeros((2, 24), np.float32))   # [計, 県外]
    with gzip.open(f("spot_visitors_h"), "rt", encoding="utf-8", newline="") as fh:
        rd = csv.reader(fh); h = next(rd); ix = {k: i for i, k in enumerate(h)}
        iS, iD, iH, iHP, iW = (ix[k] for k in ("d_spot_id", "d_arrive_date", "d_arrive_hour", "home_pref_name", "countw"))
        for r in rd:
            s = r[iS]
            if where(s) != 2 and s not in VMESH: continue
            try: w = float(r[iW]); hr = int(r[iH][:2]) % 24
            except ValueError: continue
            a = svh[(int(r[iD][8:10]), s)]; a[0, hr] += w
            if r[iHP] != "栃木県": a[1, hr] += w
    out["svh"] = dict(svh)
    # ---- 周遊 (会場のメッシュを含む組み合わせ) ----
    od = collections.defaultdict(lambda: collections.defaultdict(lambda: np.zeros(2, np.float32)))   # (日, 会場メッシュ, 向き) → 相手メッシュ → [同日, 前後日]
    pat = re.compile("|".join(VMESH)); n = 0
    with gzip.open(f("spot_circulation"), "rt", encoding="utf-8", newline="") as fh:
        h = fh.readline().rstrip("\n").split(","); ix = {k: i for i, k in enumerate(h)}
        iO, iDS, iD, iP, iSD = (ix[k] for k in ("o_spot_id", "d_spot_id", "d_arrive_date", "pre_post_countw", "same_day_countw"))
        for line in fh:
            if not pat.search(line): continue
            c = line.rstrip("\n").split(","); o = c[iO]; d = c[iDS]; day = int(c[iD][8:10]); n += 1
            try: sd = float(c[iSD] or 0); pp = float(c[iP] or 0)
            except ValueError: continue   # 名称にカンマを含む行など
            if o in VMESH: a = od[(day, o, 0)][d]; a[0] += sd; a[1] += pp     # 会場 → 相手
            if d in VMESH: a = od[(day, d, 1)][o]; a[0] += sd; a[1] += pp     # 相手 → 会場
    out["od"] = {k: dict(v) for k, v in od.items()}
    pickle.dump(out, open(os.path.join(AGG, ym + ".pkl"), "wb"), protocol=4)
    return f"{ym}: sv {len(out['sv'])} svh {len(out['svh'])} od keys {len(out['od'])} ({n} rows) {time.time() - t0:.0f}s"

if __name__ == "__main__":
    os.makedirs(AGG, exist_ok=True)
    yms = sys.argv[1:] or [f"{y}{m:02d}" for y in (2024, 2025) for m in range(1, 13)]
    if len(yms) == 1: print(run(yms[0]))
    else:
        import multiprocessing as mp
        with mp.Pool(min(len(yms), max(1, (os.cpu_count() or 2) - 1))) as pool:
            for msg in pool.imap_unordered(run, yms): print(msg, flush=True)
