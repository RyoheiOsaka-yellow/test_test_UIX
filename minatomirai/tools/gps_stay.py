#!/usr/bin/env python3
"""
中心部 (3D で街を描く 3 エリア) のメッシュごとに、滞在時間の分布を作る。日時を指定して 15 分刻みで見る表示で、「その時刻にいる人」を推計するのに使う。
  入力: $TG_DRIVE/spot_visitors/tochigi_<YYYYMM>_spot_visitors.csv.gz   (d_stay_time = 滞在の分 × 人数)
  出力: $TG_AGG/stay_<YYYYMM>.pkl   {(日, メッシュ): 区切りごとの人数}
滞在時間の平均は、数千分の行 (外れ値) に引っぱられて使えないので、分布で持つ。生データも中間ファイルもリポジトリには入れない。
使い方: gps_stay.py [202412 ...]   (引数なしは全 24 か月を並列で処理)
"""
import collections, csv, glob, gzip, os, pickle, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gps_extract import where, DRIVE, AGG

BINS = (15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720)   # 分。最後の区切りより長い滞在は 1 つにまとめる

def one(ym):
    t0 = time.time(); out = collections.defaultdict(lambda: np.zeros(len(BINS) + 1, np.float32))
    with gzip.open(os.path.join(DRIVE, "spot_visitors", f"tochigi_{ym}_spot_visitors.csv.gz"), "rt", encoding="utf-8", newline="") as fh:
        rd = csv.reader(fh); h = next(rd); ix = {k: i for i, k in enumerate(h)}; iS, iD, iW, iT = (ix[k] for k in ("d_spot_id", "d_arrive_date", "countw", "d_stay_time"))
        for r in rd:
            s = r[iS]
            if where(s) != 2: continue
            try: w = float(r[iW]); st = float(r[iT] or 0)
            except ValueError: continue
            b = 0
            if w <= 0: continue
            while b < len(BINS) and st / w >= BINS[b]: b += 1   # d_stay_time は countw 人ぶんの合計なので、1 人あたりの分に直す
            out[(int(r[iD][8:10]), s)][b] += w
    pickle.dump({"ym": ym, "bins": BINS, "h": dict(out)}, open(os.path.join(AGG, f"stay_{ym}.pkl"), "wb")); print(ym, len(out), round(time.time() - t0), "s", flush=True)

if __name__ == "__main__":
    yms = sys.argv[1:] or sorted(os.path.basename(f).split("_")[1] for f in glob.glob(os.path.join(DRIVE, "spot_visitors", "tochigi_*_spot_visitors.csv.gz")))
    if len(yms) == 1: one(yms[0])
    else:
        import multiprocessing as mp
        with mp.Pool(min(6, os.cpu_count() or 2)) as p: p.map(one, yms)
