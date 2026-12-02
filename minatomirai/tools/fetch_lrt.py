#!/usr/bin/env python3
"""宇都宮ライトレール (ライトライン) の線路と停留場を OpenStreetMap の路線リレーションから取り、data/utsunomiya/lrt.json に書く。
全線 (宇都宮駅東口 〜 芳賀・高根沢工業団地) を 1 本の折れ線にし、停留場は起点からの距離 (m) を付ける。© OpenStreetMap contributors"""
import json, math, os, sys, urllib.request, xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
REL = 12419659   # 宇都宮ライトレール（下り）
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "utsunomiya", "lrt.json")
req = urllib.request.Request(f"https://api.openstreetmap.org/api/0.6/relation/{REL}/full", headers={"User-Agent": "city-3d-map/1.0"})
root = ET.fromstring(urllib.request.urlopen(req, timeout=120).read())
nodes = {n.get("id"): (float(n.get("lat")), float(n.get("lon")), {t.get("k"): t.get("v") for t in n.findall("tag")}) for n in root.findall("node")}
ways = {w.get("id"): [nd.get("ref") for nd in w.findall("nd")] for w in root.findall("way")}
rel = next(r for r in root.findall("relation") if r.get("id") == str(REL))
segs = [ways[m.get("ref")] for m in rel.findall("member") if m.get("type") == "way" and m.get("role", "") in ("", "forward") and m.get("ref") in ways]
# 線路の way を端点でつないで 1 本にする
line = list(segs[0]); rest = segs[1:]
while rest:
    for k, s in enumerate(rest):
        if s[0] == line[-1]: line += s[1:]; break
        if s[-1] == line[-1]: line += s[::-1][1:]; break
        if s[-1] == line[0]: line = s[:-1] + line; break
        if s[0] == line[0]: line = s[::-1][:-1] + line; break
    else: break
    rest.pop(k)
pts = [nodes[i][:2] for i in line]
M = lambda a, b: math.hypot((a[0] - b[0]) * 110940, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))
cum = [0.0]
for a, b in zip(pts, pts[1:]): cum.append(cum[-1] + M(a, b))
stops = []
for m in rel.findall("member"):
    if m.get("type") != "node" or m.get("ref") not in nodes: continue
    la, lo, t = nodes[m.get("ref")]; name = t.get("name")
    if not name or any(s["n"] == name for s in stops): continue
    k = min(range(len(pts)), key=lambda i: M(pts[i], (la, lo))); stops.append({"n": name, "lat": round(la, 6), "lon": round(lo, 6), "m": round(cum[k])})
stops.sort(key=lambda s: s["m"])
if stops and stops[0]["n"] != "宇都宮駅東口":   # 起点が逆なら向きをそろえる
    L = cum[-1]; pts = pts[::-1]
    for s in stops: s["m"] = round(L - s["m"])
    stops.sort(key=lambda s: s["m"])
json.dump({"source": "© OpenStreetMap contributors (relation %d)" % REL, "length": round(cum[-1]), "line": [[round(a, 6), round(b, 6)] for a, b in pts], "stops": stops, "unjoined": len(rest)}, open(out, "w"), ensure_ascii=False)
print("line pts", len(pts), "length", round(cum[-1]), "m, stops", len(stops), [s["n"] for s in stops], "unjoined ways", len(rest))
