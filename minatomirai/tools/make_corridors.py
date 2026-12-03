#!/usr/bin/env python3
"""高速道路・国道・主要地方道・鉄道の実際の線形から、県外 → 栃木県の流入を載せるための軽いグラフを作る。
  python3 -I tools/make_corridors.py [作業フォルダ]   → data/utsunomiya/corridors.json
出典: 道路は OpenStreetMap (Overpass API)。© OpenStreetMap contributors, ODbL 1.0。鉄道は 国土数値情報 鉄道データ N02 2023 年度版 (国土交通省、CC BY 4.0)。
      取った生データは作業フォルダ (既定 /tmp/tg/corridors) に置き、リポジトリには入れない。作業フォルダに残っていれば取り直さない。
範囲: 外側 (緯度 35.60〜37.85、経度 138.90〜140.65) は highway=motorway(_link) と鉄道 (普通鉄道。地下鉄・路面電車・モノレール・新交通は入れない)、
      栃木県の範囲 (36.15〜37.20、139.28〜140.34) はさらに highway=trunk (国道) と primary (主要地方道)。
方法:
  1. 線を約 40 m ごとの点にし、「近く (150 m 以内) に節点があればそこへ寄せ、無ければ新しい節点にする」やり方で点をまとめる。上下線や並行する線は 1 本になる。
     寄せる先は 高速道路 / 一般道 / 新幹線 / 在来線・私鉄 (会社ごと) で別にしてあり、立体交差では つながらない。
     高速道路と一般道は OSM の節点を共有している所 (IC の出入口) だけでつなぐ。ランプが一般県道や市町道に付く IC は、そこから国道・主要地方道までの道 (3 km まで) を足す。
     会社の違う鉄道は、同じ駅 (N02 の駅グループ = 同じ名前で 300 m 以内) でだけ 1 つの節点にする。
  2. 同じ線の続く点の間に辺を張る。辺の長さは線に沿った実際の長さ (節点の直線距離より短くはしない)。
  3. 次数 2 の節点をたどって鎖にまとめ、寄せ残りの二重線 (ほぼ同じ所を通る別経路) と 2 km 未満の行き止まりを落とし、最大の連結成分だけ残す。
  4. IC・駅・入口をいちばん近い節点に対応づけ (named)、新幹線と在来線は主な駅でだけ乗り換えの辺 (k=x) でつなぐ。折れ線は Douglas-Peucker で間引く。
種別 k: m 高速道路 (ランプを含む) / t 国道 / p 主要地方道 / r 在来線・私鉄 / s 新幹線 / x 乗り換え。最後に、入口から IC・駅への所要時間最短の経路を確かめて表示する。"""
import collections, heapq, json, math, os, statistics, sys, time, urllib.parse, urllib.request, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, "..", "data", "utsunomiya"); OUT = os.path.join(DATA, "corridors.json")
WORK = sys.argv[1] if len(sys.argv) > 1 else "/tmp/tg/corridors"
ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]   # 先頭から試し、通った所を次も先に使う
BB_OUT = (35.60, 138.90, 37.85, 140.65); BB_TOC = (36.15, 139.28, 37.20, 140.34)   # 南, 西, 北, 東
N02_URL = "https://nlftp.mlit.go.jp/ksj/gml/data/N02/N02-23/N02-23_GML.zip"   # 国土数値情報 鉄道 2023 年度版 (2023-12-31 時点)
SUBWAY = ("東京地下鉄", "東京都", "埼玉高速鉄道", "横浜市"); SHORT = {"東武鉄道": "東武", "西武鉄道": "西武", "京成電鉄": "京成", "京王電鉄": "京王", "小田急電鉄": "小田急", "東急電鉄": "東急", "京浜急行電鉄": "京急", "首都圏新都市鉄道": "つくばエクスプレス "}
SPEED = {"m": 90, "t": 45, "p": 35, "r": 65, "s": 200}   # km/h。JS 側で所要時間を出すときの目安
R_SNAP, STEP, DP_M, STUB_KM = 150.0, 40.0, 130.0, 2.0   # 寄せる半径 m、way を刻む間隔 m、間引きの許容 m、落とす行き止まりの長さ km
RANK = {"p": 1, "t": 2, "l": 3, "m": 4, "r": 1, "s": 1}; FAMILY = {"p": "g", "t": "g", "l": "m", "m": "m", "r": "r", "s": "s"}   # l は高速のランプ (出力では m)
LAT0, LON0 = 36.7, 139.8; KY, KX = 110940.0, 111320.0 * math.cos(math.radians(LAT0))
XY = lambda la, lo: ((lo - LON0) * KX, (la - LAT0) * KY)
M = lambda a, b: math.hypot((a[0] - b[0]) * 110940, (a[1] - b[1]) * 111320 * math.cos(math.radians((a[0] + b[0]) / 2)))   # (lat, lon) 2 点の距離 m
# 駅と入口。IC と県内の駅は tourism.json の gateways から読む
RAIL_IN = [("入口:東京", 35.681, 139.767, "s"), ("入口:さいたま", 35.906, 139.624, "s"), ("入口:水戸", 36.371, 140.476, "r"), ("入口:前橋", 36.322, 139.012, "r"), ("入口:福島", 37.754, 140.459, "s")]
ROAD_IN = [("入口:東京", 35.83, 139.72, "東北自動車道"), ("入口:さいたま", 35.93, 139.63, "東北自動車道"), ("入口:水戸", 36.34, 140.42, ""), ("入口:前橋", 36.37, 139.05, ""), ("入口:福島", 37.75, 140.45, "東北自動車道")]
TRANSFER = [("東京駅", 35.681, 139.767), ("大宮駅", 35.906, 139.624), ("小山駅", 36.31163, 139.80611), ("宇都宮駅", 36.55963, 139.89831), ("那須塩原駅", 36.93153, 140.02107), ("福島駅", 37.754, 140.459), ("高崎駅", 36.322, 139.012)]

