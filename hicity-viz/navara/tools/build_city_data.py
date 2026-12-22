#!/usr/bin/env python3
"""Navara版の city.json を作る。座標はすべて ENU[m](原点 = HICity中心・地表の楕円体高 H0)に統一する。
   使い方: python3 build_city_data.py <作業フォルダ> <出力 city.json>
   作業フォルダの中身(fetch_inputs.py で取得): hic.json area.json(ダッシュボードの埋込データ) / rel/*.xml osm/*.xml(OSM API 0.6)
   / terr/14_x_y.t(Re:Earth Terrain) / bld.pkl(PLATEAU建物属性) / kei56-1.png(都市計画素案 計画図 56dpi)"""
import sys, os, json, math, glob, gzip, struct, pickle, collections
import xml.etree.ElementTree as ET
import numpy as np
from scipy.interpolate import LinearNDInterpolator, interp1d
from scipy.ndimage import gaussian_filter1d
from scipy.optimize import minimize
from scipy.spatial import cKDTree
W, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0, H0 = 139.7555, 35.5482, 40.15
A, F = 6378137.0, 1 / 298.257223563; E2 = F * (2 - F)

def ecef(lon, lat, h):
    lo, la = np.radians(lon), np.radians(lat); n = A / np.sqrt(1 - E2 * np.sin(la) ** 2)
    return np.stack([(n + h) * np.cos(la) * np.cos(lo), (n + h) * np.cos(la) * np.sin(lo), (n * (1 - E2) + h) * np.sin(la)], -1)
_o = ecef(LON0, LAT0, H0); _lo, _la = math.radians(LON0), math.radians(LAT0)
R = np.array([[-math.sin(_lo), math.cos(_lo), 0],
              [-math.sin(_la) * math.cos(_lo), -math.sin(_la) * math.sin(_lo), math.cos(_la)],
              [math.cos(_la) * math.cos(_lo), math.cos(_la) * math.sin(_lo), math.sin(_la)]])
def enu(lon, lat, h): return (ecef(np.asarray(lon, float), np.asarray(lat, float), np.asarray(h, float)) - _o) @ R.T
# 平面近似の逆変換(数km範囲で十分): ENU xy -> lon,lat
_mx = (enu(LON0 + .001, LAT0, H0)[0]) / .001; _my = (enu(LON0, LAT0 + .001, H0)[1]) / .001
def lonlat(x, y):
    lat = LAT0 + np.asarray(y, float) / _my
    return LON0 + np.asarray(x, float) / (_mx * np.cos(np.radians(lat)) / math.cos(_la)), lat

# ---- 地形(quantized-mesh)
def zz(v): return (v >> 1) ^ -(v & 1)
P = []
for f in glob.glob(f'{W}/terr/14_*.t'):
    b = open(f, 'rb').read(); b = gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b
    _, tx, ty = os.path.basename(f)[:-2].split('_'); d = 180 / 2 ** 14; x0, y0 = -180 + int(tx) * d, -90 + int(ty) * d
    hmin, hmax = struct.unpack_from('<2f', b, 24); n = struct.unpack_from('<I', b, 88)[0]
    q = np.frombuffer(b, '<u2', 3 * n, 92).astype(np.int64).reshape(3, n); q = np.cumsum(zz(q), 1) / 32767
    P.append(np.c_[x0 + q[0] * d, y0 + q[1] * d, hmin + q[2] * (hmax - hmin)])
P = np.vstack(P); _, ix = np.unique(np.round(P[:, :2], 7), axis=0, return_index=True); P = P[ix]
_T = LinearNDInterpolator(P[:, :2], P[:, 2])
def ground(lon, lat):
    h = _T(np.asarray(lon, float), np.asarray(lat, float)); return np.where(np.isnan(h), 37.0, h)
def drape(xy, off=0.0):                      # ENU xy -> ENU xyz(地表+off)
    lo, la = lonlat(xy[:, 0], xy[:, 1]); return enu(lo, la, ground(lo, la) + off)

hic = json.load(open(f'{W}/hic.json')); area = json.load(open(f'{W}/area.json')); fit = hic['fit']
th = math.radians(fit['theta']); C, S = math.cos(th), math.sin(th)
def old2enu(a):                               # 旧ダッシュボード座標 -> ENU xy
    a = np.asarray(a, float).reshape(-1, 2) - [fit['dx'], fit['dy']]
    x, y = C * a[:, 0] + S * a[:, 1], -S * a[:, 0] + C * a[:, 1]
    return enu(LON0 + x / fit['mlon'], LAT0 + y / fit['mlat'], np.full(len(a), H0))[:, :2]
