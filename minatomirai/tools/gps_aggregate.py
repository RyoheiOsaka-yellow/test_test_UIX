#!/usr/bin/env python3
"""
tools/gps_extract.py の月別の中間ファイルをまとめ、アプリに埋め込む集計 data/utsunomiya/gps.json を作る。
入れるのは集計値だけ (メッシュ × 日 の人数など)。提供データの行そのものは入れない。

  wide   : 広域 (宇都宮市とその周辺) のメッシュごと。曜日区分別の平均、構成比、クラブの試合日と比較日の平均
  core   : 中心部 (3D の範囲) のメッシュごと。日別の来訪者数、県外からの来訪者数、曜日区分別の時間帯別の平均
  venues : 3 会場。日別の内訳、時間帯別、居住地 (市区町村)、宿泊地、性別×年代、滞在時間、同じ日に訪れた場所 (周遊)
  games  : 3 クラブのホームゲーム (公開情報。data/utsunomiya/games.json)
曜日区分: 0 = 平日, 1 = 土曜, 2 = 日曜・祝日
"""
import base64, collections, datetime, glob, json, os, pickle, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sitecfg
from meshutil import center250
from gps_extract import VENUES, VMESH, NF, STAY_BINS, CORES, where

AGG = os.environ.get("TG_AGG", "/tmp/tg/agg"); GAMES = os.environ.get("TG_GAMES", os.path.join(sitecfg.ROOT, "data", "utsunomiya", "games.json"))   # 3 クラブのホームゲーム (公開情報)
HOL = {"2024-01-01", "2024-01-08", "2024-02-11", "2024-02-12", "2024-02-23", "2024-03-20", "2024-04-29", "2024-05-03", "2024-05-04", "2024-05-05", "2024-05-06", "2024-07-15", "2024-08-11", "2024-08-12", "2024-09-16", "2024-09-22", "2024-09-23", "2024-10-14", "2024-11-03", "2024-11-04", "2024-11-23",
       "2025-01-01", "2025-01-13", "2025-02-11", "2025-02-23", "2025-02-24", "2025-03-20", "2025-04-29", "2025-05-03", "2025-05-04", "2025-05-05", "2025-05-06", "2025-07-21", "2025-08-11", "2025-09-15", "2025-09-23", "2025-10-13", "2025-11-03", "2025-11-23", "2025-11-24",
       "2026-01-01", "2026-01-12", "2026-02-11", "2026-02-23", "2026-03-20", "2026-04-29", "2026-05-03", "2026-05-04", "2026-05-05", "2026-05-06", "2026-07-20", "2026-08-11", "2026-09-21", "2026-09-22", "2026-09-23", "2026-10-12", "2026-11-03", "2026-11-23",
       "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-21", "2027-03-22"}
VNAME = {"brex": "ブレックスアリーナ宇都宮", "kanseki": "カンセキスタジアムとちぎ", "green": "栃木県グリーンスタジアム", "nikkan": "日環アリーナ栃木"}
CLUB_VENUE = {"brex": "brex", "tochigisc": "kanseki", "heat": "green"}

def b64(a, dt): return base64.b64encode(np.ascontiguousarray(a, dtype=dt).tobytes()).decode()
def u16(a): return b64(np.clip(np.rint(a), 0, 65535), "<u2")
def f32(a): return b64(a, "<f4")

def town_names(codes):
    """メッシュの中心の町名 (地理院 逆ジオコーダ)。結果は $TG_AGG/towns.json にためる"""
    import urllib.request
    fn = os.path.join(AGG, "towns.json"); cache = json.load(open(fn)) if os.path.exists(fn) else {}
    cities = json.load(open(os.path.join(AGG, "cities.json"))); n = 0
    for c in codes:
        if c in cache: continue
        lat, lon = center250(c)
        try:
            r = json.loads(urllib.request.urlopen(f"https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat={lat:.6f}&lon={lon:.6f}", timeout=20).read()).get("results") or {}
            muni = str(r.get("muniCd", "")).zfill(5); cache[c] = [cities.get(muni, [""])[0], r.get("lv01Nm", "")]; n += 1
        except Exception: cache[c] = ["", ""]
        if n % 50 == 0: json.dump(cache, open(fn, "w"), ensure_ascii=False)
    json.dump(cache, open(fn, "w"), ensure_ascii=False)
    return {c: cache.get(c, ["", ""]) for c in codes}