def tiles(bb, ny, nx):
    s, w, n, e = bb; return [(s + (n - s) * j / ny, w + (e - w) * i / nx, s + (n - s) * (j + 1) / ny, w + (e - w) * (i + 1) / nx) for j in range(ny) for i in range(nx)]

FAIL = collections.Counter()   # 失敗した回数。ほかのミラーが通ったあとは、一度も通らずに 2 回失敗したミラーをこの実行では使わない
def fetch(name, q):
    """Overpass へ 1 回の問い合わせ。作業フォルダに結果があればそれを使う。混んでいたら別のミラーへ回し、間隔を空けてやり直す"""
    p = os.path.join(WORK, name + ".json")
    if os.path.exists(p):
        try: return json.load(open(p, encoding="utf-8"))["elements"]
        except Exception: pass
    for rnd in range(8):
        for ep in [e for e in ENDPOINTS if FAIL[e] < 2 or min(FAIL.values()) >= 0]:
            try:
                req = urllib.request.Request(ep, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "osm-corridor-fetch/1.0"})
                raw = urllib.request.urlopen(req, timeout=300).read(); d = json.loads(raw)
                if "elements" not in d or d.get("remark"): raise RuntimeError(str(d.get("remark"))[:200])
                open(p, "wb").write(raw); print("fetch", name, len(d["elements"]), "ways", len(raw), "bytes", ep.split("/")[2], "OSM", d.get("osm3s", {}).get("timestamp_osm_base", "?"), flush=True)   # ミラーによってはデータが古いことがあるので時点も出す
                ENDPOINTS.remove(ep); ENDPOINTS.insert(0, ep); FAIL[ep] = -10 ** 6; time.sleep(3); return d["elements"]
            except Exception as ex: FAIL[ep] += 1; print("retry", name, ep.split("/")[2], repr(ex)[:120], flush=True); time.sleep(5)
        time.sleep(15 * (rnd + 1))
    raise SystemExit("Overpass から取れなかった: " + name)

def load(prefix, sel, bb, ny, nx):
    ways = {}
    for i, t in enumerate(tiles(bb, ny, nx)):
        for w in fetch("%s_%d" % (prefix, i), "[out:json][timeout:240];way%s(%.4f,%.4f,%.4f,%.4f);out body geom qt;" % ((sel,) + t)):
            if w.get("type") == "way" and len(w.get("nodes", [])) >= 2 and len(w.get("geometry", [])) == len(w["nodes"]): ways[w["id"]] = w
    return [ways[k] for k in sorted(ways)]

