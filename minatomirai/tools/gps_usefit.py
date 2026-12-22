#!/usr/bin/env python3
"""
250 m メッシュの細分 (推定) に使う「建物の用途 × 時刻ごとの、床面積あたりの人の密度」を、実測の時間帯別の人数から求める。
  入力: data/utsunomiya/gps.json の cores (3 エリアの時間帯別の平均)、data/<エリア>/city.pack の建物 (用途・建築面積・高さ)
  出力: data/utsunomiya/gps_use.json   (ご提供データに由来する値なので、リポジトリには入れない)
方法:
  メッシュの人数 ≒ Σ 用途 (密度 × 延べ床面積) を、曜日区分 × 時刻ごとに非負の最小二乗で解く。人数の多いメッシュだけに合わないよう、1/√人数 で重み付けし、用途によらない平均の密度へ少し寄せる。
検算:
  250 m より細かい実測は無いので、1 段粗い「500 m の合計を 4 つの 250 m に配分する」問題で確かめる。密度は、配分先を含まない残りの 500 m だけから求める (5 分割 × 3 回)。
  err = 置き場所を間違えた人の割合 (0 = 完全に一致)。uni = 均等に配分、floor = 延べ床面積の比、use = 用途 × 時刻の密度を γ 乗で弱めて掛けたもの
"""
import base64, gzip, json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshutil import decode250, encode250

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); D = os.path.join(ROOT, "data")
USES = ["res", "ret", "off", "pub"]                                   # 住宅 / 商業・宿泊 / 事務所 / 公共・その他。src/gps.js の UIX と同じ分け方
UIX = {"res": 0, "ret": 1, "hot": 1, "att": 1, "off": 2}              # ここに無い用途は 3
GAMMA, FOUT = 0.4, 0.06                                               # src/gps.js も、この値を出力ファイルから読む


def nnls(A, b, it=300):
    G = A.T @ A; c = A.T @ b; x = np.maximum(0, c / np.maximum(1e-12, G.sum(1)))
    for _ in range(it):
        for j in range(len(x)): x[j] = max(0.0, x[j] + (c[j] - G[j] @ x) / max(1e-12, G[j, j]))
    return x


def fit(X, Y):
    B = np.zeros((24, len(USES)))
    for h in range(24):
        y = Y[:, h]; w = 1 / np.sqrt(np.maximum(y, max(1e-6, np.median(y) * 0.3))); a = X * w[:, None]; t = a.sum(1)
        lam = 0.15 * np.sqrt((a ** 2).sum(0).mean()); b0 = (y * w) @ t / max(1e-9, t @ t)
        B[h] = nnls(np.vstack([a, np.eye(len(USES)) * lam]), np.r_[y * w, np.full(len(USES), lam * b0)])
    return (np.roll(B, 1, 0) + 2 * B + np.roll(B, -1, 0)) / 4         # 前後の時刻となめらかにつなぐ


def rel(B): return np.maximum(B / np.maximum(1e-9, B.mean(1, keepdims=True)), 0.03)


def main():
    g = json.load(open(os.path.join(D, "utsunomiya/gps.json"))); X, Y, P = [], [], []
    for area, C in g["cores"].items():
        b = gzip.open(os.path.join(D, area, "city.pack"), "rb").read(); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); o, box = h["origin"], h["box"]
        kx, ky = 111320 * np.cos(np.radians(o["lat"])), 110940; codes = [str(c) for c in C["codes"]]; F = {c: np.zeros(len(USES)) for c in codes}
        H = np.frombuffer(base64.b64decode(C["hour"]), np.float32).reshape(len(codes), 3, 24)
        for m in h["buildings"]["meta"]:
            if not m.get("a"): continue
            c = str(encode250(o["lat"] + m["c"][1] / 10 / ky, o["lon"] + m["c"][0] / 10 / kx))
            if c in F: F[c][UIX.get(m.get("u"), 3)] += m["a"] * max(1, (m["z"][1] - m["z"][0]) / 3.2)
        for i, c in enumerate(codes):                                 # 建物データの範囲にほぼ収まるメッシュだけ
            la, lo, dy, dx = decode250(c); x = (lo + dx / 2 - o["lon"]) * kx; y = (la + dy / 2 - o["lat"]) * ky
            if box[0] + 140 < x < box[2] - 140 and box[1] + 140 < y < box[3] - 140: X.append(F[c] / 1e4); Y.append(H[i]); P.append(c[:9])
    X, Y, P = np.array(X), np.array(Y), np.array(P); grp = [np.where(P == q)[0] for q in np.unique(P)]; full = [k for k in grp if len(k) == 4]

    def err(pred, y):
        e = t = 0
        for k in full: s = y[k].sum(0); p = pred[k] + 1e-6; p = p / p.sum(0) * s; e = e + np.abs(p - y[k]).sum(0) / 2; t = t + s
        return e / t

    def smooth(p):
        q = p.copy()
        for k in grp: q[k] = p[k] * (1 - FOUT) + FOUT * p[k].mean(0)
        return q
    rng = np.random.RandomState(1); res = {"uses": USES, "gamma": GAMMA, "fout": FOUT, "n": len(full), "b": [], "err": []}
    for c in range(3):
        y = Y[:, c]; es = []
        for _ in range(3):
            fold = rng.permutation(len(grp)) % 5; pr = np.zeros_like(y)
            for k in range(5):
                te = np.concatenate([grp[i] for i in np.where(fold == k)[0]]); tr = np.setdiff1d(np.arange(len(P)), te); pr[te] = X[te] @ (rel(fit(X[tr], y[tr])) ** GAMMA).T
            es.append(err(smooth(pr), y))
        E = [err(np.ones_like(y), y), err(smooth(np.repeat(X.sum(1)[:, None], 24, 1)), y), np.mean(es, 0)]
        res["err"].append({k: {"all": round(float(e.mean()), 4), "h": [round(float(v), 3) for v in e]} for k, e in zip(("uni", "floor", "use"), E)})
        res["b"].append([[round(float(v), 4) for v in r] for r in rel(fit(X, y))])
        print("区分", c, {k: v["all"] for k, v in res["err"][-1].items()}, "夜 (18〜5 時)", [round(float(np.r_[e[18:], e[:6]].mean()), 4) for e in E], "昼", [round(float(e[6:18].mean()), 4) for e in E])
    json.dump(res, open(os.path.join(D, "utsunomiya/gps_use.json"), "w"), separators=(",", ":")); print("500 m の塊", len(full))


if __name__ == "__main__": main()