def main():
    files = sorted(glob.glob(os.path.join(AGG, "20*.pkl"))); print("months", len(files))
    # 期間は、中間ファイルのある最初の月の 1 日から最後の月の末日まで (新しい月を足せば自動で延びる)
    yms = [os.path.basename(f)[:6] for f in files]; D0 = datetime.date(int(yms[0][:4]), int(yms[0][4:]), 1); ly, lm = int(yms[-1][:4]), int(yms[-1][4:])
    D1 = (datetime.date(ly + (lm == 12), lm % 12 + 1, 1) - datetime.timedelta(1)); N = (D1 - D0).days + 1
    days = [D0 + datetime.timedelta(i) for i in range(N)]; didx = {d: i for i, d in enumerate(days)}
    cls = np.array([2 if (d.weekday() == 6 or d.isoformat() in HOL) else 1 if d.weekday() == 5 else 0 for d in days])
    # ---- 1 回目: メッシュの一覧 ----
    data = [pickle.load(open(f, "rb")) for f in files]
    codes = sorted({k[1] for m in data for k in m["sv"]}); W = {c: i for i, c in enumerate(codes)}; NW = len(codes)
    core = [c for c in codes if where(c) == 2]; C = {c: i for i, c in enumerate(core)}; NC = len(core)   # 3 エリアを通した並び
    def in_area(c, a):
        lat, lon = center250(c); b = CORES[a]; return b[0] <= lat <= b[2] and b[1] <= lon <= b[3]
    AREA = {a: [C[c] for c in core if in_area(c, a)] for a in CORES}   # エリア → 中心部の番号の並び
    mesh_city = json.load(open(os.path.join(AGG, "mesh_city.json"))) if os.path.exists(os.path.join(AGG, "mesh_city.json")) else {}
    vcodes = sorted(VMESH); V = {c: i for i, c in enumerate(vcodes)}
    print("wide meshes", NW, "core", NC, "venue meshes", len(vcodes))
    # ---- 2 回目: 配列に詰める ----
    wsum = np.zeros((NW, 3, NF)); ccnt = np.bincount(cls, minlength=3)            # 曜日区分別の合計 (平均にするとき日数で割る)
    wday = np.zeros((NW, N), np.float32)                                          # 広域の日別の計 (試合日の比較に使う。出力はしない)
    cday = np.zeros((NC, N), np.float32); cout = np.zeros((NC, N), np.float32)
    chd = np.zeros((NC, N, 24), np.float32)   # 中心部の日別・時間帯別 (試合日の平均と、日時を指定する表示に使う)
    chdo = np.zeros((NC, N, 24), np.float32); cst = np.zeros((NC, 3, 2))   # 県外の分、滞在分×人数と人数 (曜日区分別)
    chour = np.zeros((NC, 3, 24)); vday = np.zeros((len(vcodes), N, NF), np.float32); vhour = np.zeros((len(vcodes), N, 2, 24), np.float32)
    vorg = [collections.defaultdict(lambda: collections.Counter()) for _ in vcodes]; vlodg = [collections.defaultdict(lambda: collections.Counter()) for _ in vcodes]
    vdemo = np.zeros((len(vcodes), N, 16), np.float32); vstay = np.zeros((len(vcodes), N, len(STAY_BINS) + 1), np.float32)
    vod = [[collections.defaultdict(dict), collections.defaultdict(dict)] for _ in vcodes]   # [メッシュ][向き][日] → {相手: [同日, 前後]}
    for m in data:
        y, mo = int(m["ym"][:4]), int(m["ym"][4:])
        di = lambda d: didx.get(datetime.date(y, mo, d)) if d <= 31 else None
        for (d, s), v in m["sv"].items():
            i = didx[datetime.date(y, mo, d)]; w = W[s]; wsum[w, cls[i]] += v; wday[w, i] = v[0]
            if s in C: cday[C[s], i] = v[0]; cout[C[s], i] = v[7]; cst[C[s], cls[i], 0] += v[22]; cst[C[s], cls[i], 1] += v[0]
            if s in V: vday[V[s], i] = v
        for (d, s), a in m["svh"].items():
            i = didx[datetime.date(y, mo, d)]
            if s in C: chour[C[s], cls[i]] += a[0]; chd[C[s], i] = a[0]; chdo[C[s], i] = a[1]
            if s in V: vhour[V[s], i] = a
        for (d, s), c in m["org"].items(): vorg[V[s]][didx[datetime.date(y, mo, d)]].update(c)
        for (d, s), c in m["lodg"].items(): vlodg[V[s]][didx[datetime.date(y, mo, d)]].update(c)
        for (d, s), a in m["demo"].items(): vdemo[V[s], didx[datetime.date(y, mo, d)]] = a.reshape(16)
        for (d, s), a in m["stayh"].items(): vstay[V[s], didx[datetime.date(y, mo, d)]] = a
        for (d, s, dr), mp in m["od"].items(): vod[V[s]][dr][didx[datetime.date(y, mo, d)]] = mp
    del data
    # ---- 試合 ----
    games = []; notes = []; uncertain = []
    if os.path.exists(GAMES):
        g = json.load(open(GAMES)); notes = g.get("notes", []); uncertain = g.get("uncertain", [])
        for q in g["games"]:
            try: d = datetime.date.fromisoformat(q["date"])
            except Exception: continue
            if d in didx: games.append({**q, "i": didx[d]})
    games.sort(key=lambda q: q["i"]); print("games", collections.Counter(q["club"] for q in games))
    def venue_of(q):
        v = q.get("venue") or ""
        return "brex" if ("ブレックスアリーナ" in v or "宇都宮市体育館" in v) else "nikkan" if "日環" in v else "kanseki" if "カンセキ" in v else "green" if "グリーン" in v else None
    for q in games: q["v"] = venue_of(q)
    # ---- 会場のまとまり: 中心メッシュと、日々の増減が中心と連動する周りのメッシュ ----
    res_v = {}; event_days = {}
    for vk, (lat, lon) in VENUES.items():
        ms = [c for c in vcodes if VMESH[c] == vk]; tot = {c: vday[V[c], :, 0] for c in ms}
        from meshutil import encode250
        cen = str(encode250(lat, lon)); x = tot[cen]; top = np.argsort(x)[-37:]
        sel = [c for c in ms if c == cen or (np.corrcoef(x, tot[c])[0, 1] > 0.6 and tot[c][top].mean() > 0.2 * x[top].mean())]
        idx = [V[c] for c in sel]; D = vday[idx].sum(0)          # [N, NF]
        med = np.median(D[:, 0]); mad = np.median(np.abs(D[:, 0] - med)) or 1
        ev = [int(i) for i in np.where((D[:, 0] > med + 6 * mad) & (D[:, 0] > 2.5 * med))[0]]; event_days[vk] = ev
        gi = sorted({q["i"] for q in games if q["v"] == vk})
        # 居住地・宿泊地: 市区町村を上位にしぼり、(日, 市区町村, 人数) の疎な並びにする
        def sparse(src, keep=90):
            allc = collections.Counter()
            for c in sel:
                for i, cnt in src[V[c]].items(): allc.update(cnt)
            top = [k for k, _ in allc.most_common(keep)]; ti = {k: j for j, k in enumerate(top)}; tri = []; other = np.zeros(N)
            for c in sel:
                for i, cnt in src[V[c]].items():
                    for k, w in cnt.items():
                        if k in ti: tri.append((i, ti[k], w))
                        else: other[i] += w
            acc = collections.Counter()
            for i, j, w in tri: acc[(i, j)] += w
            ks = sorted(acc); return top, u16([k[0] for k in ks]), b64([k[1] for k in ks], "u1"), u16([acc[k] for k in ks]), u16(other)
        oc, od_, oj, ow, oo = sparse(vorg); lc, ld_, lj, lw, lo = sparse(vlodg, 40)
        # 周遊: 相手メッシュごと。中心部は日別の疎な並び、広域は試合日 (またはイベント日) とそれ以外の合計
        gset = set(gi) if gi else set(ev); odc = collections.Counter(); odw = collections.defaultdict(lambda: np.zeros(6)); odtot = np.zeros((2, N, 2)); odcity = collections.defaultdict(lambda: np.zeros(4))
        for c in sel:
            for dr in (0, 1):
                for i, mp in vod[V[c]][dr].items():
                    for o, a in mp.items():
                        if o in VMESH and VMESH[o] == vk: continue        # 会場の中どうしは数えない
                        odtot[dr, i] += a
                        if dr == 0:
                            if o in C: odc[(i, C[o])] += a[0]
                            if o in W:
                                r = odw[o]; g = 0 if i in gset else 3; r[g] += a[0]; r[g + 1] += a[1]
                            cc = mesh_city.get(o)
                            if cc: r = odcity[cc]; g = 0 if i in gset else 2; r[g] += a[0]; r[g + 1] += a[1]
        n_g = len(gset); n_b = N - n_g; inv = {a: {ci: k for k, ci in enumerate(ids)} for a, ids in AREA.items()}
        def area_sparse(a):   # そのエリアの中心部メッシュとの組み合わせ (日, エリア内の番号, 人数)
            ks = sorted(k for k in odc if k[1] in inv[a]); return {"cd": u16([k[0] for k in ks]), "cm": u16([inv[a][k[1]] for k in ks]), "cw": u16([odc[k] for k in ks])}
        # 市町別: 試合日 (同日・前後日) とそれ以外の日の、1 日あたり
        city_rows = sorted(([c, round(float(r[0]) / max(1, n_g), 2), round(float(r[1]) / max(1, n_g), 2), round(float(r[2]) / max(1, n_b), 2), round(float(r[3]) / max(1, n_b), 2)] for c, r in odcity.items()), key=lambda q: -q[1])
        wtop = sorted(odw.items(), key=lambda kv: -(kv[1][0] / max(1, n_g)))[:260]
        res_v[vk] = {"n": VNAME[vk], "lat": lat, "lon": lon, "meshes": sel, "cluster": ms, "clusterDaily": u16(np.array([tot[c] for c in ms])),
                     "daily": f32(D.T), "hour": u16(vhour[idx].sum(0)[:, 0, :]), "hourOut": u16(vhour[idx].sum(0)[:, 1, :]),
                     "demo": u16(vdemo[idx].sum(0)), "stay": u16(vstay[idx].sum(0)),
                     "org": {"cities": oc, "d": od_, "j": oj, "w": ow, "other": oo}, "lodg": {"cities": lc, "d": ld_, "j": lj, "w": lw, "other": lo},
                     "od": {"core": {a: area_sparse(a) for a in AREA}, "city": city_rows, "tot": f32(odtot.reshape(-1)),
                            "wide": [[o, round(float(r[0]), 1), round(float(r[1]), 1), round(float(r[3]), 1), round(float(r[4]), 1)] for o, r in wtop], "nGame": n_g, "nBase": n_b, "basis": "games" if gi else "events"},
                     "eventDays": ev, "gameDays": gi}
        print(vk, "cluster", len(sel), "/ 9, games", len(gi), "detected event days", len(ev), "mean game", round(float(D[gi, 0].mean()), 0) if gi else None, "median", round(float(med), 0))
    # ---- 広域: 平均・構成比・クラブの試合日との比較 ----
    wavg = (wsum[:, :, 0] / ccnt[None, :]); tot = wsum.sum(1); t0 = np.maximum(tot[:, 0], 1e-9)
    comp = np.stack([tot[:, 1] / t0, tot[:, 2] / t0, tot[:, 3] / t0, tot[:, 5] / t0, tot[:, 6] / t0, tot[:, 7] / t0, tot[:, 9] / t0, tot[:, 22] / t0, tot[:, 12] / np.maximum(tot[:, 12] + tot[:, 13], 1e-9)] + [tot[:, 14 + a] / t0 for a in range(8)], 1)
    wout = wsum[:, :, 7] / ccnt[None, :]
    club = {}
    combos = collections.Counter((q["club"], q["v"]) for q in games if q["v"] and q["club"] != "other")
    for ck, vk in [k for k, n in combos.items() if n >= 5] + [("heat", "green")]:
        gi = sorted({q["i"] for q in games if q["club"] == ck and q["v"] == vk}) or (event_days[vk] if ck == "heat" else [])
        if not gi: continue
        busy = {q["i"] for q in games} | {i for e in event_days.values() for i in e}
        g_mean = np.zeros(NW); b_mean = np.zeros(NW)
        for c3 in range(3):   # 曜日区分ごとに、試合日と「試合もイベントも無い日 (同じ月)」を比べ、試合日の日数で重み付けする
            gd = [i for i in gi if cls[i] == c3]
            if not gd: continue
            months = {(days[i].year, days[i].month) for i in gd}; bd = [i for i in range(N) if cls[i] == c3 and i not in busy and (days[i].year, days[i].month) in months]
            if not bd: continue
            g_mean += wday[:, gd].mean(1) * len(gd); b_mean += wday[:, bd].mean(1) * len(gd)
        club[f"{ck}@{vk}"] = {"club": ck, "venue": vk, "n": len(gi), "game": f32(g_mean / len(gi)), "base": f32(b_mean / len(gi)), "basis": "games" if any(q["club"] == ck for q in games) else "events"}
    # 中心部: エリアごとの主な会場の試合日 (平日開催 / 土日祝開催) と、同じ曜日区分の試合もイベントも無い日の、時間帯別の平均
    MAINV = {"utsunomiya": "brex", "kanseki": "kanseki", "green": "green"}; hg = np.zeros((NC, 2, 2, 24), np.float32)   # [メッシュ, 平日/土日祝, 試合日/比較日, 時]
    for a, ids in AREA.items():
        vk = MAINV[a]; bg = res_v[vk]["gameDays"] or res_v[vk]["eventDays"]; busy = {q["i"] for q in games if q["v"] == vk} | set(event_days[vk])
        for k in (0, 1):
            gd = [i for i in bg if (cls[i] == 0) == (k == 0)]; bd = [i for i in range(N) if (cls[i] == 0) == (k == 0) and i not in busy]
            if gd: hg[ids, k, 0] = chd[ids][:, gd].mean(1)
            if bd: hg[ids, k, 1] = chd[ids][:, bd].mean(1)
    # 主な会場の試合日 (とイベント日) ごとの、中心部メッシュの時間帯別 (施策の実施日と他の試合日を比べるのに使う)
    hgd = {}
    for a, ids in AREA.items():
        vk = MAINV[a]; dd = sorted(set(res_v[vk]["gameDays"]) | {q["i"] for q in games if q["v"] == vk}) or sorted(res_v[vk]["eventDays"])[:80]
        hgd[a] = {"days": dd, "data": u16(np.minimum(65535, chd[ids][:, dd].reshape(-1)))}
    # 中心部の全日・時間帯別 (日時を指定して 15 分刻みで見る表示に使う)。到着した人数を平方根で 8 bit にし、deflate で詰める。
    #   元データの時間の刻みは 1 時間 (着いた時刻)。15 分刻みと「滞在している人」は、画面の側で滞在時間の分布から推計する
    import zlib
    def pack8(a):
        k = 255.0 / max(1.0, float(np.sqrt(a.max()))); q = np.minimum(255, np.rint(np.sqrt(np.maximum(a, 0)) * k)).astype(np.uint8); return {"k": round(k, 5), "z": base64.b64encode(zlib.compress(q.tobytes(), 9)).decode()}
    # 滞在時間の分布 (tools/gps_stay.py)。メッシュ × 曜日区分ごとの割合。人数の少ないメッシュは、エリア全体の分布で代える
    sbins = None; sh = np.zeros((NC, 3, 12)); MERGE = [(0, 1), (1, 2), (2, 4), (4, 6), (6, 7), (7, 8), (8, 10), (10, 12)]; shd = np.zeros((NC, N, len(MERGE)), np.float32)   # 日ごとの分布は 8 段にまとめる (15・30・60・120・180・240・480 分で区切る。短い滞在が多いので、短い側を細かく残す)
    for fn2 in sorted(glob.glob(os.path.join(AGG, "stay_*.pkl"))):
        m2 = pickle.load(open(fn2, "rb")); sbins = list(m2["bins"]); y2, mo2 = int(m2["ym"][:4]), int(m2["ym"][4:])
        for (d, s2), hh in m2["h"].items():
            if s2 in C:
                di = didx[datetime.date(y2, mo2, d)]; sh[C[s2], cls[di]] += hh; shd[C[s2], di] += [sum(hh[a:b]) for a, b in MERGE]
    def stay_frac(ids):
        a = sh[ids]; allc = a.sum(0); out = []
        for q in a:
            row = []
            for c in range(3):
                h2 = q[c] if q[c].sum() >= 3000 else allc[c]; row.append([round(float(x), 3) for x in h2 / max(1.0, h2.sum())])
            out.append(row)
        return out
    def stay_day(ids):   # メッシュ × 日ごとの割合 (0〜255)。その日の人数が少ないときは、画面の側で曜日区分の分布に寄せる
        a = shd[ids]; t = a.sum(2, keepdims=True); q = np.rint(a / np.maximum(1e-9, t) * 255).astype(np.uint8); return {"bins": [sbins[b - 1] for _, b in MERGE[:-1]], "z": base64.b64encode(zlib.compress(q.tobytes(), 9)).decode()}
    gt = {"days": N, "stayBins": sbins, "note": "到着した人数 (拡大推計) を、メッシュ × 日 × 時 の順に並べたもの。値 = (q / k)^2",
          "areas": {a: {"codes": [core[i] for i in ids], "tot": pack8(chd[ids]), "out": pack8(chdo[ids]), "stay": stay_frac(ids), "stayD": stay_day(ids)} for a, ids in AREA.items()}}
    fn = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "gps_time.json"); json.dump(gt, open(fn, "w"), ensure_ascii=False, separators=(",", ":")); print("gps_time.json", round(os.path.getsize(fn) / 1e6, 2), "MB", {a: len(ids) for a, ids in AREA.items()})
    names = town_names(sorted(set(core) | {o for v in res_v.values() for o, *_ in v["od"]["wide"]} | set(vcodes)))
    cities = json.load(open(os.path.join(AGG, "cities.json")))
    used = {c for v in res_v.values() for c in v["org"]["cities"] + v["lodg"]["cities"]}
    used |= {c for v in res_v.values() for c, *_ in v["od"]["city"]}
    # 県内の市町の形 (1 km のマス目 → 市町)。県内周遊の地図の下地にする
    pc = collections.defaultdict(collections.Counter)
    for m, c in mesh_city.items(): pc[m[:8]][c] += 1
    pcl = sorted(pc); pcity = sorted({c for v in pc.values() for c in v}); gx = lambda m: int(m[2:4]) * 80 + int(m[5]) * 10 + int(m[7]); gy = lambda m: int(m[:2]) * 80 + int(m[4]) * 10 + int(m[6])
    x0, y0 = min(map(gx, pcl)), min(map(gy, pcl)); pref = {"x0": x0, "y0": y0, "nx": max(map(gx, pcl)) - x0 + 1, "ny": max(map(gy, pcl)) - y0 + 1, "cities": pcity,
            "cells": base64.b64encode(np.array([[gx(m) - x0, gy(m) - y0, pcity.index(pc[m].most_common(1)[0][0])] for m in pcl], np.uint8).tobytes()).decode()}
    used |= set(pcity)
    out = {"meta": {"start": D0.isoformat(), "days": N, "source": f"位置情報 (GPS) にもとづく人流データ（栃木県・250 m メッシュ・{D0.year} 年 {D0.month} 月〜{D1.year} 年 {D1.month} 月）", "unit": "拡大推計の人数 (countw の合計)",
                    "fields": ["計", "車", "鉄道", "徒歩", "手段不明", "宇都宮市内", "県内他市町", "県外", "区分0", "宿泊（有料）", "区分2", "区分3", "女性", "男性", "10代", "20代", "30代", "40代", "50代", "60代", "70代", "年代不明", "滞在分×人数", "宿泊費×人数"],
                    "stayBins": list(STAY_BINS), "notes": notes, "uncertain": uncertain},
           "cal": {"cls": cls.tolist(), "hol": sorted(HOL)},
           "games": [{k: q.get(k) for k in ("club", "date", "kickoff", "opponent", "competition", "venue", "attendance", "result", "i", "v")} for q in games],
           "wide": {"codes": codes, "avg": f32(wavg), "out": f32(wout), "comp": f32(comp), "compFields": ["車", "鉄道", "徒歩", "宇都宮市内", "県内他市町", "県外", "宿泊（有料）", "平均滞在分", "女性の割合", "10代", "20代", "30代", "40代", "50代", "60代", "70代", "年代不明"], "club": club},
           "cores": {a: {"codes": [core[i] for i in ids], "daily": u16(cday[ids]), "out": u16(cout[ids]), "hour": f32((chour / ccnt[None, :, None])[ids]), "hourGame": f32(hg[ids]), "hourDays": hgd[a], "venue": MAINV[a]} for a, ids in AREA.items()},
           "towns": names,
           "venues": res_v, "pref": pref, "cities": {c: cities[c][:3] for c in used if c in cities}}
    fn = os.path.join(sitecfg.ROOT, "data", "utsunomiya", "gps.json"); json.dump(out, open(fn, "w"), ensure_ascii=False, separators=(",", ":"))
    print("gps.json", round(os.path.getsize(fn) / 1e6, 2), "MB")

if __name__ == "__main__":
    main()
