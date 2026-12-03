#!/usr/bin/env python3
"""栃木県内の市町営バスの GTFS-JP (GTFS データリポジトリ、CC BY 4.0) を取り、路線の形と 1 日の便数にまとめる。
  python3 tools/fetch_bus_gtfs.py [作業フォルダ]   → data/utsunomiya/bus_gtfs.json
関東自動車と JR バス関東は GTFS を公開していないので入らない (宇都宮市内の主な路線は国土数値情報 N07 を別に使っている)。
路線ごとに、いちばん便数の多い停車順を 1 本の線にする。便数は calendar.txt の月曜 (平日) と日曜 (休日) に走る便の数。"""
import csv, io, json, os, sys, time, urllib.request, zipfile, collections
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "data", "utsunomiya", "bus_gtfs.json")
WORK = sys.argv[1] if len(sys.argv) > 1 else "/tmp/bus_gtfs"; API = "https://api.gtfs-data.jp/v2"
FEEDS = [("ashikagacity", "Ashikaga-route-bus", "足利市", "足利市路線バス"), ("kanumacity", "ri-bus", "鹿沼市", "リーバス"), ("mibutown", "mibubu", "壬生町", "みぶーぶ"), ("nasushiobaracity", "chiikibasu", "那須塩原市", "那須塩原市地域バス"),
         ("nasutown", "nasutown", "那須町", "那須町町民バス"), ("nikkocity", "nikkocity", "日光市", "日光市営バス"), ("otawaracity", "Ohtawaracitybus", "大田原市", "大田原市営バス"), ("tochigi-nakagawatown", "nakagawamaticommunitybus", "那珂川町", "那珂川町コミュニティバス"), ("yaitacity", "chuuou-junkan", "矢板市", "矢板市 中央部循環路線")]

def get(org, fid):
    p = os.path.join(WORK, f"{org}__{fid}.zip")
    if not os.path.exists(p):
        req = urllib.request.Request(f"{API}/organizations/{org}/feeds/{fid}/files/feed.zip?rid=current", headers={"User-Agent": "gtfs-fetch/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r: data = r.read()
        open(p, "wb").write(data); time.sleep(1.0)
    return p

def table(z, name):
    try: raw = z.read(name)
    except KeyError: return []
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))

def main():
    os.makedirs(WORK, exist_ok=True); feeds, lines, nstop = [], [], 0
    for fi, (org, fid, city, name) in enumerate(FEEDS):
        try: z = zipfile.ZipFile(get(org, fid))
        except Exception as e: print("skip", org, fid, e); feeds.append({"org": city, "feed": name, "ok": False}); continue
        stops = {s["stop_id"]: (float(s["stop_lat"]), float(s["stop_lon"])) for s in table(z, "stops.txt") if s.get("stop_lat") and s.get("stop_lon")}
        routes = {r["route_id"]: (r.get("route_long_name") or r.get("route_short_name") or r["route_id"]).strip() for r in table(z, "routes.txt")}
        cal = {c["service_id"]: (c.get("monday") == "1", c.get("sunday") == "1", c.get("end_date", "")) for c in table(z, "calendar.txt")}
        trips = {t["trip_id"]: (t["route_id"], t["service_id"], t.get("direction_id") or "0") for t in table(z, "trips.txt")}
        seq = collections.defaultdict(list)
        for st in table(z, "stop_times.txt"):
            if st["trip_id"] in trips and st["stop_id"] in stops: seq[st["trip_id"]].append((int(st["stop_sequence"]), st["stop_id"]))
        pat = collections.defaultdict(lambda: collections.Counter()); cnt = collections.defaultdict(lambda: [0, 0])
        for tid, q in seq.items():
            rid, sid, d = trips[tid]; wk, hol, _ = cal.get(sid, (False, False, "")); q.sort(); key = (rid, d)
            pat[key][tuple(s for _, s in q)] += 1; cnt[key][0] += wk; cnt[key][1] += hol
        byroute = collections.defaultdict(list)
        for (rid, d), c in pat.items(): byroute[rid].append((cnt[(rid, d)], c.most_common(1)[0][0]))
        for rid, lst in byroute.items():
            wk = sum(x[0][0] for x in lst); hol = sum(x[0][1] for x in lst); best = max(lst, key=lambda x: len(x[1]))[1]
            if len(best) < 2 or not (wk or hol): continue
            p = []; [p.extend((round(stops[s][0], 5), round(stops[s][1], 5))) for s in best]
            lines.append({"f": fi, "n": routes.get(rid, rid), "wk": wk, "hol": hol, "p": p})
        nstop += len(stops); end = max((c[2] for c in cal.values()), default="")
        feeds.append({"org": city, "feed": name, "ok": True, "routes": len(byroute), "stops": len(stops), "end": end}); print(city, name, "routes", len(byroute), "stops", len(stops), "feed end", end)
    json.dump({"source": "GTFS データリポジトリ（各市町が公開する GTFS-JP、CC BY 4.0）", "url": "https://gtfs-data.jp/", "license": "CC BY 4.0", "note": "路線ごとに、いちばん便数の多い停車順を停留所の位置で結んだ線。便数は月曜（平日）と日曜（休日）に走る便の数で、往復を足している。関東自動車と JR バス関東は GTFS を公開していないので入っていない。",
               "feeds": feeds, "lines": lines}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("lines", len(lines), "stops", nstop, os.path.getsize(OUT), "bytes")

if __name__ == "__main__": main()
