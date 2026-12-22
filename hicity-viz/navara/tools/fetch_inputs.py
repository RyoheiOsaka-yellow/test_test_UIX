#!/usr/bin/env python3
"""build_city_data.py の入力を作業フォルダに集める。使い方: python3 fetch_inputs.py <作業フォルダ>
必要: pip install numpy scipy shapely pillow / poppler(pdftoppm)。取得済みのファイルは飛ばすので、途中で止まっても再実行できる。"""
import sys, os, json, struct, time, pickle, subprocess, urllib.request, concurrent.futures as cf
W = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
for d in ('osm', 'rel', 'terr'): os.makedirs(f'{W}/{d}', exist_ok=True)
def get(u, h={}, n=4):
    for i in range(n):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0', **h}), timeout=60).read()
        except Exception as e: err = e; time.sleep(1 + 2 * i)
    raise err
def save(p, f):
    if not (os.path.exists(p) and os.path.getsize(p) > 0): b = f(); open(p, 'wb').write(b); print(p, len(b), flush=True)
# 1) 既存ダッシュボードの埋込データ(図面・人流・OSM周辺)
s = open(f'{HERE}/../../index.html', encoding='utf-8').read(); D = json.JSONDecoder()
for k, o in (('window.__HIC=', 'hic.json'), ('window.__AREA=', 'area.json')): json.dump(D.raw_decode(s[s.index(k) + len(k):])[0], open(f'{W}/{o}', 'w'))
json.dump([315.48621274, 17.30248227, 10.87407743], open(f'{W}/fit_ifc.json', 'w'))
# 2) OSM(駅まわり・路線)。© OpenStreetMap contributors, ODbL
B = dict(kamata=(139.7130, 35.5600, 139.7185, 35.5650), keikyu=(139.7205, 35.5580, 139.7265, 35.5640), omori=(139.7255, 35.5860, 139.7305, 35.5910), oimachi=(139.7315, 35.6040, 139.7375, 35.6095),
         tenku=(139.7515, 35.5475, 139.7570, 35.5510), otorii=(139.7385, 35.5505, 139.7430, 35.5545), anamori=(139.7445, 35.5490, 139.7490, 35.5525), kojiya=(139.7270, 35.5525, 139.7325, 35.5570),
         t3=(139.7640, 35.5420, 139.7720, 35.5475), t12=(139.7800, 35.5450, 139.7900, 35.5560), showa=(139.7470, 35.5680, 139.7530, 35.5730), heiwa=(139.7325, 35.5765, 139.7370, 35.5810),
         omorimachi=(139.7295, 35.5700, 139.7340, 35.5745), umeyashiki=(139.7260, 35.5645, 139.7305, 35.5690))
for k, b in B.items(): save(f'{W}/osm/{k}.xml', lambda: get('https://api.openstreetmap.org/api/0.6/map?bbox=' + ','.join(map(str, b)))); time.sleep(.3)
for r in (3340251, 9499448, 9498719, 1994313, 3417174, 9251462, 5195691, 5195692, 5375679, 9343886, 9342007, 9342008, 9341647, 9341649, 7963668, 3304256, 4495823, 13992007, 17870303, 17871120):
    save(f'{W}/rel/{r}.xml', lambda: get(f'https://api.openstreetmap.org/api/0.6/relation/{r}/full'))
# 3) Re:Earth Terrain(楕円体高)
d = 180 / 2 ** 14; T = [(x, y) for x in range(int((139.62 + 180) / d), int((139.86 + 180) / d) + 1) for y in range(int((35.50 + 90) / d), int((35.64 + 90) / d) + 1)]
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(lambda a: save(f'{W}/terr/14_{a[0]}_{a[1]}.t', lambda: get(f'https://terrain.reearth.land/cesium-mesh/ellipsoid/14/{a[0]}/{a[1]}.terrain', {'Accept': 'application/vnd.quantized-mesh,*/*;q=0.1'})), T))
# 4) 新空港線 都市計画素案 計画図(東京都, 2026年7月)
save(f'{W}/kei.pdf', lambda: get('https://www.toshiseibi.metro.tokyo.lg.jp/documents/d/toshiseibi/20260717_shinkuukosen_keikakuzu2'))
subprocess.run(['pdftoppm', '-r', '56', '-png', f'{W}/kei.pdf', f'{W}/kei56'], check=True)
# 5) PLATEAU 建物属性(約15.9万棟・通信量 約1.1GB)
if not os.path.exists(f'{W}/bld.pkl'):
    U = 'https://assets.cms.plateau.reearth.io/assets/1b/e7ae85-9dbb-4b17-af10-86da7641d370/13111_ota-ku_pref_2025_citygml_1_op_bldg_3dtiles_13111_ota-ku_lod2_no_texture/'; L = []
    def w(n):
        c = n.get('content', {}); u = c.get('uri') or c.get('url'); L.extend([u] if u else []); [w(k) for k in n.get('children', [])]
    w(json.loads(get(U + 'tileset.json'))['root'])
    KEY = ['gml_id', 'bldg:usage', 'bldg:measuredHeight', 'bldg:storeysAboveGround', 'uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea', '_x', '_y', '_zmin', '_xmin', '_xmax', '_ymin', '_ymax', 'bldg:address', '_lod']
    FMT = {'DOUBLE': 'd', 'FLOAT': 'f', 'BYTE': 'b', 'UNSIGNED_BYTE': 'B', 'SHORT': 'h', 'UNSIGNED_SHORT': 'H', 'INT': 'i', 'UNSIGNED_INT': 'I'}
    def one(u):
        b = get(U + u); fj, fb, bj, bb = struct.unpack('<4I', b[12:28]); N = json.loads(b[28:28 + fj].rstrip(b' \0') or b'{}').get('BATCH_LENGTH', 0); bt = json.loads(b[28 + fj + fb:28 + fj + fb + bj].rstrip(b' \0') or b'{}'); body = b[28 + fj + fb + bj:]; o = []
        for k in KEY:
            v = bt.get(k)
            if isinstance(v, dict): v = list(struct.unpack_from('<%d%s' % (N, FMT[v['componentType']]), body, v['byteOffset']))
            o.append(v or [None] * N)
        return list(zip(*o))
    R = {}
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(one, L):
            for x in r: R.setdefault(x[0], x)
    pickle.dump((KEY, list(R.values())), open(f'{W}/bld.pkl', 'wb')); print('buildings', len(R))
