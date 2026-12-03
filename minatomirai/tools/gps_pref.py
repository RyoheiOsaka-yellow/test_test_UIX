#!/usr/bin/env python3
"""
位置情報 (GPS) の人流データのうち、県・市町の単位のもの (他県からの流入、市町の間の周遊) と、県全域の 1 km メッシュ・観光地ごとの集計を作る。
  入力: $TG_DRIVE/<種類>/tochigi_<YYYYMM>_<種類>.csv.gz
        pref_visitors / city_visitors / city_visitors_h / city_circulation / spot_visitors / spot_visitors_h / spot_circulation
        data/utsunomiya/tourism.json (観光地と玄関口の一覧。公開情報から作ったもの)
  中間: $TG_AGG/pref/<YYYYMM>.pkl (県・市町・1 km メッシュ)、<YYYYMM>_s.pkl (観光地)
  出力: data/utsunomiya/gps_pref.json   (提供データの集計値なので、リポジトリには入れない)
使い方:
  gps_pref.py extract [YYYYMM ...]    県・市町・1 km メッシュの中間ファイル
  gps_pref.py spots   [YYYYMM ...]    観光地の中間ファイル (周遊の全行を読むので時間がかかる)
  gps_pref.py venues  [YYYYMM ...]    会場と観光地の間の周遊 (試合のある日 / 無い日)
  gps_pref.py aggregate               gps_pref.json を書き出す
読み方の注意:
  ・県の単位の来訪者には栃木県に住む人も入っている (県内 / 県外 を分けて持つ)。市町の単位の来訪者は、その市町に住む人をほぼ含まない
  ・市町の間の周遊には、行き先・出発地の市町に住む人はほぼ入っていない (データで確認)。向き (どちらが先か) は分からないものとして、両方向を足して扱う
  ・交通手段はメッシュの単位のデータにだけ付いている
"""
import base64, collections, csv, datetime, gzip, json, math, os, pickle, re, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshutil import encode250, center250
from gps_aggregate import HOL

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DRIVE = os.environ.get("TG_DRIVE", "/tmp/tg/drive"); AGG = os.path.join(os.environ.get("TG_AGG", "/tmp/tg/agg"), "pref")
OUT = os.path.join(ROOT, "data", "utsunomiya", "gps_pref.json"); TOUR = os.path.join(ROOT, "data", "utsunomiya", "tourism.json")
ALL_YM = [f"{y}{m:02d}" for y in (2024, 2025) for m in range(1, 13)]
def have(): return [ym for ym in ALL_YM if os.path.exists(os.path.join(DRIVE, "pref_visitors", f"tochigi_{ym}_pref_visitors.csv.gz"))]
def path(kind, ym): return os.path.join(DRIVE, kind, f"tochigi_{ym}_{kind}.csv.gz")
def day_cls(iso):
    d = datetime.date.fromisoformat(iso); return 2 if (d.weekday() == 6 or iso in HOL) else 1 if d.weekday() == 5 else 0
def rows(kind, ym, cols):
    with gzip.open(path(kind, ym), "rt", encoding="utf-8", newline="") as fh:
        rd = csv.reader(fh); h = next(rd); ix = [h.index(c) for c in cols]; n = max(ix)
        for r in rd:
            if len(r) > n: yield [r[i] for i in ix]
def num(s):
    try: return float(s or 0)
    except ValueError: return 0.0
AGE = {"10": 0, "20": 1, "30": 2, "40": 3, "50": 4, "60": 5, "70": 6}
TOCHIGI = "栃木県"

