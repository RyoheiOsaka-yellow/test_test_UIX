#!/usr/bin/env python3
"""宇都宮ライトレールの公式時刻表 (全列車・全停留場の発時刻) を、アプリ用に小さくまとめる。
  入力: 公式の『全路線着発時刻表』PDF 4 種 (下り/上り × 平日/土休日) を読み取った JSON (引数で渡す。形式は {revision, sources, stops[19], trips{wk_out, wk_in, hol_out, hol_in: [{type, from, to, t[19]}]}, note, lrt_realtime})
  出力: data/utsunomiya/lrt_timetable.json  {revision, sources, stops, trips{key: [[種別 (0 各停 / 1 快速), 分 × 19 (0:00 からの分。通らない停留場は −1)]]}, note, realtime}
通常ダイヤだけで、臨時列車や当日の遅れは入っていない。"""
import json, os, sys
src = sys.argv[1]; out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "utsunomiya", "lrt_timetable.json")
t = json.load(open(src, encoding="utf-8")); trips = {k: [[1 if x["type"] == "rapid" else 0, *[-1 if v is None else v for v in x["t"]]] for x in v] for k, v in t["trips"].items()}
json.dump({"revision": t["revision"], "sources": t["sources"], "stops": t["stops"], "trips": trips, "note": t.get("note", ""), "realtime": t.get("lrt_realtime")}, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("lrt_timetable.json", os.path.getsize(out), {k: len(v) for k, v in trips.items()})
