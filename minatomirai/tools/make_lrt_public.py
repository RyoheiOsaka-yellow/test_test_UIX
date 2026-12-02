#!/usr/bin/env python3
"""ライトラインと駅の公開情報 (data/utsunomiya/lrt_research.json。公式の時刻表・決算概要・停留場別乗降客数などを出典つきでまとめたもの) から、
アプリに入れる分 data/utsunomiya/lrt_public.json を作る。あわせて lrt.json の停留場のうち、OpenStreetMap で位置が取れなかったものを国土数値情報の位置で補う。"""
import json, os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "utsunomiya"); R = json.load(open(os.path.join(D, "lrt_research.json")))
sv, rd = R["service"], R["ridership"]; hr = lambda d: [int(d.get(str(h), 0)) for h in range(24)]
def latest(daytype, kind_ok=("乗降",)):
    rows = [q for q in rd["by_stop"] if q["daytype"] == daytype and q["kind"] in kind_ok]; per = sorted({q["period"] for q in rows})[-1] if rows else None
    return per, {q["name"]: q["boardings"] for q in rows if q["period"] == per}, next((q["source"] for q in rows if q["period"] == per), "")
pw, sw, srcw = latest("平日"); ph, sh, srch = latest("土日祝日")
yearly = [q for q in rd["daily"] if q.get("annual_total")]; ms = rd["milestones"][-1]; top = rd["top_days"][0]; veh = R["vehicle"]
man = lambda n: f"{n / 10000:,.0f} 万人"
facts = [{"k": "開業", "v": sv["opened"], "src": "宇都宮ライトレール"}, {"k": "営業キロ・停留場", "v": f'{sv["line"]["length_km_operating"]} km・{sv["line"]["stops"]} か所', "src": "宇都宮ライトレール 運賃表"},
         {"k": "始発・最終（宇都宮駅東口発）", "v": f'{sv["first"]}〜{sv["last"]}', "src": f'公式時刻表（{sv["timetable_revised"]} 改正）'}, {"k": "全線の所要", "v": f'各停 {sv["minutes_local"]} 分・快速 {sv["minutes_rapid"]} 分', "src": f'公式時刻表（{sv["timetable_revised"]} 改正）'}]
facts += [{"k": f'年間の利用者数 {q["period"].split("（")[0]}', "v": f'{man(q["annual_total"])}（計画 {man(q["plan_total"])}）', "src": "宇都宮ライトレール 決算概要"} for q in yearly]
facts += [{"k": "累計の利用者数", "v": f'{man(ms["count"])}（{ms["date"]}）', "src": "宇都宮ライトレール ニュースリリース"}, {"k": "1 日の最多", "v": f'{top["riders"]:,} 人（{top["date"]}）', "src": "宇都宮ライトレール ニュースリリース"},
          {"k": "需要予測（定着時）", "v": f'平日 {rd["forecast_values"]["weekday_settled"]:,}・休日 {rd["forecast_values"]["holiday_settled"]:,} 人/日', "src": "軌道運送高度化実施計画"},
          {"k": "車両", "v": f'{veh["type"]}・{veh["bodies"]} 車体連接・定員 {veh["capacity"]} 人・{veh["sets"]} 編成', "src": "宇都宮市・宇都宮ライトレール"}]
out = {"freq": {"wk": hr(sv["hourly_weekday"]), "hol": hr(sv["hourly_holiday"])}, "runMin": sv["minutes_local"], "vehicle": {"len": veh["length_m"], "cap": veh["capacity"], "sets": veh["sets"]},
       "freqNote": f'運行本数は公式時刻表（{sv["timetable_revised"]} 改正）の宇都宮駅東口発・下りを時間帯ごとに数えたもの（区間便を含む。平日 {sum(hr(sv["hourly_weekday"]))} 本・土休日 {sum(hr(sv["hourly_holiday"]))} 本）。',
       "stops": sw, "stopsHol": sh, "stopsLabel": f"停留場別の乗降客数（平日・{pw}）", "stopsSrc": "出典: 宇都宮ライトレール「電停別乗降客数」。乗車と降車の合計で、一日乗車券などは含みません。",
       "facts": facts, "stations": [{k: q.get(k) for k in ("name", "daily", "kind", "year", "source")} for q in R["stations"]],
       "venues": [{"name": q["name"], "capacity": q.get("capacity"), "access": q.get("access") or q.get("nearest")} for q in R["venues"]], "generated": R["generated"]}
json.dump(out, open(os.path.join(D, "lrt_public.json"), "w"), ensure_ascii=False, separators=(",", ":"))
# 停留場は公式の 19 か所に合わせる。位置は OpenStreetMap にあればそれを、無ければ国土数値情報 (鉄道) の位置を使い、線形に沿った距離を付け直す
import math
lf = os.path.join(D, "lrt.json"); L = json.load(open(lf)); osm = {q["n"]: q for q in L["stops"]}; line = L["line"]; n = 0
M = lambda a, b: math.hypot((a[0] - b[0]) * 110940, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0]))); cum = [0.0]
for a, b in zip(line, line[1:]): cum.append(cum[-1] + M(a, b))
stops = []
for q in R["stops"]:
    o = osm.get(q["name"]); use_osm = bool(o) and not o.get("approx"); la, lo = (o["lat"], o["lon"]) if use_osm else (q["lat"], q["lon"]); k = min(range(len(line)), key=lambda i: M(line[i], (la, lo)))
    stops.append({"n": q["name"], "lat": la, "lon": lo, "m": round(cum[k]), "km": q["km"], "rapid": q.get("rapid"), "tc": q.get("transit_center"), **({} if use_osm else {"src": "国土数値情報（鉄道）"})}); n += 0 if use_osm else 1
L["stops"] = sorted(stops, key=lambda t: t["m"]); json.dump(L, open(lf, "w"), ensure_ascii=False)
print("lrt_public.json", os.path.getsize(os.path.join(D, "lrt_public.json")), "bytes; stops", len(sw), "/", len(sh), "; facts", len(facts), "; patched stops", n, "; freq wk", out["freq"]["wk"])
print([(q["name"], q["daily"], q["kind"]) for q in R["stations"]]); print([(q["name"], q.get("capacity")) for q in R["venues"]])