def kf2enu(a):                                # K-field(旧座標) -> ENU。ヒート/軌跡/平面図用
    return old2enu(a)
IFC = json.load(open(f'{W}/fit_ifc.json')); ia = math.radians(IFC[0]); IC, IS = math.cos(ia), math.sin(ia)
def ifc2enu(a):                               # IFC図面 -> ENU(PLATEAU外形との重なりで再フィット)
    a = np.asarray(a, float).reshape(-1, 2) - [20, -25]
    return np.c_[IC * a[:, 0] - IS * a[:, 1] + 20 + IFC[1], IS * a[:, 0] + IC * a[:, 1] - 25 + IFC[2]]
plan2enu = old2enu if hic.get('plansAligned') else ifc2enu   # index.html側で補正済みなら旧座標として扱う
def dm(p, k=10):                              # 差分符号化した整数列(1/k m)
    q = np.rint(np.asarray(p) * k).astype(int); q[1:] -= q[:-1].copy(); return q.ravel().tolist()
def simplify(p, tol):
    keep = np.zeros(len(p), bool); keep[[0, -1]] = True; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        v = p[b] - p[a]; L = np.linalg.norm(v); q = p[a + 1:b] - p[a]
        e = np.linalg.norm(q - np.outer(q @ v / max(L * L, 1e-9), v), axis=1) if L > 1e-6 else np.linalg.norm(q, axis=1)
        i = int(np.argmax(e))
        if e[i] > tol: i += a + 1; keep[i] = True; st += [(a, i), (i, b)]
    return p[keep]
out = {'origin': [LON0, LAT0, H0]}

# ---- 図面・ヒート・軌跡
plans = []
for k, b in hic['plans'].items():
    st = []
    for s, g in b['storeys'].items():
        r = {'n': s, 'z': g['z']}
        for t in ('slab', 'wall', 'glass', 'stair'):
            r[t] = [dm(plan2enu(p), 100) for p in g.get(t, []) if len(p) > 2]
        st.append(r)
    plans.append({'id': k, 'st': st})
out['plans'] = plans
cell = hic['heat']['cell']; u = kf2enu([[0, 0], [1, 0], [0, 1]]); out['kf'] = {'o': u[0].round(3).tolist(), 'x': (u[1] - u[0]).round(6).tolist(), 'y': (u[2] - u[0]).round(6).tolist()}
out['heat'] = {'cell': cell, 'floors': hic['heat']['floors'], 'heat': hic['heat']['heat'], 'hourly': hic['heat']['hourly']}
tr = {}
for d, t in hic['traj'].items():
    tr[d] = []
    for v in t.values():
        p = np.array(v['p'], int); q = p.copy(); q[1:] -= p[:-1]; tr[d].append([v['g'][0], v['n'], q.T.ravel().tolist()])
out['traj'] = tr

# ---- 路線
def parse(p):
    r = ET.parse(p).getroot(); return ({n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in r.iter('node')},
        {w.get('id'): ([n.get('ref') for n in w.findall('nd')], {t.get('k'): t.get('v') for t in w.findall('tag')}) for w in r.iter('way')},
        {n.get('id'): {t.get('k'): t.get('v') for t in n.findall('tag')} for n in r.iter('node')}, {x.get('id'): x for x in r.iter('relation')})
# 駅ごとのレール高さ[m, 地表比]。OSMのlevel/layerと公開情報から推定(実測ではない)
RAIL_H = {('main_dn', '京急蒲田'): 16, ('main_up', '京急蒲田'): 9, ('kuko_dn', '京急蒲田'): 16, ('kuko_up', '京急蒲田'): 9, '糀谷': 8, '大鳥居': -13, '穴守稲荷': 0.6,
          ('kuko', '天空橋'): -17, ('mono', '天空橋'): -9, ('kuko', '羽田空港第3ターミナル'): -16, ('mono', '羽田空港第3ターミナル'): 13, '羽田空港第1・第2ターミナル': -19,
          '羽田空港第1ターミナル': -13, '羽田空港第2ターミナル': -13, '整備場': 6, '新整備場': -8, '昭和島': 7, '流通センター': 9, '大井競馬場前': 10,
          '梅屋敷': 9, '大森町': 9, '平和島': 8, '大森海岸': 8, '立会川': 8, '鮫洲': 8, '青物横丁': 8, '川崎': 0.6, '雑色': 9, '六郷土手': 8,
          ('ikegami', '蒲田'): 6.5, ('tamagawa', '蒲田'): 6.5, ('oimachi', '大井町'): 9, ('rinkai_dn', '大井町'): -24, ('rinkai_up', '大井町'): -31}