# ---------------------------------------------------------------- 県・市町・1 km メッシュ
def extract(ym):
    t0 = time.time(); out = {"ym": ym}; clsOf = {}
    def cl(d):
        c = clsOf.get(d)
        if c is None: c = clsOf[d] = day_cls(d)
        return c
    # ---- 県に来た人 (居住地の都道府県ごと・日ごと) ----
    pd = collections.defaultdict(lambda: np.zeros(4)); demo = np.zeros((2, 2, 8)); plodg = collections.Counter(); phome = collections.defaultdict(lambda: np.zeros(3))
    for d, hp, hc, g, a, fl, lc, w, st, ex in rows("pref_visitors", ym, ("d_arrive_date", "home_pref_name", "home_city", "gender", "age_group", "stay_flag", "lodging_city", "countw", "d_stay_time", "lodging_expenditure")):
        w = num(w)
        if not w: continue
        v = pd[(int(d[8:10]), hp)]; v[0] += w; v[2] += num(st)   # d_stay_time と lodging_expenditure は、その行の人数 (countw) ぶんを合計した値。1 人あたりは countw で割る (会場の試合日の滞在時間と、1 人あたりの宿泊費が自然な水準になることで確かめた)
        if fl == "1": v[1] += w; v[3] += num(ex)
        o = 0 if hp == TOCHIGI else 1
        if g in ("F", "M"): demo[o, 0 if g == "F" else 1, AGE.get(a, 7)] += w
        if o:
            phome[hc][cl(d)] += w
            if fl == "1": plodg[lc] += w
    out["pd"] = dict(pd); out["demo"] = demo; out["plodg"] = plodg; out["phome"] = dict(phome)
    # ---- 市町に来た人 ----
    cd = collections.defaultdict(lambda: np.zeros(4)); cp = collections.defaultdict(lambda: np.zeros(3)); ch = collections.defaultdict(lambda: np.zeros(3)); clodg = collections.defaultdict(collections.Counter); names = {}
    for dc, dn, d, hp, hc, fl, lc, w, st in rows("city_visitors", ym, ("d_city", "d_city_name", "d_arrive_date", "home_pref_name", "home_city", "stay_flag", "lodging_city", "countw", "d_stay_time")):
        w = num(w)
        if not w: continue
        names[dc] = dn; o = hp != TOCHIGI; c = cl(d); v = cd[(int(d[8:10]), dc)]; v[0] += w
        if o:
            v[1] += w; v[3] += num(st)
            if fl == "1": v[2] += w; clodg[dc][lc] += w
        cp[(dc, hp)][c] += w; ch[(dc, hc)][c] += w
    out["cd"] = dict(cd); out["cp"] = dict(cp); out["ch"] = dict(ch); out["clodg"] = dict(clodg); out["names"] = names
    # ---- 市町に着いた時間帯 ----
    chh = collections.defaultdict(lambda: np.zeros((3, 2, 24)))
    for dc, d, h, hp, w in rows("city_visitors_h", ym, ("d_city", "d_arrive_date", "d_arrive_hour", "home_pref_name", "countw")):
        w = num(w)
        if not w or not h[:2].isdigit(): continue
        chh[dc][cl(d), 0 if hp == TOCHIGI else 1, int(h[:2]) % 24] += w
    out["chh"] = dict(chh)
    # ---- 市町の間の周遊 ----
    cc = collections.defaultdict(lambda: np.zeros((3, 2, 2))); home_od = np.zeros(2)   # (出発の市町, 行き先) → [曜日区分, 県内/県外に住む人, 同日/前後日]。行き先が県外なら都道府県名でまとめる
    for oc, op, dc, dp, d, hc, hp, pp, sd in rows("city_circulation", ym, ("o_city", "o_pref_name", "d_city", "d_pref_name", "d_arrive_date", "home_city", "home_pref_name", "pre_post_countw", "same_day_countw")):
        sd = num(sd); pp = num(pp)
        if not (sd or pp): continue
        home_od[0] += sd; home_od[1] += sd if hc in (oc, dc) else 0
        if op == TOCHIGI: k = (oc, dc if dp == TOCHIGI else "P:" + dp)
        elif dp == TOCHIGI: k = (dc, "P:" + op)
        else: continue
        a = cc[k][cl(d), 0 if hp == TOCHIGI else 1]; a[0] += sd; a[1] += pp
    out["cc"] = dict(cc); out["home_od"] = home_od
    # ---- 県全域の 1 km メッシュ (250 m メッシュをまとめる) ----
    grid = collections.defaultdict(lambda: np.zeros((3, 5)))   # [曜日区分, (計, 県外, 県外・車, 県外・鉄道, 県外・宿泊)]
    for s, d, hp, m, fl, w in rows("spot_visitors", ym, ("d_spot_id", "d_arrive_date", "home_pref_name", "mode", "stay_flag", "countw")):
        w = num(w)
        if not w or len(s) != 10: continue
        v = grid[s[:8]][cl(d)]; v[0] += w
        if hp != TOCHIGI:
            v[1] += w
            if m == "CAR": v[2] += w
            elif m == "TRAIN": v[3] += w
            if fl == "1": v[4] += w
    out["grid"] = {k: v.astype(np.float32) for k, v in grid.items()}; out["ndays"] = np.bincount([cl(d) for d in clsOf if d[:7] == f"{ym[:4]}-{ym[4:]}"], minlength=3)
    os.makedirs(AGG, exist_ok=True); pickle.dump(out, open(os.path.join(AGG, ym + ".pkl"), "wb"), protocol=4)
    return f"{ym}: pd {len(pd)} cd {len(cd)} cc {len(cc)} grid {len(grid)} home-in-od {home_od[1] / max(1, home_od[0]):.4f} {time.time() - t0:.0f}s"

