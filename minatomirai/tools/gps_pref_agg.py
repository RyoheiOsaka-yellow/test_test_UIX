#!/usr/bin/env python3
"""gps_pref.py の中間ファイルをまとめて data/utsunomiya/gps_pref.json を書き出す (gps_pref.py aggregate から呼ぶ)。
値はすべて「1 日あたりの平均」(曜日区分ごとの日数で割ったもの) か、日ごとの値。"""
import base64, collections, datetime, json, os, pickle
import numpy as np
from gps_pref import AGG, OUT, TOUR, ALL_YM, TOCHIGI, day_cls, load_spots
from make_pref_map import CAP

def b64(a, t=np.float32): return base64.b64encode(np.ascontiguousarray(a, dtype=t).tobytes()).decode()
PREFS = list(CAP); PI = {n: i for i, n in enumerate(PREFS)}; NP = len(PREFS)

def aggregate():
    yms = [ym for ym in ALL_YM if os.path.exists(os.path.join(AGG, ym + ".pkl"))]; M = [pickle.load(open(os.path.join(AGG, ym + ".pkl"), "rb")) for ym in yms]; NM = len(yms)
    d0 = datetime.date(int(yms[0][:4]), int(yms[0][4:]), 1); y1, m1 = int(yms[-1][:4]), int(yms[-1][4:]); d1 = datetime.date(y1 + (m1 == 12), m1 % 12 + 1, 1); ND = (d1 - d0).days
    days = [d0 + datetime.timedelta(i) for i in range(ND)]; cls = np.array([day_cls(d.isoformat()) for d in days]); mi = np.array([yms.index(f"{d.year}{d.month:02d}") if f"{d.year}{d.month:02d}" in yms else -1 for d in days])
    nd = np.array([[np.sum((mi == k) & (cls == c)) for c in range(3)] for k in range(NM)], float); ndc = nd.sum(0); ndAll = ndc.sum(); moy = np.array([int(ym[4:]) - 1 for ym in yms])   # 月ごと・曜日区分ごとの日数
    off = {ym: (datetime.date(int(ym[:4]), int(ym[4:]), 1) - d0).days for ym in yms}
    cities_all = json.load(open(os.path.join(AGG, "..", "cities.json"), encoding="utf-8"))
    names = {}
    for m in M: names.update(m["names"])
    CC = sorted(c for c in names if c.startswith("09")); CI = {c: i for i, c in enumerate(CC)}; NC = len(CC)
    res = {"meta": {"start": d0.isoformat(), "days": ND, "months": yms, "nd": nd.astype(int).tolist(), "cls": cls.tolist()}, "prefs": PREFS, "cap": [list(CAP[n]) for n in PREFS],
           "cities": [{"c": c, "n": names[c], "lat": cities_all.get(c, [0, 0, 0])[1], "lon": cities_all.get(c, [0, 0, 0])[2]} for c in CC]}
    # ---- 県に来た人 ----
    dOut = np.zeros(ND); dIn = np.zeros(ND); dLodg = np.zeros(ND); dP = np.zeros((NP, ND), np.float32); pm = np.zeros((NP, NM, 3)); pl = np.zeros((NP, 4)); demo = np.zeros((2, 2, 8)); plodg = collections.Counter(); phome = collections.defaultdict(lambda: np.zeros(3))
    for k, m in enumerate(M):
        for (day, hp), v in m["pd"].items():
            i = off[m["ym"]] + day - 1
            if hp == TOCHIGI: dIn[i] += v[0]
            else: dOut[i] += v[0]; dLodg[i] += v[1]
            p = PI.get(hp)
            if p is not None: pm[p, k, cls[i]] += v[0]; pl[p] += v; dP[p, i] += v[0]
        demo += m["demo"]; plodg.update(m["plodg"])
        for c, v in m["phome"].items(): phome[c] += v
    pmAvg = pm / np.maximum(nd[None], 1)
    def city_row(c, w): q = cities_all.get(c); return [c, q[0], q[1], q[2], *w] if q else None
    res["pref"] = {"dOut": b64(dOut), "dIn": b64(dIn), "dLodg": b64(dLodg), "month": b64(pmAvg), "tot": [round(x, 1) for x in (pl[:, 0] / ndAll)], "lodg": [round(x, 1) for x in (pl[:, 1] / ndAll)],
                   "stay": [round(pl[i, 2] / max(1, pl[i, 0])) for i in range(NP)], "exp": [round(pl[i, 3] / max(1, pl[i, 1])) for i in range(NP)], "demo": (demo / ndAll).round(1).tolist(),
                   "lodgCity": [r for r in (city_row(c, [round(w / ndAll, 1)]) for c, w in plodg.most_common(40)) if r],
                   "homeCity": [r for r in (city_row(c, [round(float(v[0] / ndc[0]), 1), round(float((v[1] + v[2]) / (ndc[1] + ndc[2])), 1)]) for c, v in sorted(phome.items(), key=lambda kv: -kv[1].sum())[:220]) if r]}
    # ---- 市町に来た人 ----
    cd = np.zeros((NC, ND, 2)); ctot = np.zeros((NC, 4)); cp = np.zeros((NC, NP, 12, 2)); ndm = np.zeros((12, 2)); ch = collections.defaultdict(lambda: np.zeros(3)); clodg = collections.defaultdict(collections.Counter); chh = np.zeros((NC, 3, 2, 24))
    for k, m in enumerate(M):
        ndm[moy[k], 0] += nd[k, 0]; ndm[moy[k], 1] += nd[k, 1] + nd[k, 2]
        for (day, c), v in m["cd"].items():
            if c in CI: cd[CI[c], off[m["ym"]] + day - 1] = (v[1], v[2]); ctot[CI[c]] += v
        for (c, hp), v in m["cp"].items():
            if c in CI and hp in PI: cp[CI[c], PI[hp], moy[k], 0] += v[0]; cp[CI[c], PI[hp], moy[k], 1] += v[1] + v[2]
        for k2, v in m["ch"].items(): ch[k2] += v
        for c, cn in m["clodg"].items(): clodg[c].update(cn)
        for c, v in m["chh"].items():
            if c in CI: chh[CI[c]] += v
    cpAvg = cp / np.maximum(ndm[None, None], 1); byCity = collections.defaultdict(list)
    for (c, hc), v in ch.items():
        if c in CI and hc != c: byCity[c].append((hc, v))
    res["city"] = {"daily": b64(cd), "tot": (ctot[:, 0] / ndAll).round(1).tolist(), "out": (ctot[:, 1] / ndAll).round(1).tolist(), "lodg": (ctot[:, 2] / ndAll).round(1).tolist(), "stay": [round(ctot[i, 3] / max(1, ctot[i, 1])) for i in range(NC)],
                   "pref": b64(cpAvg), "hour": b64(chh / np.maximum(ndc[None, :, None, None], 1)),
                   "home": [[r for r in (city_row(hc, [round(float(v[0] / ndc[0]), 1), round(float((v[1] + v[2]) / (ndc[1] + ndc[2])), 1)]) for hc, v in sorted(byCity[c], key=lambda kv: -kv[1].sum())[:14]) if r] for c in CC],
                   "lodgIn": [[[names.get(lc) or (cities_all.get(lc) or [lc])[0], round(w / ndAll, 1)] for lc, w in clodg[c].most_common(6)] for c in CC]}
    # ---- 市町の間の周遊 ----
    cc = np.zeros((NC, NC, 2, 3)); cpref = np.zeros((NC, NP, 2)); hod = np.zeros(2)   # [出発, 行き先, 県内/県外に住む人, (平日の同日, 休日の同日, 前後日)]
    for m in M:
        hod += m["home_od"]
        for (o, d), v in m["cc"].items():
            if o not in CI: continue
            if d.startswith("P:"):
                if d[2:] in PI: cpref[CI[o], PI[d[2:]], 0] += v[:, 1, 0].sum(); cpref[CI[o], PI[d[2:]], 1] += v[:, 1, 1].sum()
            elif d in CI:
                a = cc[CI[o], CI[d]]; a[:, 0] += v[0, :, 0]; a[:, 1] += v[1, :, 0] + v[2, :, 0]; a[:, 2] += v[:, :, 1].sum(0)
    cc[:, :, :, 0] /= ndc[0]; cc[:, :, :, 1] /= ndc[1] + ndc[2]; cc[:, :, :, 2] /= ndAll
    res["circ"] = {"city": b64(cc), "pref": b64(cpref / ndAll), "homeInOD": round(float(hod[1] / max(1, hod[0])), 4)}
    # ---- 県全域の 1 km メッシュ ----
    SEAS = [3, 3, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3]; g = collections.defaultdict(lambda: np.zeros(10)); nds = np.zeros(4)   # 春 3〜5 月、夏 6〜8 月、秋 9〜11 月、冬 12〜2 月
    for k, m in enumerate(M):
        s = SEAS[moy[k]]; nds[s] += nd[k].sum()
        for code, v in m["grid"].items():
            a = g[code]; a[0] += v[:, 0].sum(); a[1] += v[0, 1]; a[2] += v[1, 1] + v[2, 1]; a[3] += v[:, 2].sum(); a[4] += v[:, 3].sum(); a[5] += v[:, 4].sum(); a[6 + s] += v[:, 1].sum()
    div = np.array([ndAll, ndc[0], ndc[1] + ndc[2], ndAll, ndAll, ndAll, *nds]); codes = sorted(c for c, v in g.items() if v[0] / ndAll >= 3)
    def ll(c): return (int(c[:2]) / 1.5 + int(c[4]) / 12 + int(c[6]) / 120, 100 + int(c[2:4]) + int(c[5]) / 8 + int(c[7]) / 80)   # 3 次メッシュの南西の角
    L = np.array([ll(c) for c in codes]); la0, lo0 = L[:, 0].min(), L[:, 1].min(); gx = np.round((L[:, 1] - lo0) * 80).astype(int); gy = np.round((L[:, 0] - la0) * 120).astype(int)
    res["grid"] = {"lat0": round(float(la0), 6), "lon0": round(float(lo0), 6), "nx": int(gx.max()) + 1, "ny": int(gy.max()) + 1, "xy": b64(np.stack([gx, gy], 1), np.uint16), "v": b64(np.array([g[c] / div for c in codes])),
                   "fields": ["計", "県外・平日", "県外・休日", "県外・車", "県外・鉄道", "県外・宿泊", "県外・春", "県外・夏", "県外・秋", "県外・冬"]}
    # ---- 観光地 ----
    S = [pickle.load(open(os.path.join(AGG, ym + "_s.pkl"), "rb")) for ym in yms if os.path.exists(os.path.join(AGG, ym + "_s.pkl"))]
    if len(S) == NM and os.path.exists(TOUR):
        sp, _ = load_spots(); NS = len(sp); sm = np.zeros((NS, NM, 2)); st = np.zeros((NS, 6)); sh = np.zeros((NS, 3, 2, 24)); shome = [collections.Counter() for _ in sp]; od = collections.defaultdict(lambda: np.zeros((2, 3))); sdl = np.zeros((NS, ND), np.float32)
        for k, m in enumerate(S):
            for (day, i), v in m["sd"].items():
                di = off[m["ym"]] + day - 1; sm[i, k, 0 if cls[di] == 0 else 1] += v[1]; st[i] += v; sdl[i, di] = v[1]
            for i, c in m["shome"].items(): shome[i].update(c)
            for i, v in m["sh"].items(): sh[i] += v
            for (a, b), v in m["od"].items():
                q = od[(a, b)]; q[:, 0] += v[0, :, 0]; q[:, 1] += v[1, :, 0] + v[2, :, 0]; q[:, 2] += v[:, :, 1].sum(0)
        ndm2 = np.stack([nd[:, 0], nd[:, 1] + nd[:, 2]], 1); pairs = collections.defaultdict(lambda: np.zeros((2, 2, 3)))   # 組 (a < b) → [向き (a→b, b→a), 県内/県外, 3]
        for (a, b), v in od.items(): pairs[(min(a, b), max(a, b))][0 if a < b else 1] += v
        rows = []
        for (a, b), v in pairs.items():
            o = v[:, 1]; tot = (o[:, 0].sum() + o[:, 1].sum()) / ndAll
            if tot >= 1.5: rows.append([a, b, round(float(o[:, 0].sum() / ndc[0]), 1), round(float(o[:, 1].sum() / (ndc[1] + ndc[2])), 1), round(float(o[:, 2].sum() / ndAll), 1), round(float((o[0, 0] + o[0, 1]) / max(1e-9, o[:, :2].sum())), 3), round(float((v[:, 0, 0].sum() + v[:, 0, 1].sum()) / ndAll), 1)])
        rows.sort(key=lambda r: -(r[2] * ndc[0] + r[3] * (ndc[1] + ndc[2])))
        res["spots"] = {"list": [{"n": s["n"], "kind": s.get("kind", ""), "city": s.get("city", ""), "lat": s["lat"], "lon": s["lon"], "gw": s["gw"], "tot": round(st[i, 0] / ndAll, 1), "out": round(st[i, 1] / ndAll, 1), "car": round(st[i, 2] / ndAll, 1), "train": round(st[i, 3] / ndAll, 1),
                                  "lodg": round(st[i, 4] / ndAll, 1), "stay": round(st[i, 5] / max(1, st[i, 1])), "home": [[p, round(w / ndAll, 1)] for p, w in shome[i].most_common(6)]} for i, s in enumerate(sp)],
                        "month": b64(sm / np.maximum(ndm2[None], 1)), "hour": b64(sh[:, :, 1].sum(1) / ndAll), "daily": b64(np.minimum(sdl, 65535), np.uint16),
                        "od": rows[:400], "odFields": ["a", "b", "県外・平日の同日", "県外・休日の同日", "県外・前後日", "a→b の割合", "県内・同日"]}
    # 出発地の多い都道府県は日ごとの値も持つ (期間を選んで平常時と比べるため)
    topP = [int(p) for p in np.argsort(-pl[:, 0]) if PREFS[p] != TOCHIGI][:14]; res["pref"]["dTop"] = {"p": topP, "v": b64(dP[topP])}
    # ---- 会場と観光地の間の周遊 (試合のある日 / 無い日) ----
    VP = [pickle.load(open(os.path.join(AGG, ym + "_v.pkl"), "rb")) for ym in yms if os.path.exists(os.path.join(AGG, ym + "_v.pkl"))]
    if len(VP) == NM and "spots" in res:
        from gps_pref import load_venues
        VS = load_venues(); acc = collections.defaultdict(lambda: np.zeros((2, 2, 2, 2))); iso = {d.isoformat() for d in days}
        for m in VP:
            for k2, v in m["od"].items(): acc[k2] += v
        vinfo = [{"k": v["k"], "n": v["n"], "lat": v["lat"], "lon": v["lon"], "nGame": len(v["days"] & iso), "nBase": ND - len(v["days"] & iso)} for v in VS]; vrows = []
        for (vi, si), v in acc.items():   # v[向き, 試合の有無, 県内/県外, 同日/前後日]
            nG, nB = max(1, vinfo[vi]["nGame"]), max(1, vinfo[vi]["nBase"]); o = v[:, :, 1].sum(0); inn = v[:, :, 0].sum(0)   # [試合の有無, 同日/前後日]
            r = [vi, si, round(o[1, 0] / nG, 1), round(o[0, 0] / nB, 1), round(o[1, 1] / nG, 1), round(o[0, 1] / nB, 1), round(inn[1, 0] / nG, 1), round(inn[0, 0] / nB, 1), round(float(v[0, 1, 1, 0] / max(1e-9, v[:, 1, 1, 0].sum())), 3)]
            if r[2] >= 1 or r[4] >= 1 or r[6] >= 1: vrows.append(r)
        vrows.sort(key=lambda r: (r[0], -r[2])); res["venueSpots"] = {"venues": vinfo, "rows": vrows, "fields": ["会場", "観光地", "県外・試合日の同日", "県外・試合の無い日の同日", "県外・試合日の前後日", "県外・試合の無い日の前後日", "県内・試合日の同日", "県内・試合の無い日の同日", "会場→観光地 の割合 (県外・試合日)"]}
    json.dump(res, open(OUT, "w"), ensure_ascii=False, separators=(",", ":")); print("gps_pref.json", os.path.getsize(OUT), "bytes; cities", NC, "grid", len(codes), "spots", len(res.get("spots", {}).get("list", [])), "homeInOD", res["circ"]["homeInOD"])

if __name__ == "__main__": aggregate()