def tag_h(t):
    try: ly = int(float((t.get('layer') or '0').split(';')[0]))
    except ValueError: ly = 0
    if t.get('tunnel') not in (None, 'no'): return {0: -8, -1: -10, -2: -16, -3: -24, -4: -28, -5: -31}.get(ly, -16)
    if t.get('bridge') not in (None, 'no'): return {0: 7, 1: 8, 2: 10, 3: 15}.get(ly, 9)
    return 0.6
LINES = [('kuko', '京急空港線', '#4fc3f7', [('dn', 3340251), ('up', 9499448)]), ('main', '京急本線', '#ff6b6b', [('dn', 9498719), ('up', 1994313)]),
         ('mono', '東京モノレール', '#7c9cff', [('dn', 3417174), ('up', 9251462)]), ('keihin', 'JR京浜東北線', '#38d6b0', [('dn', 5195691), ('up', 5195692)]),
         ('tamagawa', '東急多摩川線', '#c77dff', [('dn', 5375679), ('up', 9343886)]), ('ikegami', '東急池上線', '#ff9ecf', [('dn', 9342007), ('up', 9342008)]),
         ('oimachi', '東急大井町線', '#ffb74d', [('dn', 9341647), ('up', 9341649)]), ('rinkai', 'りんかい線', '#5ad1ff', [('dn', 7963668), ('up', 3304256)])]
BB = (139.650, 35.528, 139.8, 35.618); inbb = lambda p: BB[0] < p[0] < BB[2] and BB[1] < p[1] < BB[3]
lines = []; geo = {}
def chain(N, WY, rel):
    ws = [WY[m.get('ref')] for m in rel.findall('member') if m.get('type') == 'way' and m.get('role') in ('', 'forward', 'backward') and m.get('ref') in WY]
    ws = [(n, t) for n, t in ws if t.get('railway') not in ('platform',) and not t.get('public_transport')]
    segs = []; cur = []
    for i, (n, t) in enumerate(ws):
        n = list(n)
        if cur:
            if n[0] == cur[-1][0]: pass
            elif n[-1] == cur[-1][0]: n.reverse()
            elif len(cur) and n[0] == cur[0][0]: cur.reverse()
            elif len(cur) and n[-1] == cur[0][0]: cur.reverse(); n.reverse()
            else: segs.append(cur); cur = []
        cur += [(x, t) for x in (n[1:] if cur else n)]
    segs.append(cur)
    # 途切れは端点が近い順に連結
    base = max(segs, key=len); rest = [s for s in segs if s is not base]
    for _ in range(len(rest)):
        best = None
        for s in rest:
            for e in (0, 1):
                for r in (0, 1):
                    a = N[base[-1 if e else 0][0]]; b = N[s[0 if r == 0 else -1][0]]
                    dd = math.hypot((a[0] - b[0]) * 90500, (a[1] - b[1]) * 111000)
                    if best is None or dd < best[0]: best = (dd, s, e, r)
        if not best or best[0] > 120: break
        _, s, e, r = best; rest.remove(s)
        base = base + (s if r == 0 else s[::-1]) if e else (s[::-1] if r == 0 else s) + base
    return base