# ---------------------------------------------------------------- 観光地
def load_spots():
    t = json.load(open(TOUR, encoding="utf-8")); gws = {g["n"] for g in t.get("gateways", [])}; sp = [dict(s, gw=1 if s["n"] in gws or s["n"].endswith("駅") else 0) for s in t["spots"] if s.get("lat")]
    sp += [dict(s, gw=1, city=s.get("city", "")) for s in t.get("gateways", []) if s.get("lat") and s.get("kind") != "IC" and s["n"] not in {q["n"] for q in sp}]   # 駅 (玄関口) も観光地と同じように集計する。IC は滞在する場所ではないので入れない
    DY, DX = 1 / 480, 1 / 320; mesh = {}
    for i, s in enumerate(sp):   # 中心のメッシュとその周り 8 メッシュ。重なるメッシュは中心が近い方
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                m = str(encode250(s["lat"] + j * DY, s["lon"] + k * DX)); c = center250(int(m)); d = (c[0] - s["lat"]) ** 2 + (c[1] - s["lon"]) ** 2
                if m not in mesh or d < mesh[m][1]: mesh[m] = (i, d)
    return sp, {m: v[0] for m, v in mesh.items()}

def spots(ym):
    t0 = time.time(); sp, MS = load_spots(); out = {"ym": ym, "names": [s["n"] for s in sp]}; clsOf = {}
    def cl(d):
        c = clsOf.get(d)
        if c is None: c = clsOf[d] = day_cls(d)
        return c
    sd = collections.defaultdict(lambda: np.zeros(6)); shome = collections.defaultdict(collections.Counter)
    for s, d, hp, m, fl, w, st in rows("spot_visitors", ym, ("d_spot_id", "d_arrive_date", "home_pref_name", "mode", "stay_flag", "countw", "d_stay_time")):
        i = MS.get(s)
        if i is None: continue
        w = num(w); v = sd[(int(d[8:10]), i)]; v[0] += w
        if hp != TOCHIGI:
            v[1] += w; v[5] += num(st); shome[i][hp] += w
            if m == "CAR": v[2] += w
            elif m == "TRAIN": v[3] += w
            if fl == "1": v[4] += w
    out["sd"] = dict(sd); out["shome"] = dict(shome)
    sh = collections.defaultdict(lambda: np.zeros((3, 2, 24)))
    for s, d, h, hp, w in rows("spot_visitors_h", ym, ("d_spot_id", "d_arrive_date", "d_arrive_hour", "home_pref_name", "countw")):
        i = MS.get(s)
        if i is None or not h[:2].isdigit(): continue
        sh[i][cl(d), 0 if hp == TOCHIGI else 1, int(h[:2]) % 24] += num(w)
    out["sh"] = dict(sh)
    # 周遊: 両方が観光地のメッシュの行だけ
    od = collections.defaultdict(lambda: np.zeros((3, 2, 2))); n = 0
    with gzip.open(path("spot_circulation", ym), "rt", encoding="utf-8", newline="") as fh:
        h = fh.readline().rstrip("\n").split(","); ix = {k: i for i, k in enumerate(h)}
        iO, iDS, iD, iHP, iP, iSD = (ix[k] for k in ("o_spot_id", "d_spot_id", "d_arrive_date", "home_pref_name", "pre_post_countw", "same_day_countw")); nmax = max(iO, iDS, iD, iHP, iP, iSD)
        for line in fh:
            c = line.split(",")
            if len(c) <= nmax: continue
            a = MS.get(c[iO])
            if a is None: continue
            b = MS.get(c[iDS])
            if b is None or a == b: continue
            v = od[(a, b)][cl(c[iD]), 0 if c[iHP] == TOCHIGI else 1]; v[0] += num(c[iSD].strip()); v[1] += num(c[iP]); n += 1
    out["od"] = dict(od)
    os.makedirs(AGG, exist_ok=True); pickle.dump(out, open(os.path.join(AGG, ym + "_s.pkl"), "wb"), protocol=4)
    return f"{ym}: spots {len(sp)} sd {len(sd)} od pairs {len(od)} ({n} rows) {time.time() - t0:.0f}s"