class Graph:
    """点を節点へ寄せながら辺を集める。ns (名前空間) が違う点どうしは寄せ合わない"""
    def __init__(self):
        self.seed, self.grid, self.acc, self.E, self.osm, self.same = [], {}, [], {}, {}, {}   # 節点の最初の点 xy、ns ごとの格子、種別の高い点の重心用、辺、OSM 節点 → 節点 (ns ごと)
    def snap(self, ns, x, y):
        g = self.grid.setdefault(ns, {}); gx, gy = int(x // R_SNAP), int(y // R_SNAP); best, bd = -1, R_SNAP * R_SNAP
        for i in (gx - 1, gx, gx + 1):
            for j in (gy - 1, gy, gy + 1):
                for c in g.get((i, j), ()):
                    d = (self.seed[c][0] - x) ** 2 + (self.seed[c][1] - y) ** 2
                    if d < bd: best, bd = c, d
        if best < 0: best = len(self.seed); self.seed.append((x, y)); self.acc.append([0, 0.0, 0.0, 0]); g.setdefault((gx, gy), []).append(best)
        return best
    def near(self, ns, la, lo, r):
        """ns の節点のうち (la, lo) から r m 以内でいちばん近いもの。無ければ -1"""
        x, y = XY(la, lo); g = self.grid.get(ns, {}); gx, gy = int(x // R_SNAP), int(y // R_SNAP); n = int(r // R_SNAP) + 1; best, bd = -1, r * r
        for i in range(gx - n, gx + n + 1):
            for j in range(gy - n, gy + n + 1):
                for c in g.get((i, j), ()):
                    d = (self.seed[c][0] - x) ** 2 + (self.seed[c][1] - y) ** 2
                    if d < bd: best, bd = c, d
        return best
    def root(self, c):
        while self.same.get(c, c) != c: c = self.same[c]
        return c
    def merge(self, a, b):
        """別の名前空間の 2 つの節点を同じ節点にする (乗り換えのできる駅)"""
        a, b = self.root(a), self.root(b)
        if a != b: self.same[max(a, b)] = min(a, b)
    def add_way(self, ns, k, name, w, force=None):
        """way を 1 本入れる。force は「OSM 節点 → 別の名前空間の節点」(高速のランプが一般道に付く所)"""
        geo = [(q["lat"], q["lon"]) for q in w["geometry"]]; ids = w["nodes"]; rk = RANK[k]; runs = []; s = 0.0; om = self.osm.setdefault(ns, {})
        def put(la, lo, s, c=None):
            x, y = XY(la, lo)
            if c is None:
                c = self.snap(ns, x, y); a = self.acc[c]
                if rk > a[0]: a[:] = [rk, 0.0, 0.0, 0]
                if rk == a[0]: a[1] += x; a[2] += y; a[3] += 1
            d = (self.seed[c][0] - x) ** 2 + (self.seed[c][1] - y) ** 2
            if runs and runs[-1][0] == c:
                if d < runs[-1][2]: runs[-1][1:] = [s, d]
            else: runs.append([c, s, d])
            return c
        for i, p in enumerate(geo):
            if i:
                L = M(geo[i - 1], p); n = int(L // STEP)
                for j in range(1, n + 1):
                    if j * STEP < L - 1: f = j * STEP / L; put(geo[i - 1][0] + (p[0] - geo[i - 1][0]) * f, geo[i - 1][1] + (p[1] - geo[i - 1][1]) * f, s + j * STEP)
                s += L
            c = om.get(ids[i]) if not force or ids[i] not in force else force[ids[i]]   # 同じ OSM 節点はいつも同じ節点へ (way のつなぎ目が切れないように)
            om[ids[i]] = put(p[0], p[1], s, c)
        for (a, sa, _), (b, sb, _) in zip(runs, runs[1:]):
            e = self.E.setdefault((a, b) if a < b else (b, a), {"k": k, "nm": collections.Counter(), "smp": []})
            if rk > RANK[e["k"]]: e["k"] = k
            e["smp"].append(sb - sa); e["nm"][name if rk >= RANK[e["k"]] else ""] += 1
    def finish(self):
        """節点の位置 (lat, lon) と、鎖にする前の辺の一覧を返す。辺は ch (節点の列)、k (種別)、km、sn・sk (区間ごとの路線名と長さ)"""
        pos = [(LAT0 + (a[2] / a[3] if a[3] else s[1]) / KY, LON0 + (a[1] / a[3] if a[3] else s[0]) / KX) for s, a in zip(self.seed, self.acc)]; edges = []
        tot = collections.Counter()   # 2 つの路線が重なる区間 (東北新幹線と上越新幹線の 東京〜大宮 など) は、全体で長いほうの名前にそろえる
        for e in self.E.values(): tot.update(e["nm"])
        for (a, b), e in sorted(self.E.items()):
            nm = max((n for n in e["nm"] if n), key=lambda n: (e["nm"][n], tot[n], n), default=None); a, b = self.root(a), self.root(b)
            if a != b: km = max(M(pos[a], pos[b]), statistics.median(e["smp"])) / 1000; edges.append({"ch": [a, b], "k": e["k"], "km": km, "sn": [nm or ""], "sk": [km]})
        return pos, edges

def adjacency(edges):
    adj = collections.defaultdict(list)
    for i, e in enumerate(edges): adj[e["ch"][0]].append(i); adj[e["ch"][-1]].append(i)
    return adj

def compress(edges):
    """次数 2 で両側の種別が同じ節点をたどり、鎖を 1 本の辺にまとめる。自分に戻る輪は落とす"""
    edges = [e for e in edges if e["ch"][0] != e["ch"][-1]]; adj = adjacency(edges)
    keep = {v for v, l in adj.items() if len(l) != 2 or edges[l[0]]["k"] != edges[l[1]]["k"]}; used = [False] * len(edges); out = []
    def walk(v, i):
        ch = [v]; sn = []; sk = []; k = edges[i]["k"]
        while True:
            e = edges[i]; used[i] = True; fwd = e["ch"][0] == ch[-1]; ch += (e["ch"] if fwd else e["ch"][::-1])[1:]; sn += e["sn"] if fwd else e["sn"][::-1]; sk += e["sk"] if fwd else e["sk"][::-1]
            v = ch[-1]
            if v in keep or v == ch[0]: break
            i = adj[v][0] if adj[v][1] == i else adj[v][1]
            if used[i]: break
        return {"ch": ch, "k": k, "km": sum(sk), "sn": sn, "sk": sk}
    for v in sorted(keep):
        for i in adj[v]:
            if not used[i]: out.append(walk(v, i))
    for i, e in enumerate(edges):   # 分かれ目の無い輪
        if not used[i]: out.append(walk(e["ch"][0], i))
    return [e for e in out if e["ch"][0] != e["ch"][-1]]

def name_of(e):
    """辺の路線名 (長さのいちばん多いもの)"""
    c = collections.Counter()
    for n, q in zip(e["sn"], e["sk"]): c[n] += q
    return max((n for n in c if n), key=lambda n: (c[n], n), default="")

def split_names(edges, kinds, short=3.0):
    """高速道路と鉄道の鎖を、路線名の変わり目で切る。短い (3 km 未満の) 名前の切れ端や名前の無い区間は、隣の長いほうの名前に入れる"""
    out = []
    for e in edges:
        if e["k"] not in kinds or len(set(e["sn"])) < 2: out.append(e); continue
        runs = []   # [名前, km, 区間の数]
        for n, q in zip(e["sn"], e["sk"]):
            if runs and runs[-1][0] == n: runs[-1][1] += q; runs[-1][2] += 1
            else: runs.append([n, q, 1])
        while len(runs) > 1:
            i = min(range(len(runs)), key=lambda i: (bool(runs[i][0]), runs[i][1]))
            if runs[i][0] and runs[i][1] >= short: break
            j = i - 1 if i == len(runs) - 1 or (i > 0 and (bool(runs[i - 1][0]), runs[i - 1][1]) >= (bool(runs[i + 1][0]), runs[i + 1][1])) else i + 1
            runs[j][1] += runs[i][1]; runs[j][2] += runs[i][2]; runs.pop(i)
            for a in range(len(runs) - 1, 0, -1):
                if runs[a][0] == runs[a - 1][0]: runs[a - 1][1] += runs[a][1]; runs[a - 1][2] += runs[a][2]; runs.pop(a)
        a = 0
        for n, q, c in runs: out.append({"ch": e["ch"][a:a + c + 1], "k": e["k"], "km": sum(e["sk"][a:a + c]), "sn": [n] * c, "sk": e["sk"][a:a + c]}); a += c
    return out

def prune_dup(edges, pos):
    """寄せ残りの二重線を落とす: 同じ系統で種別が同じか上の辺だけを通る別経路があり、長さがほぼ同じで、辺の全部の点がその経路の 450 m 以内にあるとき"""
    order = sorted(range(len(edges)), key=lambda i: (RANK[edges[i]["k"]], -edges[i]["km"])); dead = set(); adj = adjacency(edges); n = 0
    xy = {}
    def P(v):
        if v not in xy: xy[v] = XY(*pos[v])
        return xy[v]
    for i in order:
        e = edges[i]; a, b = e["ch"][0], e["ch"][-1]; lim = e["km"] * 1.25 + 0.6; fam = FAMILY[e["k"]]; rk = RANK[e["k"]]
        dist = {a: 0.0}; prev = {}; hq = [(0.0, a)]
        while hq:
            d, u = heapq.heappop(hq)
            if u == b: break
            if d > dist.get(u, 1e18): continue
            for j in adj[u]:
                f = edges[j]
                if j == i or j in dead or FAMILY[f["k"]] != fam or RANK[f["k"]] < rk: continue
                v = f["ch"][-1] if f["ch"][0] == u else f["ch"][0]; nd = d + f["km"]
                if nd <= lim and nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = (u, j); heapq.heappush(hq, (nd, v))
        if b not in prev: continue
        path = []; u = b
        while u != a: u, j = prev[u]; path.append(j)
        cell = set()
        for j in path:
            for v in edges[j]["ch"]: x, y = P(v); cell.add((int(x // 450), int(y // 450), v))
        near = collections.defaultdict(list)
        for cx, cy, v in cell: near[(cx, cy)].append(v)
        def close(v):
            x, y = P(v); cx, cy = int(x // 450), int(y // 450)
            return any((P(u)[0] - x) ** 2 + (P(u)[1] - y) ** 2 <= 450 ** 2 for dx in (-1, 0, 1) for dy in (-1, 0, 1) for u in near.get((cx + dx, cy + dy), ()))
        if all(close(v) for v in e["ch"]): dead.add(i); n += 1
    return [e for i, e in enumerate(edges) if i not in dead], n

def prune_stub(edges):
    """2 km 未満の行き止まりの枝を落とす"""
    adj = adjacency(edges); dead = {i for i, e in enumerate(edges) if e["km"] < STUB_KM and (len(adj[e["ch"][0]]) == 1 or len(adj[e["ch"][-1]]) == 1)}
    return [e for i, e in enumerate(edges) if i not in dead], len(dead)

def clean(edges, pos, label):
    n0 = len(edges)
    for it in range(30):
        edges = compress(edges); edges, a = prune_dup(edges, pos); edges, b = prune_stub(edges)
        if not a and not b: break
    edges = compress(edges); print(label, "辺", n0, "→", len(edges), "(鎖にまとめ、二重線と行き止まりを落とした)", flush=True); return edges

def largest(edges):
    par = {}
    def find(v):
        while par.setdefault(v, v) != v: par[v] = par[par[v]]; v = par[v]
        return v
    for e in edges: par[find(e["ch"][0])] = find(e["ch"][-1])
    size = collections.Counter()
    for e in edges: size[find(e["ch"][0])] += e["km"]
    top = size.most_common(1)[0][0]; drop = collections.Counter()
    for e in edges:
        if find(e["ch"][0]) != top: drop[name_of(e) or "(名前なし)"] += e["km"]
    print("  最大の連結成分のほかに落とした長さ", round(sum(drop.values()), 1), "km", {n: round(v, 1) for n, v in drop.most_common(12)})
    return [e for e in edges if find(e["ch"][0]) == top]

def nearest(edges, pos, la, lo, kinds, name=""):
    """種別 kinds の辺 (name があれば、路線名がそれで始まる辺) の上で (la, lo) にいちばん近い節点。鎖の途中ならそこで辺を 2 つに分ける。返すのは (節点, 距離 m)"""
    best = (1e18, -1, -1)
    for i, e in enumerate(edges):
        if e["k"] not in kinds or (name and not any(n.startswith(name) for n in set(e["sn"]))): continue
        for j, v in enumerate(e["ch"]):
            d = M(pos[v], (la, lo))
            if d < best[0]: best = (d, i, j)
    d, i, j = best
    if i < 0: return -1, 1e18
    e = edges[i]; v = e["ch"][j]
    if 0 < j < len(e["ch"]) - 1:
        edges[i] = dict(e, ch=e["ch"][:j + 1], km=sum(e["sk"][:j]), sn=e["sn"][:j], sk=e["sk"][:j]); edges.append(dict(e, ch=e["ch"][j:], km=sum(e["sk"][j:]), sn=e["sn"][j:], sk=e["sk"][j:]))
    return v, d

def dp(pts):
    """Douglas-Peucker。pts は (lat, lon) の列"""
    xy = [XY(*p) for p in pts]; keep = [False] * len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        (x1, y1), (x2, y2) = xy[a], xy[b]; dx, dy = x2 - x1, y2 - y1; L2 = dx * dx + dy * dy; mx, mi = -1.0, -1
        for i in range(a + 1, b):
            x, y = xy[i]; t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / L2)) if L2 else 0.0; d = math.hypot(x - x1 - t * dx, y - y1 - t * dy)
            if d > mx: mx, mi = d, i
        if mx > DP_M: keep[mi] = True; st += [(a, mi), (mi, b)]
    return [p for p, k in zip(pts, keep) if k]

def export(edges, pos, named):
    idx = {}; nodes = []; out = []
    def nid(v):
        if v not in idx: idx[v] = len(nodes); nodes.append([round(pos[v][0], 5), round(pos[v][1], 5)])
        return idx[v]
    for e in sorted(edges, key=lambda e: (e["ch"][0], e["ch"][-1])):
        a, b = nid(e["ch"][0]), nid(e["ch"][-1]); pl = dp([pos[v] for v in e["ch"]]); p = []
        for la, lo in pl: p += [round(la, 5), round(lo, 5)]
        out.append({"a": a, "b": b, "k": "m" if e["k"] == "l" else e["k"], "km": round(e["km"], 2), "n": name_of(e), "p": p})
    return {"nodes": nodes, "edges": out, "named": {n: idx[v] for n, v in named.items() if v in idx}}

def routes(g, src):
    """所要時間 (距離 ÷ SPEED。乗り換えは 0) が最短の経路を src から全節点へ。返すのは 節点 → (時間 h, 距離 km, 手前の節点, 辺)"""
    adj = collections.defaultdict(list)
    for i, e in enumerate(g["edges"]): adj[e["a"]].append((e["b"], i)); adj[e["b"]].append((e["a"], i))
    best = {src: (0.0, 0.0, -1, -1)}; hq = [(0.0, src)]
    while hq:
        t, u = heapq.heappop(hq)
        if t > best[u][0]: continue
        for v, i in adj[u]:
            e = g["edges"][i]; nt = t + (e["km"] / SPEED[e["k"]] if e["k"] in SPEED else 0.0)
            if v not in best or nt < best[v][0]: best[v] = (nt, best[u][1] + e["km"], u, i); heapq.heappush(hq, (nt, v))
    return best

def via(g, best, dst):
    """経路の上にある名前つき節点と、種別ごとの km"""
    rev = collections.defaultdict(list)
    for n, v in g["named"].items(): rev[v].append(n)
    names = []; km = collections.Counter(); lines = []; u = dst
    while u >= 0 and u in best:
        names += rev.get(u, []); _, _, p, i = best[u]
        if i >= 0:
            e = g["edges"][i]; km[e["k"]] += e["km"]
            if e["n"] and (not lines or lines[-1] != e["n"]): lines.append(e["n"])
        u = p
    return names[::-1], {k: round(v, 1) for k, v in km.items()}, lines[::-1]

def feeders(acc, mw, gnode):
    """IC のランプが国道・主要地方道に直接は付かず、一般県道や市町道に付いている所で、ランプの端から国道・主要地方道までの短い道 (3 km まで) を OSM の節点をたどって探す。返すのは way の形にした道の一覧"""
    adj = collections.defaultdict(list); at = {}; name = {}
    for w in acc:
        g = [(q["lat"], q["lon"]) for q in w["geometry"]]; ids = w["nodes"]
        for i, n in enumerate(ids): at[n] = g[i]; name.setdefault(n, w["tags"].get("name", ""))
        for i in range(1, len(ids)): d = M(g[i - 1], g[i]); adj[ids[i - 1]].append((ids[i], d)); adj[ids[i]].append((ids[i - 1], d))
    S, W, N, E = BB_TOC; src = sorted({n for w in mw for n in w["nodes"] if n in adj}); out = []; done = []
    direct = [(q["lat"], q["lon"]) for w in mw for n, q in zip(w["nodes"], w["geometry"]) if n in gnode]
    for s in src:
        if not (S <= at[s][0] <= N and W <= at[s][1] <= E) or s in gnode or any(M(at[s], q) < 1000 for q in direct + done): continue
        dist = {s: 0.0}; prev = {}; hq = [(0.0, s)]; hit = None
        while hq:
            d, u = heapq.heappop(hq)
            if d > dist[u]: continue
            if u in gnode: hit = u; break
            for v, L in adj[u]:
                if d + L <= 3000 and d + L < dist.get(v, 1e18): dist[v] = d + L; prev[v] = u; heapq.heappush(hq, (d + L, v))
        if hit is None: continue
        path = [hit]
        while path[-1] != s: path.append(prev[path[-1]])
        out.append({"id": -s, "nodes": path, "geometry": [{"lat": at[n][0], "lon": at[n][1]} for n in path], "tags": {"name": name.get(path[len(path) // 2], "")}}); done.append(at[s])
    return out

def build_road(mw, gen, acc, gw, miss):
    G = Graph(); refname = lambda t, pre: pre + "・".join(r for r in t.get("ref", "").split(";") if r.isdigit()) + "号" if any(r.isdigit() for r in t.get("ref", "").split(";")) else t.get("name", "")
    for w in sorted(gen, key=lambda w: (not w["tags"]["highway"].startswith("trunk"), w["id"])):
        t = w["tags"]; hw = t["highway"]; G.add_way("g", "t" if hw.startswith("trunk") else "p", "" if hw.endswith("_link") else refname(t, "国道") if hw == "trunk" else t.get("name") or refname(t, "県道"), w)
    gnode = G.osm.get("g", {}); nshare = 0; fd = feeders(acc, mw, gnode)
    for w in fd: G.add_way("g", "p", w["tags"]["name"], w)
    print("道路: IC から国道・主要地方道までの つなぎの道", len(fd), "本", round(sum(M((a["lat"], a["lon"]), (b["lat"], b["lon"])) for w in fd for a, b in zip(w["geometry"], w["geometry"][1:])) / 1000, 1), "km")
    for w in sorted(mw, key=lambda w: (w["tags"]["highway"] != "motorway", w["id"])):
        t = w["tags"]; link = t["highway"] != "motorway"; force = {i: gnode[i] for i in w["nodes"] if i in gnode}; nshare += len(force)
        G.add_way("m", "l" if link else "m", "" if link else t.get("name", ""), w, force)
    pos, edges = G.finish(); print("道路: 高速の way", len(mw), "一般道の way", len(gen), "寄せた節点", len(pos), "辺", len(edges), "高速と一般道が共有する OSM 節点", nshare, flush=True)
    edges = clean(edges, pos, "道路"); edges = split_names(compress(largest(edges)), "m")
    named = {}
    for g in gw:
        if g["kind"] != "IC": continue
        v, d = nearest(edges, pos, g["lat"], g["lon"], "m")
        if d <= 3000: named[g["n"]] = v
        else: miss.append((g["n"], round(d)))
    for n, la, lo, line in ROAD_IN:
        v, d = nearest(edges, pos, la, lo, "m", line); named[n] = v; print("道路", n, "→ 節点まで", round(d), "m", pos[v])
    return export(edges, pos, named)

def load_rail():
    """国土数値情報 鉄道 (N02) の鉄道区間のうち、範囲にかかる普通鉄道 (JR と私鉄・第三セクター) を way の形で返す。地下鉄・路面電車・モノレール・新交通・ケーブルカーは入れない"""
    p = os.path.join(WORK, os.path.basename(N02_URL))
    if not os.path.exists(p) or os.path.getsize(p) < 10 ** 6:
        raw = urllib.request.urlopen(urllib.request.Request(N02_URL, headers={"User-Agent": "geo-fetch/1.0"}), timeout=300).read(); open(p, "wb").write(raw); print("fetch", os.path.basename(p), len(raw), "bytes", flush=True)
    z = zipfile.ZipFile(p); S, W, N, E = BB_OUT; out = []; skip = collections.Counter()
    for f in json.loads(z.read(next(n for n in z.namelist() if n.startswith("UTF-8/") and n.endswith("RailroadSection.geojson"))))["features"]:
        g = f["geometry"]; a = f["properties"]; kind, line, op = a["N02_001"], a["N02_003"], a["N02_004"]
        for co in ([g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]):
            if len(co) < 2 or not any(S <= y <= N and W <= x <= E for x, y in co): continue
            why = "普通鉄道でない" if kind not in ("11", "12") else "地下鉄" if op in SUBWAY else "東海道新幹線" if line == "東海道新幹線" else ""
            if why: skip[why] += 1; continue   # 東海道新幹線は東京駅から南へ出ていくだけなので入れない
            name = line if "新幹線" in line else "JR" + line if op.endswith("旅客鉄道") else SHORT.get(op, op) + ("" if line.startswith(SHORT.get(op, op)) else line)
            out.append({"id": len(out), "k": "s" if a["N02_002"] == "1" else "r", "ns": "s" if a["N02_002"] == "1" else "r:" + op, "name": name, "nodes": [(round(y, 5), round(x, 5)) for x, y in co], "geometry": [{"lat": y, "lon": x} for x, y in co]})
    st = collections.defaultdict(list)   # 駅のグループ (同じ名前で 300 m 以内の駅) → [(名前空間, lat, lon)]。新幹線は入れない (乗り換えは主な駅だけにするため)
    for f in json.loads(z.read(next(n for n in z.namelist() if n.startswith("UTF-8/") and n.endswith("Station.geojson"))))["features"]:
        g = f["geometry"]; a = f["properties"]; co = g["coordinates"] if g["type"] == "LineString" else g["coordinates"][0]; x, y = co[len(co) // 2]
        if a["N02_001"] in ("11", "12") and a["N02_004"] not in SUBWAY and a["N02_002"] != "1" and S <= y <= N and W <= x <= E: st[a["N02_005g"]].append(("r:" + a["N02_004"], y, x))
    print("鉄道: 範囲にかかる区間", len(out), "除いた区間", dict(skip)); return out, [v for v in st.values() if len({q[0] for q in v}) > 1]

def build_rail(rail, stations, gw, miss):
    G = Graph(); nx = 0
    for w in rail: G.add_way(w["ns"], w["k"], w["name"], w)
    for grp in stations:   # 会社の違う線は、同じ駅 (同じ名前で 300 m 以内) でだけつなぐ
        c = [v for v in (G.near(ns, la, lo, 300) for ns, la, lo in grp) if v >= 0]
        for v in c[1:]: G.merge(c[0], v); nx += 1
    print("鉄道: 会社の違う線をつないだ駅", nx)
    pos, edges = G.finish(); print("鉄道: 寄せた節点", len(pos), "辺", len(edges), flush=True)
    edges = split_names(clean(edges, pos, "鉄道"), "rs"); named = {}
    for n, la, lo in TRANSFER:
        (a, da), (b, db) = nearest(edges, pos, la, lo, "s"), nearest(edges, pos, la, lo, "r")
        if da > 1000 or db > 1000: miss.append(("乗り換え " + n, round(da), round(db))); continue
        km = M(pos[a], pos[b]) / 1000; edges.append({"ch": [a, b], "k": "x", "km": km, "sn": [n], "sk": [km]})
    edges = largest(edges)
    for g in gw:
        if g["kind"] == "IC": continue
        v, d = nearest(edges, pos, g["lat"], g["lon"], "s" if g["kind"] == "新幹線" else "r", "東武" if g["n"].startswith("東武") else "JR" if g["n"].startswith("JR") else "")
        if d <= 3000: named[g["n"]] = v
        else: miss.append((g["n"], round(d)))
    for n, la, lo, k in RAIL_IN:
        v, d = nearest(edges, pos, la, lo, k)
        if d <= 3000: named[n] = v
        else: miss.append((n, round(d)))
    return export(edges, pos, named)

def main():
    os.makedirs(WORK, exist_ok=True); gw = json.load(open(os.path.join(DATA, "tourism.json"), encoding="utf-8"))["gateways"]; miss = []
    mw = load("mw", '[highway~"^motorway(_link)?$"]', BB_OUT, 2, 2); gen = load("gen", '[highway~"^(trunk|primary)(_link)?$"]', BB_TOC, 2, 2)
    rail, stations = load_rail()
    acc = fetch("acc_0", '[out:json][timeout:240];way[highway=motorway_link](%.4f,%.4f,%.4f,%.4f)->.l;way(around.l:2000)[highway~"^(secondary|tertiary|unclassified)(_link)?$"];out body geom qt;' % BB_TOC)
    road = build_road(mw, gen, [w for w in acc if w.get("type") == "way"], gw, miss); railg = build_rail(rail, stations, gw, miss)
    osm_day = json.load(open(os.path.join(WORK, "mw_0.json"), encoding="utf-8")).get("osm3s", {}).get("timestamp_osm_base", "")[:10]
    out = {"source": "道路: OpenStreetMap (Overpass API、%s 時点) © OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright ／ 鉄道: 国土数値情報 鉄道データ N02 2023 年度版 (国土交通省、2023-12-31 時点、CC BY 4.0) https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2023.html を加工" % osm_day,
           "note": "道路は OSM の highway=motorway(_link)・trunk・primary、鉄道は N02 の普通鉄道 (地下鉄・路面電車・モノレール・新交通を除く) の線を、約 %d m 以内の点どうしで 1 節点に寄せ (上下線・並行する線は 1 本)、次数 2 の節点を鎖にまとめて折れ線を約 %d m の許容で間引いたグラフ。位置の精度は 200〜300 m。外側 (緯度 %.2f〜%.2f、経度 %.2f〜%.2f) は高速道路と鉄道だけ、栃木県の範囲 (緯度 %.2f〜%.2f、経度 %.2f〜%.2f) は国道 (t) と主要地方道 (p) も入る。k: m 高速道路・自動車専用道路 (ランプを含む) / t 国道 / p 主要地方道 (IC から国道・主要地方道までをつなぐ短い一般県道・市町道も p) / r 在来線・私鉄 / s 新幹線 / x 新幹線と在来線の乗り換え (%s だけ。p は両端の 2 点)。高速道路と一般道は IC の出入口でだけ、会社の違う鉄道は同じ駅でだけつながる。km は線に沿った長さ (p の折れ線の長さより数 %% 長い)。同じ a・b の辺が 2 本あることがある。speed は所要時間を出すための目安の速さ (km/h) で、実測ではない。named は IC・駅・入口にいちばん近い節点 (IC と道路の入口は高速道路の本線、新幹線の駅と 入口:東京・さいたま・福島 は新幹線の線路、入口:前橋 は高崎駅の在来線側、入口:水戸 は水戸駅)。" % (R_SNAP, DP_M, BB_OUT[0], BB_OUT[2], BB_OUT[1], BB_OUT[3], BB_TOC[0], BB_TOC[2], BB_TOC[1], BB_TOC[3], "・".join(n for n, _, _ in TRANSFER)),
           "speed": SPEED, "road": road, "rail": railg}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # ---- 確かめ ----
    for key, g in (("road", road), ("rail", railg)):
        km = collections.Counter(); npt = 0
        for e in g["edges"]: km[e["k"]] += e["km"]; npt += len(e["p"]) // 2
        print(key, "節点", len(g["nodes"]), "辺", len(g["edges"]), "折れ線の点", npt, "名前つき", len(g["named"]), "総延長 km", {k: round(v) for k, v in sorted(km.items())})
        dst = [n for n in g["named"] if not n.startswith("入口:")]
        for s in [n for n in g["named"] if n.startswith("入口:")]:
            best = routes(g, g["named"][s]); bad = [n for n in dst if g["named"][n] not in best]
            print(" ", s, "から届く", len(dst) - len(bad), "/", len(dst), "届かない: " + "、".join(bad) if bad else "")
            for n in {"road": ("宇都宮IC", "真岡IC", "那須IC", "日光IC", "足利IC"), "rail": ("宇都宮駅", "東武日光駅", "JR日光駅", "鬼怒川温泉駅", "足利市駅", "佐野駅")}[key]:
                if n in g["named"] and g["named"][n] in best:
                    t, d = best[g["named"][n]][:2]; nm, kk, ln = via(g, best, g["named"][n]); print("    →", n, "%.1f km %.0f 分" % (d, t * 60), kk, "経由", "・".join(x for x in nm[1:-1] if x != n) or "-", "/", "→".join(ln))
    print("named に入らなかったもの:", miss or "なし"); print("書き出し", OUT, os.path.getsize(OUT), "bytes")

if __name__ == "__main__": main()