for lid, name, col, dirs in LINES:
    L = {'id': lid, 'n': name, 'c': col, 'd': {}}
    for dn, rid in dirs:
        N, WY, NT, RL = parse(f'{W}/rel/{rid}.xml'); rel = RL[str(rid)]
        ch = [(N[i], t) for i, t in chain(N, WY, rel) if i in N]; ch = [c for c in ch if inbb(c[0])]
        ll = np.array([c[0] for c in ch]); th_ = np.array([tag_h(c[1]) for c in ch])
        stops = [(NT[m.get('ref')].get('name', ''), N[m.get('ref')]) for m in rel.findall('member') if m.get('type') == 'node' and m.get('role', '').startswith('stop') and m.get('ref') in N]
        stops = [(n.replace('東京国際空港', ''), p) for n, p in stops if inbb(p)]
        g = ground(ll[:, 0], ll[:, 1]); xy = enu(ll[:, 0], ll[:, 1], np.full(len(ll), H0))[:, :2]
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]; k = np.r_[True, np.diff(s) > .05]; s, xy, ll, th_, g = s[k], xy[k], ll[k], th_[k], g[k]
        n = max(int(s[-1] / 10), 2); t = np.linspace(0, s[-1], n)
        X = np.c_[np.interp(t, s, xy[:, 0]), np.interp(t, s, xy[:, 1])]; lo, la = lonlat(X[:, 0], X[:, 1]); gg = gaussian_filter1d(ground(lo, la), 8)
        h = th_[np.clip(np.searchsorted(s, t), 0, len(s) - 1)].astype(float)
        st = []; w = np.zeros(n); hs = np.zeros(n)
        for nm, p in stops:
            q = enu(p[0], p[1], H0)[:2]; j = int(np.argmin(np.linalg.norm(X - q, axis=1)))
            if np.linalg.norm(X[j] - q) > 80: continue
            nm = nm.replace('駅', ''); hh = RAIL_H.get((f'{lid}_{dn}', nm), RAIL_H.get((lid, nm), RAIL_H.get(nm)))
            if hh is None: hh = float(np.median(h[max(0, j - 6):j + 7]))
            st.append([nm, j, hh]); r = np.abs(np.arange(n) - j) <= 11; h[r] = hh
        h = gaussian_filter1d(h, 9)
        for nm, j, hh in st: ww = np.exp(-(np.maximum(np.abs(np.arange(n) - j) - 9, 0) / 7.) ** 2); h = h * (1 - ww) + hh * ww
        Z = enu(lo, la, gg + h)[:, 2]; Q = np.c_[X, Z]; geo[(lid, dn)] = (Q, st, t, h)
        st.sort(key=lambda a: a[1]); L['d'][dn] = {'step': round(float(t[1]), 4), 'p': dm(Q), 's': [[a, round(float(t[b]), 1), round(float(c), 1)] for a, b, c in st]}
        print(name, dn, f'{t[-1]/1000:.2f}km', [(a, round(float(t[b]) / 1000, 2), c) for a, b, c in st])
    lines.append(L)
out['lines'] = lines

# ---- 新空港線 第1期: 都市計画素案 計画図の着色範囲から中心線を抽出し、現・東急多摩川線に重ねて位置合わせ
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
im = np.asarray(Image.open(f'{W}/kei56-1.png').convert('RGB')).astype(int)[:1600]
m = (im[..., 0] > 200) & (im[..., 1] < 175) & (im[..., 2] < 175) & (im[..., 1] > 80)
cx = np.arange(398, 3330, 12); cx = cx[[m[:, x].sum() > 4 for x in cx]]; cy = np.array([np.median(np.nonzero(m[:, x])[0]) for x in cx]); wide = np.array([m[:, x].sum() for x in cx])
px = np.c_[cx, -cy] * .625                                     # 150m = 240px
tm = geo[('tamagawa', 'dn')][0][:, :2]; tm2 = geo[('tamagawa', 'up')][0][:, :2]; tree = cKDTree(np.vstack([tm, tm2])); W1 = cx < 1950
def mv(q): c, s = math.cos(q[2]), math.sin(q[2]); p = px * q[3]; return np.c_[c * p[:, 0] - s * p[:, 1] + q[0], s * p[:, 0] + c * p[:, 1] + q[1]]
kst = enu(139.71515, 35.56200, H0)[:2]                           # 東急蒲田駅付近を初期値に
i0 = int(np.argmin(np.abs(cx - 2200)))
q0 = np.r_[kst - px[i0], 0, 1]
best = min((minimize(lambda q: np.mean(np.minimum(tree.query(mv(np.r_[q[:2], q[2] / 100, 1 + q[3] / 1000])[W1])[0], 60) ** 2) + q[3] ** 2 * .01, np.r_[q0[:2] + [ax, ay], 0, 0], method='Nelder-Mead', options={'maxiter': 1500, 'maxfev': 1500})
            for ax in (-60, 0, 60) for ay in (-30, 30)), key=lambda r: r.fun)
