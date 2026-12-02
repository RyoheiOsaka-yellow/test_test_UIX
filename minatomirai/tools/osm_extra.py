#!/usr/bin/env python3
"""OpenStreetMap から、競技場まわりの形 (スタジアム、ピッチ、トラック、体育館) と、宿泊・飲食などの店舗の位置を取り出す。
  data/<site>/osm_extra.json … sports: [{kind, name, sport, poly[[x, y]…]}]、pois: [{c (分類), n, x, y}]
座標は原点からの m (東, 北)。tools/fetch_osm.py が取得した XML を読む。出典: © OpenStreetMap contributors"""
import glob, json, os, sys, xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sitecfg
from pyproj import Transformer
T = Transformer.from_crs("EPSG:6668", "EPSG:6677", always_xy=True); GN = sitecfg.origin(); BOX = sitecfg.SITES[sitecfg.NAME]["box"]
def loc(lat, lon):
    x, y = T.transform(lon, lat); return round(x - GN[0], 1), round(y - GN[1], 1)
POI = {("tourism", "hotel"): "hotel", ("tourism", "guest_house"): "hotel", ("tourism", "hostel"): "hotel", ("tourism", "motel"): "hotel",
       ("amenity", "restaurant"): "food", ("amenity", "cafe"): "cafe", ("amenity", "fast_food"): "food", ("amenity", "bar"): "bar", ("amenity", "pub"): "bar", ("amenity", "izakaya"): "bar",
       ("shop", "convenience"): "conv", ("shop", "supermarket"): "super", ("shop", "mall"): "mall", ("shop", "department_store"): "mall"}
nodes, ways, seen_w, pois, seen_p = {}, {}, set(), [], set()
for fn in sorted(glob.glob(os.path.join(sitecfg.WORK, "osm", "*.xml"))):
    root = ET.parse(fn).getroot()
    for n in root.iter("node"):
        nid = n.get("id"); nodes[nid] = (float(n.get("lat")), float(n.get("lon"))); tags = {t.get("k"): t.get("v") for t in n.findall("tag")}
        if tags and nid not in seen_p:
            for (k, v), c in POI.items():
                if tags.get(k) == v or (c == "bar" and tags.get("cuisine") == "izakaya"): seen_p.add(nid); pois.append((c, tags.get("name", ""), nodes[nid])); break
    for w in root.iter("way"):
        wid = w.get("id")
        if wid in seen_w: continue
        seen_w.add(wid); tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
        if tags: ways[wid] = ([nd.get("ref") for nd in w.findall("nd")], tags)
sports = []
for wid, (refs, tags) in ways.items():
    pts = [nodes[r] for r in refs if r in nodes]
    if len(pts) < 3: continue
    le = tags.get("leisure"); kind = le if le in ("stadium", "pitch", "track", "sports_centre", "sports_hall") else ("hall" if tags.get("building") in ("stadium", "sports_hall", "sports_centre", "grandstand") else None)
    if kind:
        poly = [loc(*p) for p in pts]; cx = sum(p[0] for p in poly) / len(poly); cy = sum(p[1] for p in poly) / len(poly)
        if BOX[0] < cx < BOX[2] and BOX[1] < cy < BOX[3]: sports.append({"kind": kind, "name": tags.get("name", ""), "sport": tags.get("sport", ""), "building": tags.get("building", ""), "surface": tags.get("surface", ""), "poly": poly})
    for (k, v), c in POI.items():   # 建物として描かれた店舗は、中心を位置にする
        if tags.get(k) == v and wid not in seen_p: seen_p.add(wid); pois.append((c, tags.get("name", ""), (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))); break
out_p = []
for c, n, (la, lo) in pois:
    x, y = loc(la, lo)
    if BOX[0] < x < BOX[2] and BOX[1] < y < BOX[3]: out_p.append({"c": c, "n": n, "x": x, "y": y})
fn = os.path.join(sitecfg.ROOT, sitecfg.DATA_DIR, "osm_extra.json"); json.dump({"source": "© OpenStreetMap contributors (ODbL)", "sports": sports, "pois": out_p}, open(fn, "w"), ensure_ascii=False, separators=(",", ":"))
import collections
print(fn, "sports", len(sports), "pois", collections.Counter(p["c"] for p in out_p))
for s in sports:
    xs = [p[0] for p in s["poly"]]; ys = [p[1] for p in s["poly"]]
    print(f'  {s["kind"]:13s} {s["name"][:24]:24s} {s["sport"][:14]:14s} {s["building"]:10s} c=({(min(xs)+max(xs))/2:.0f},{(min(ys)+max(ys))/2:.0f}) size={max(xs)-min(xs):.0f}x{max(ys)-min(ys):.0f} n={len(xs)}')