def load_venues():
    """会場ごとの (メッシュの集合, 試合のある日の集合)。会場のメッシュは gps_aggregate.py が決めたもの (中心と周りのメッシュ) を gps.json から読む"""
    g = json.load(open(os.path.join(ROOT, "data", "utsunomiya", "gps.json"), encoding="utf-8")); vs = []
    for k, v in g["venues"].items(): vs.append({"k": k, "n": v["n"], "lat": v["lat"], "lon": v["lon"], "mesh": {str(m) for m in v.get("cluster") or v["meshes"]}, "days": {x["date"] for x in g["games"] if x.get("v") == k}})
    return vs

def venues(ym):
    """会場と観光地・駅の間の周遊を、試合のある日とそれ以外の日に分けて数える (スポーツ観戦と観光のつながり)"""
    t0 = time.time(); sp, MS = load_spots(); VS = load_venues(); VM = {m: i for i, v in enumerate(VS) for m in v["mesh"]}; n = 0
    od = collections.defaultdict(lambda: np.zeros((2, 2, 2, 2)))   # (会場, 観光地) → [会場→観光地 / 観光地→会場, 試合の無い日 / ある日, 県内 / 県外に住む人, 同日 / 前後日]
    with gzip.open(path("spot_circulation", ym), "rt", encoding="utf-8", newline="") as fh:
        h = fh.readline().rstrip("\n").split(","); ix = {k: i for i, k in enumerate(h)}
        iO, iDS, iD, iHP, iP, iSD = (ix[k] for k in ("o_spot_id", "d_spot_id", "d_arrive_date", "home_pref_name", "pre_post_countw", "same_day_countw")); nmax = max(iO, iDS, iD, iHP, iP, iSD)
        for line in fh:
            c = line.split(",")
            if len(c) <= nmax: continue
            vo, vd = VM.get(c[iO]), VM.get(c[iDS])
            if (vo is None) == (vd is None): continue
            vi, sm, dr = (vo, c[iDS], 0) if vo is not None else (vd, c[iO], 1); si = MS.get(sm)
            if si is None: continue
            v = od[(vi, si)][dr, 1 if c[iD][:10] in VS[vi]["days"] else 0, 0 if c[iHP] == TOCHIGI else 1]; v[0] += num(c[iSD].strip()); v[1] += num(c[iP]); n += 1
    pickle.dump({"ym": ym, "od": dict(od)}, open(os.path.join(AGG, ym + "_v.pkl"), "wb"), protocol=4)
    return f"{ym}: venue-spot pairs {len(od)} ({n} rows) {time.time() - t0:.0f}s"

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "aggregate"
    if cmd in ("extract", "spots", "venues"):
        yms = sys.argv[2:] or have(); fn = {"extract": extract, "spots": spots, "venues": venues}[cmd]
        if len(yms) == 1: print(fn(yms[0]))
        else:
            import multiprocessing as mp
            with mp.Pool(min(len(yms), max(1, (os.cpu_count() or 2)))) as pool:
                for msg in pool.imap_unordered(fn, yms): print(msg, flush=True)
    else:
        from gps_pref_agg import aggregate
        aggregate()