q = np.r_[best.x[:2], best.x[2] / 100, 1 + best.x[3] / 1000]; al = mv(q); print('新空港線 図面合わせ RMS[m]', round(float(np.sqrt(np.mean(tree.query(al[W1])[0] ** 2))), 2), 'rot°', round(math.degrees(q[2]), 2), 'scale', round(q[3], 4))
al[:, 1] = gaussian_filter1d(al[:, 1], 2); 
s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(al, axis=0), axis=1))]; n = int(s[-1] / 10); t = np.linspace(0, s[-1], n); X = np.c_[np.interp(t, s, al[:, 0]), np.interp(t, s, al[:, 1])]
# 縦断面図(17頁)の読み取り: 事業区間1.7kmの端から [距離m, レール深さm]。鉛直はシールド外径約11mを尺度にした概略値
end = t[-1]; L0 = end - 1700
prof = [(0, .6), (L0 + 165, .6), (L0 + 330, -6), (L0 + 580, -17), (L0 + 720, -22), (L0 + 910, -23), (L0 + 1150, -31), (L0 + 1250, -32), (L0 + 1450, -30), (end, -29)]
h = np.interp(t, *zip(*prof)); h = gaussian_filter1d(h, 5); lo, la = lonlat(X[:, 0], X[:, 1]); gg = gaussian_filter1d(ground(lo, la), 6)
Z = enu(lo, la, gg + h)[:, 2]; ph1 = np.c_[X, Z]
kmk = tm[np.argmin(np.linalg.norm(tm - geo[('tamagawa', 'dn')][0][geo[('tamagawa', 'dn')][1][-1 if geo[('tamagawa', 'dn')][1][-1][0] == '蒲田' else 0][1], :2], axis=1))]
i_k = int(np.argmin(np.linalg.norm(X - kmk, axis=1))); i_n = n - 9
out['shin1'] = {'step': float(t[1]), 'p': dm(ph1), 's': [['蒲田(地下)', round(float(t[i_k]), 1), -23], ['蒲田新駅(仮称)', round(float(t[i_n]), 1), -29]],
                'sec': [['地平', round(L0), round(L0 + 165)], ['掘割', round(L0 + 165), round(L0 + 330)], ['開削', round(L0 + 330), round(L0 + 955)], ['シールド', round(L0 + 955), round(L0 + 1577)], ['開削(新駅)', round(L0 + 1577), round(end)]]}
print('第1期 図上延長', round(end), 'm / 蒲田', round(t[i_k]), '新駅', round(t[i_n]))
# 第2期(構想): 線形は未公表。新駅から環八・空港線沿いに進み、大鳥居駅の手前で京急空港線に合流する想定
K, Ks, Kt, Kh = geo[('kuko', 'dn')]; jo = [a for a in Ks if a[0] == '大鳥居'][0][1]; jk = [a for a in Ks if a[0] == '糀谷'][0][1]
j1 = jo - 22; a, b = ph1[-1, :2], K[jk - 25, :2]; d0 = ph1[-1, :2] - ph1[-6, :2]; d0 /= np.linalg.norm(d0); d1 = K[jk - 20, :2] - K[jk - 30, :2]; d1 /= np.linalg.norm(d1); dd = np.linalg.norm(b - a)
u = np.linspace(0, 1, 60)[:, None]; bz = (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * (a + d0 * dd * .35) + 3 * (1 - u) * u ** 2 * (b - d1 * dd * .4) + u ** 3 * b
Y = np.vstack([bz, K[jk - 24:j1 + 1, :2]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Y, axis=0), axis=1))]; n = int(s[-1] / 10); t = np.linspace(0, s[-1], n); X = np.c_[np.interp(t, s, Y[:, 0]), np.interp(t, s, Y[:, 1])]
h = np.interp(t, [0, 300, t[-1] - 700, t[-1] - 60, t[-1]], [-29, -30, -27, Kh[j1] - 1, Kh[j1]]); h = gaussian_filter1d(h, 5); lo, la = lonlat(X[:, 0], X[:, 1])
ph2 = np.c_[X, enu(lo, la, gaussian_filter1d(ground(lo, la), 6) + h)[:, 2]]; out['shin2'] = {'step': float(t[1]), 'p': dm(ph2)}; print('第2期(想定)', round(t[-1]), 'm')

# ---- 駅ホーム(OSM実形状) + 高さ
PL = {'kamata': ('蒲田', {'778980387': ('1・2番線 (JR)', 1.1), '778980388': ('3・4番線 (JR)', 1.1)}),
      'keikyu': ('京急蒲田', {'234765263': ('1・2番線 下り(3F)', 17), '1210734179': ('3番線 切欠き(3F)', 17), '873331485': ('4・5番線 上り(2F)', 10), '1210734180': ('6番線 切欠き(2F)', 10)}),
      'kojiya': ('糀谷', {'234753102': ('1番線', 9), '234753125': ('2番線', 9)}), 'otorii': ('大鳥居', {'896080020': ('1番線', -12), '896080019': ('2番線', -12)}),
      'anamori': ('穴守稲荷', {'253834047': ('1番線', 1.6), '253834046': ('2番線', 1.6)}),
      'tenku': ('天空橋', {'688072498': ('京急 1番線', -16), '688072499': ('京急 2番線', -16), '688072500': ('モノレール', -8), '688072501': ('モノレール', -8)}),
      't3': ('羽田空港第3ターミナル', {'84172554': ('モノレール 1番線', 14), '84172555': ('モノレール 2番線', 14), '677914274': ('京急 1番線', -15), '677914273': ('京急 2番線', -15)}),
      't12': ('羽田空港第1・第2ターミナル', {'679769442': None, '687867326': None, '687868369': None}),
      'omori': ('大森', {'179242077': ('1・2番線', 1.1)}),
      'oimachi': ('大井町', {'1001877921': ('JR 1・2番線', 1.1), '692815613': ('東急大井町線', 10), '1556867129': ('りんかい線 1番線', -23), '1556867130': ('りんかい線 2番線', -30)}),
      'omorimachi': ('大森町', {'234835453': ('ホーム', 10), '234835459': ('ホーム', 10)}), 'umeyashiki': ('梅屋敷', {'234835450': ('ホーム', 10), '234835452': ('ホーム', 10)}),
      'heiwa': ('平和島', {'187708712': ('1・2番線', 9), '187708713': ('3・4番線', 9)}), 'showa': ('昭和島', {'1363836420': ('1・2番線', 8), '1363836421': ('3・4番線', 8)})}
T12 = {}
stations = {}
for key, (nm, ids) in PL.items():
    N, WY, NT, _ = parse(f'{W}/osm/{key}.xml'); pf = []; ent = []
    for wid, v in ids.items():
        nd, tg = WY[wid]; ll = np.array([N[i] for i in nd]); g0 = float(np.mean(ground(ll[:, 0], ll[:, 1])))
        if v is None:                       # 羽田T1/T2: 所在位置で京急/モノレールを判別
            c = ll.mean(0); v = ('モノレール', -12) ; v = ('京急 1・2番線', -18) if wid == '679769442' else v
        z = enu(ll[:, 0], ll[:, 1], np.full(len(ll), g0 + v[1])); pf.append({'n': v[0], 'h': v[1], 'z': round(float(z[:, 2].mean()), 2), 'p': dm(simplify(z[:, :2], .15), 100)})
    for i, t in NT.items():
        if t.get('railway') in ('subway_entrance', 'train_station_entrance') or t.get('entrance') == 'main' and t.get('railway'): 
            p = enu(*N[i], float(ground(*N[i]))); ent.append([t.get('ref') or t.get('name') or '出入口', *[round(float(a), 1) for a in p]])
    bl = []
    for wid, (nd, t) in WY.items():
        if (t.get('building') in ('train_station', 'transportation') or t.get('railway') == 'station' or t.get('public_transport') == 'station') and len(nd) > 3 and nd[0] == nd[-1]:
            ll = np.array([N[i] for i in nd]); p = enu(ll[:, 0], ll[:, 1], np.full(len(ll), H0))[:, :2]; bl.append(dm(simplify(p, .3), 100))
    c = np.mean([np.cumsum(np.array(a['p']).reshape(-1, 2), 0).mean(0) / 100 for a in pf], 0); lo, la = lonlat(*c); g0 = float(ground(lo, la)); z = enu(lo, la, g0)
    stations[key] = {'n': nm, 'c': [round(float(c[0]), 1), round(float(c[1]), 1), round(float(z[2]), 2)], 'pf': pf, 'ent': ent[:14], 'bl': bl}
    print(nm, [(a['n'], a['h'], len(a['p']) // 2) for a in pf], 'ent', len(ent), 'bl', len(bl))
out['stations'] = stations
sp = {}                                      # 全停車駅の位置
for (lid, dn), (Q, st, t, h) in geo.items():
    for nm, j, hh in st: sp.setdefault(nm, []).append(Q[j])
out['stops'] = {k: [round(float(v), 1) for v in np.mean(a, 0)[:2]] + [round(float(drape(np.mean(a, 0)[None, :2])[0, 2]), 1)] for k, a in sp.items()}

# ---- 道路・水域・空港(ライン表示用)
def dl(ps, tol, off, close=False):
    r = []
    for p in ps:
        xy = simplify(old2enu(p), tol)
        if len(xy) < 2: continue
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]; n = max(int(s[-1] / 60), len(xy)); t = np.unique(np.r_[s, np.linspace(0, s[-1], n)]) if s[-1] / 60 > len(xy) else s
        r.append(dm(drape(np.c_[np.interp(t, s, xy[:, 0]), np.interp(t, s, xy[:, 1])], off), 5))
    return r
out['roads'] = [dl(area['roads'][i], tol, .8) for i, tol in ((0, 1.5), (1, 1.5), (2, 2.5))]; out['motorway'] = dl(area['motorway'], 1.5, 9)
out['runways'] = [{'w': r['w'], 'p': dl([r['p']], 1, .8)[0]} for r in area['runways']]; out['taxi'] = dl(area['taxiways'], 2, .8); out['apron'] = dl(area['aprons'], 2, .8)
out['boundary'] = dl(area['boundary'], 5, 2)
out['water'] = [w for w in dl([w for w in area['waterFill'] if len(w) > 6], 4, .5) if len(w) > 15]
# バス路線
bus = []
for rid, nm in ((4495823, '蒲95 蒲田駅〜羽田空港'), (13992007, '天空01 天空橋循環'), (17870303, '森21 大森駅〜羽田車庫'), (17871120, '空71 天空橋〜羽田空港')):
    N, WY, NT, RL = parse(f'{W}/rel/{rid}.xml'); rel = RL[str(rid)]; nm = {t.get('k'): t.get('v') for t in rel.findall('tag')}.get('name', nm)
    ps = []; 
    for m_ in rel.findall('member'):
        if m_.get('type') == 'way' and m_.get('ref') in WY and WY[m_.get('ref')][1].get('highway'):
            ll = np.array([N[i] for i in WY[m_.get('ref')][0]]); ps.append(dm(drape(simplify(enu(ll[:, 0], ll[:, 1], np.full(len(ll), H0))[:, :2], .8), 1.6), 5))
    bs = [m_.get('ref') for m_ in rel.findall('member') if m_.get('type') == 'node' and m_.get('ref') in N]
    bus.append({'n': nm, 'p': ps, 's': [[NT[i].get('name', ''), *[round(float(a), 1) for a in enu(*N[i], float(ground(*N[i])))]] for i in bs]}); print('bus', nm, len(ps), len(bs))
out['bus'] = bus

# ---- HICityゾーン(PLATEAU外形を大田区報告書のゾーン図に対応づけ)
from shapely.geometry import Polygon, box, LineString
from shapely.ops import split
F_ = []
for b in area['bldNear']:
    p = Polygon(old2enu(np.array(b[1:]))).buffer(0)
    if p.area > 700 and box(-120, -170, 180, 190).contains(p.centroid): F_.append((b[0], p))
pick = lambda x, y: min(F_, key=lambda a: math.hypot(a[1].centroid.x - x, a[1].centroid.y - y))
Z_ = {'K': pick(-20, 15), 'I': pick(43, -60), 'H': pick(93, -85), 'E': pick(127, -50), }; hb, big = pick(-16, 105)
hd, dj = pick(47, 1); q0_, q1_ = np.array([36., 10.]), np.array([75., -25.]); v_ = (q1_ - q0_) / np.linalg.norm(q1_ - q0_); nv = np.array([-v_[1], v_[0]])   # D棟とJ棟はPLATEAUでは一体の建物なので通りの中心で分ける
half = lambda sg: dj.intersection(Polygon([q0_ - v_ * 300, q1_ + v_ * 300, q1_ + v_ * 300 + nv * 300 * sg, q0_ - v_ * 300 + nv * 300 * sg])); Z_['D'] = (hd, half(1)); Z_['J'] = (hd, half(-1))
u = np.array([137., -94.]) / np.hypot(137, 94); org = np.array([-70., 145.])         # A→C方向
def cut(a, b): c = lambda s: org + u * s; nrm = np.array([-u[1], u[0]]); return big.intersection(Polygon([c(a) - nrm * 200, c(b) - nrm * 200, c(b) + nrm * 200, c(a) + nrm * 200]))
pr = np.array(big.exterior.coords) @ u - org @ u; lo_, hi_ = pr.min(), pr.max(); Lb = hi_ - lo_
Z_['A'] = (hb, cut(lo_, lo_ + .24 * Lb)); Z_['B'] = (hb, cut(lo_ + .24 * Lb, lo_ + .84 * Lb)); Z_['C'] = (hb, cut(lo_ + .84 * Lb, hi_))
out['zones'] = {}
for k in 'ABCDEHIJK':
    hh, p = Z_[k]; p = max(p.geoms, key=lambda g: g.area) if hasattr(p, 'geoms') else p
    out['zones'][k] = {'h': round(hh, 1), 'p': dm(np.array(p.simplify(.4).exterior.coords), 100), 'a': round(p.area)}; print('zone', k, round(hh, 1), round(p.area), [round(v) for v in p.centroid.coords[0]])

# ---- 125mメッシュ推計人口: PLATEAU建物用途×延床(推定)を、国勢調査ベースの大田区 夜間748,081人・昼間722,027人に合わせて配分
KY, RW = pickle.load(open(f'{W}/bld.pkl', 'rb')); RES = {'住宅': 1, '共同住宅': 1, '店舗等併用住宅': .7, '作業所併用住宅': .7}
WORK = {'業務施設': 1 / 25, '商業施設': 1 / 30, '官公庁施設': 1 / 30, '宿泊施設': 1 / 60, '文教厚生施設': 1 / 22, '工場': 1 / 70, '運輸倉庫施設': 1 / 180, '供給処理施設': 1 / 200, '店舗等併用住宅': .3 / 30, '作業所併用住宅': .3 / 60}
CELL = 125; G = collections.defaultdict(lambda: [0., 0., collections.Counter()]); hist = collections.Counter(); us = collections.Counter()
bx = np.array([[r[5], r[6]] for r in RW], float); be = enu(bx[:, 0], bx[:, 1], np.full(len(bx), H0))[:, :2]
for r, (x, y) in zip(RW, be):
    us[r[1]] += 1; a = r[4] or (r[9] - r[8]) * 90500 * (r[11] - r[10]) * 111000 * .6; hg = r[2] or 6; n = r[3] or max(1, round(hg / 3.3)); n = min(n, 60); fa = a * n * .85
    g = G[(int(x // CELL), int(y // CELL))]; g[0] += fa * RES.get(r[1], 0); g[1] += fa * WORK.get(r[1], 0); g[2][r[1]] += fa
R0 = sum(g[0] for g in G.values()); W0 = sum(g[1] for g in G.values()); NIGHT, DAY = 748081, 722027
stay = .42; print('住宅延床/人', round(R0 / NIGHT, 1), 'm2  業務原単位合計', round(W0))
cells = []
for (i, j), g in G.items():
    a, b = g[0] / R0 * NIGHT, g[1] / W0 * (DAY - NIGHT * stay)
    if a + b < 4: continue
    c = drape(np.array([[(i + .5) * CELL, (j + .5) * CELL]]))[0]; cells.append([i, j, round(float(c[2]), 1), round(a), round(b), g[2].most_common(1)[0][0]])
UN = [k for k, _ in us.most_common()]; out['mesh'] = {'cell': CELL, 'stay': stay, 'use': UN, 'c': [c[:5] + [UN.index(c[5])] for c in cells]}; out['usage'] = us; print('mesh', len(cells), sum(c[3] for c in cells), sum(c[4] for c in cells))
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True); json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print(OUT, f'{os.path.getsize(OUT)/1e6:.1f}MB', {k: round(len(json.dumps(v)) / 1e3) for k, v in out.items()})
